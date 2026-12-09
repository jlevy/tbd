/**
 * `tbd hook` - Coding-agent hook adapters with strict per-harness wire envelopes.
 *
 * Centralizes harness-specific JSON stdin parsing and stdout wrapping in the CLI
 * so generated hook launchers remain thin and consistent across Claude Code,
 * Codex, Antigravity, and Gemini CLI.
 */

import { Command, Option } from 'commander';
import { readSync } from 'node:fs';

import { findTbdRoot } from '../../file/config.js';
import {
  antigravityConversationId,
  resolveAgentIdentity,
  sanitizeAgentModel,
  type AgentIdentity,
} from '../../lib/agent-identity.js';
import { BaseCommand } from '../lib/base-command.js';
import { CLIError } from '../lib/errors.js';
import { classifyHookShellCommand, containsGitPush } from '../lib/git-push-detector.js';
import { clearPendingPush, consumePendingPush, recordPendingPush } from '../lib/hook-state.js';
import { loadClosingProtocolContent } from './closing.js';
import { collectPrimeOutput } from './prime.js';
import { ensureSessionIdentity } from './start.js';

export const HOOK_FORMATS = ['claude', 'codex', 'antigravity', 'gemini-cli'] as const;
export type HookFormat = (typeof HOOK_FORMATS)[number];

const MAX_HOOK_STDIN_BYTES = 1024 * 1024;
const STDIN_CHUNK_BYTES = 16 * 1024;

/**
 * Read stdin with a hard byte cap so oversized hook payloads cannot exhaust memory
 * before rejection.
 */
function readBoundedStdinUtf8(maxBytes: number): string | null {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const buf = Buffer.allocUnsafe(STDIN_CHUNK_BYTES);
  for (;;) {
    let bytesRead: number;
    try {
      bytesRead = readSync(0, buf, 0, buf.length, null);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EAGAIN') {
        continue;
      }
      return null;
    }
    if (bytesRead === 0) {
      break;
    }
    totalBytes += bytesRead;
    if (totalBytes > maxBytes) {
      return null;
    }
    chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
  }
  return Buffer.concat(chunks, totalBytes).toString('utf-8');
}

function readHookStdinJson(): { ok: true; data: Record<string, unknown> } | { ok: false } {
  try {
    const raw = readBoundedStdinUtf8(MAX_HOOK_STDIN_BYTES);
    if (raw === null || raw.trim() === '') {
      return { ok: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ok: false };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringField(
  record: Record<string, unknown> | null,
  ...keys: string[]
): string | undefined {
  if (!record) {
    return undefined;
  }
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'string' && v.trim().length > 0) {
      return v;
    }
  }
  return undefined;
}

function booleanField(record: Record<string, unknown> | null, ...keys: string[]): boolean {
  if (!record) {
    return false;
  }
  for (const key of keys) {
    if (record[key] === true) {
      return true;
    }
  }
  return false;
}

/**
 * Format SessionStart prime text into the requested harness envelope.
 */
export function formatSessionStartEnvelope(format: HookFormat, text: string): string {
  switch (format) {
    case 'antigravity':
      return (
        JSON.stringify({
          injectSteps: [{ systemMessage: { systemMessage: text } }],
        }) + '\n'
      );
    case 'gemini-cli':
      return (
        JSON.stringify({
          hookSpecificOutput: { additionalContext: text },
        }) + '\n'
      );
    case 'claude':
    case 'codex':
      return text.endsWith('\n') ? text : text + '\n';
  }
}

/**
 * Extract the Antigravity `run_command` command line from a camelCase PostToolUse payload.
 */
export function extractAntigravityRunCommand(payload: Record<string, unknown>): string | null {
  const toolCall = asRecord(payload.toolCall) ?? asRecord(payload.tool_call);
  const name = stringField(toolCall, 'name') ?? stringField(payload, 'toolName', 'tool_name');
  if (!name) {
    return null;
  }
  // Match `run_command` or namespaced `default_api:run_command`
  const shortName = name.includes(':') ? name.slice(name.lastIndexOf(':') + 1) : name;
  if (shortName !== 'run_command') {
    return null;
  }
  const args =
    asRecord(toolCall?.args) ??
    asRecord(toolCall?.arguments) ??
    asRecord(payload.toolInput) ??
    asRecord(payload.tool_input);
  return stringField(args, 'CommandLine', 'commandLine', 'command') ?? null;
}

/**
 * Detect failure in Antigravity PostToolUse and Gemini CLI AfterTool payloads.
 */
function isFailedToolCall(payload: Record<string, unknown>): boolean {
  if (typeof payload.error === 'string' && payload.error.trim().length > 0) {
    return true;
  }
  const toolResponse = asRecord(payload.tool_response) ?? asRecord(payload.toolResponse);
  const responseError = toolResponse?.error;
  if (
    typeof responseError === 'string' ? responseError.trim().length > 0 : Boolean(responseError)
  ) {
    return true;
  }
  const toolOutput = asRecord(payload.toolOutput) ?? asRecord(payload.tool_output);
  if (typeof toolOutput?.exitCode === 'number' && toolOutput.exitCode !== 0) {
    return true;
  }
  if (typeof toolOutput?.exit_code === 'number' && toolOutput.exit_code !== 0) {
    return true;
  }
  if (toolOutput?.isError === true || payload.isError === true) {
    return true;
  }
  return false;
}

/**
 * Extract plain display text from Gemini CLI's `returnDisplay`, which is either a
 * string (non-interactive / `--debug` mode) or an `AnsiOutput` array of token lines
 * (interactive PTY mode, where rows are space-padded to terminal width and may end
 * with blank cursor rows).
 */
function extractGeminiReturnDisplay(value: unknown): { text: string; isAnsi: boolean } | undefined {
  if (typeof value === 'string') {
    return value.trim().length > 0 ? { text: value, isAnsi: false } : undefined;
  }
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const lines: string[] = [];
  for (const line of value) {
    if (!Array.isArray(line)) {
      return undefined;
    }
    let text = '';
    for (const token of line) {
      const tokenRecord = asRecord(token);
      if (!tokenRecord || typeof tokenRecord.text !== 'string') {
        return undefined;
      }
      text += tokenRecord.text;
    }
    lines.push(text.trimEnd());
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return { text: lines.join('\n'), isAnsi: true };
}

const GEMINI_TRAILER_STATUS_REGEX =
  /^(?:Exit Code: (-?\d+)(?:\n|$))?(?:Signal: (SIG[A-Z0-9]+|\d+)(?:\n|$))?(?:Background PIDs: \d+(?:, \d+)*(?:\n|$))?(?:Process Group PGID: \d+)?$/u;

function hasFailedGeminiTrailer(trailer: string): boolean {
  const status = GEMINI_TRAILER_STATUS_REGEX.exec(trailer);
  return (
    status !== null &&
    ((status[1] !== undefined && Number(status[1]) !== 0) || status[2] !== undefined)
  );
}

/**
 * Gemini CLI 0.62 forwards shell exit status only in llmContent's generated trailer.
 * Handles non-interactive string displays, interactive PTY AnsiOutput arrays,
 * `--debug` mode (unwrapped llmContent), and user-cancelled / timed-out aborts while
 * matching after displayed stdout so command output cannot impersonate that status.
 */
function isFailedGeminiShellCall(payload: Record<string, unknown>): boolean {
  if (stringField(payload, 'tool_name', 'toolName') !== 'run_shell_command') {
    return false;
  }
  const response = asRecord(payload.tool_response) ?? asRecord(payload.toolResponse);
  const content = stringField(response, 'llmContent');
  const suffix = '\n</untrusted_context>';
  if (!content?.endsWith(suffix)) {
    return false;
  }
  // Cancelled or timed-out shell commands omit `Output:` and place Gemini CLI's
  // cancellation notice directly after `<untrusted_context>\n`, so stdout cannot spoof it.
  if (
    content.startsWith('<untrusted_context>\nCommand was cancelled by user') ||
    content.startsWith('<untrusted_context>\nCommand was automatically cancelled')
  ) {
    return true;
  }

  const display = extractGeminiReturnDisplay(response?.returnDisplay);
  if (!display) {
    return false;
  }
  const escapedDisplay = display.text.replaceAll(
    '</untrusted_context>',
    '&lt;/untrusted_context&gt;',
  );

  // `--debug` mode sets returnDisplay to the raw unwrapped llmContent body.
  if (
    !display.isAnsi &&
    content === `<untrusted_context>\n${escapedDisplay}${suffix}` &&
    escapedDisplay.startsWith('Output: ')
  ) {
    const lines = escapedDisplay.split('\n');
    const trailerLines: string[] = [];
    for (let i = lines.length - 1; i >= 1; i--) {
      const line = lines[i]!;
      if (
        /^(?:Exit Code: -?\d+|Signal: (?:SIG[A-Z0-9]+|\d+)|Background PIDs: \d+(?:, \d+)*|Process Group PGID: \d+)$/u.test(
          line,
        )
      ) {
        trailerLines.unshift(line);
      } else {
        break;
      }
    }
    return trailerLines.length > 0 && hasFailedGeminiTrailer(trailerLines.join('\n'));
  }

  const isEmptyOutput =
    content.startsWith('<untrusted_context>\nOutput: (empty)\n') &&
    ((display.isAnsi && display.text === '') ||
      (!display.isAnsi &&
        /^(?:Command exited with code: -?\d+|Command terminated by signal: (?:SIG[A-Z0-9]+|\d+))$/u.test(
          display.text,
        )));
  const output = isEmptyOutput ? '(empty)' : escapedDisplay;
  const prefix = `<untrusted_context>\nOutput: ${output}\n`;
  if (!content.startsWith(prefix)) {
    return false;
  }
  let trailer = content.slice(prefix.length, -suffix.length);
  if (display.isAnsi && !isEmptyOutput && trailer.startsWith('\n')) {
    // PTY output whose final line ended with `\n` leaves one newline before the trailer
    // after trailing blank cursor rows are popped from AnsiOutput.
    trailer = trailer.slice(1);
  }
  return hasFailedGeminiTrailer(trailer);
}

const NON_CONTINUABLE_STOP_REASONS = new Set([
  'USER_CANCELED',
  'ERROR',
  'MAX_INVOCATIONS',
  'MAX_FORCED_INVOCATIONS',
  'MAX_TOKEN_BUDGET_EXCEEDED',
  'TERMINAL_CUSTOM_HOOK',
  'TERMINAL_STEP_TYPE',
  'INJECTED_RESPONSE',
]);

interface SessionStartOptions {
  format: HookFormat;
  brief?: boolean;
  status?: boolean;
  export?: boolean;
}

class HookSessionStartHandler extends BaseCommand {
  async run(options: SessionStartOptions): Promise<void> {
    let stdinConvId: string | undefined;
    let stdinModel: string | undefined;
    if (options.format === 'antigravity' && !process.stdin.isTTY) {
      const parsed = readHookStdinJson();
      if (parsed.ok) {
        stdinConvId = stringField(parsed.data, 'conversationId', 'conversation_id');
        stdinModel = sanitizeAgentModel(stringField(parsed.data, 'modelName', 'model_name'));
      }
    }
    const tbdRoot = await findTbdRoot(process.cwd());
    let identity: AgentIdentity | undefined;
    if (tbdRoot) {
      // Conversation identities are ephemeral: another harness may share this checkout.
      try {
        const conversationId = stdinConvId ?? antigravityConversationId();
        if (options.format === 'antigravity' && conversationId) {
          identity = resolveAgentIdentity({
            env: {
              ...process.env,
              CLAUDECODE: undefined,
              CLAUDE_CODE_ENTRYPOINT: undefined,
              ANTIGRAVITY_CONVERSATION_ID: conversationId,
              TBD_AGENT_MODEL:
                stringField(process.env, 'TBD_AGENT_MODEL') ??
                stdinModel ??
                stringField(process.env, 'ANTHROPIC_MODEL', 'CODEX_MODEL', 'GEMINI_MODEL'),
            },
          });
        } else {
          identity = await ensureSessionIdentity(tbdRoot);
        }
      } catch {
        // Identity resolution is non-fatal so orientation still runs.
      }
    }
    const text = await collectPrimeOutput(
      {
        brief: options.brief,
        status: options.status,
        export: options.export,
      },
      identity,
    );
    process.stdout.write(formatSessionStartEnvelope(options.format, text));
  }
}

interface PostToolOptions {
  format: HookFormat;
}

class HookPostToolHandler extends BaseCommand {
  async run(options: PostToolOptions): Promise<void> {
    if (options.format !== 'antigravity') {
      throw new CLIError(`tbd hook post-tool currently supports --format=antigravity.`);
    }

    // Antigravity PostToolUse is strictly passive: ALWAYS output `{}` on stdout and exit 0.
    try {
      const parsed = readHookStdinJson();
      if (parsed.ok) {
        const command = extractAntigravityRunCommand(parsed.data);
        if (command) {
          const kind = classifyHookShellCommand(command, !isFailedToolCall(parsed.data));
          if (kind !== 'none') {
            const projectRoot = (await findTbdRoot(process.cwd())) ?? process.cwd();
            const convId =
              stringField(parsed.data, 'conversationId', 'conversation_id') ??
              antigravityConversationId();
            if (kind === 'push') {
              await recordPendingPush(projectRoot, convId);
            } else {
              await clearPendingPush(projectRoot, convId);
            }
          }
        }
      }
    } catch (error) {
      process.stderr.write(
        `[tbd] post-tool hook warning: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    }
    process.stdout.write('{}\n');
  }
}

interface ClosingCheckOptions {
  format: HookFormat;
}

class HookClosingCheckHandler extends BaseCommand {
  async run(options: ClosingCheckOptions): Promise<void> {
    const parsed = readHookStdinJson();

    if (options.format === 'antigravity') {
      if (!parsed.ok) {
        process.stderr.write('[tbd] closing-check received empty or invalid hook JSON on stdin.\n');
        process.stdout.write('{}\n');
        return;
      }
      // Guard against Stop continuation loops and respect explicit user cancellation.
      const continuationActive = booleanField(
        parsed.data,
        'continuationActive',
        'continuation_active',
      );
      const terminationReason = stringField(parsed.data, 'terminationReason', 'termination_reason');
      const stopError = stringField(parsed.data, 'error');
      if (
        parsed.data.fullyIdle === false ||
        parsed.data.fully_idle === false ||
        continuationActive ||
        Boolean(stopError) ||
        (terminationReason && NON_CONTINUABLE_STOP_REASONS.has(terminationReason))
      ) {
        process.stdout.write('{}\n');
        return;
      }
      const projectRoot = (await findTbdRoot(process.cwd())) ?? process.cwd();
      const convId =
        stringField(parsed.data, 'conversationId', 'conversation_id') ??
        antigravityConversationId();
      const pending = await consumePendingPush(projectRoot, convId);
      if (!pending) {
        process.stdout.write('{}\n');
        return;
      }
      const closingText = (await loadClosingProtocolContent()).trimEnd();
      process.stdout.write(
        JSON.stringify({
          decision: 'continue',
          reason: closingText,
        }) + '\n',
      );
      return;
    }

    if (options.format === 'gemini-cli') {
      if (!parsed.ok) {
        process.stderr.write('[tbd] closing-check received empty or invalid hook JSON on stdin.\n');
        process.stdout.write('{}\n');
        return;
      }
      const succeeded = !isFailedToolCall(parsed.data) && !isFailedGeminiShellCall(parsed.data);
      const toolInput = asRecord(parsed.data.tool_input) ?? asRecord(parsed.data.toolInput);
      const command = stringField(toolInput, 'command');
      if (!command || classifyHookShellCommand(command, succeeded) !== 'push') {
        process.stdout.write('{}\n');
        return;
      }
      const closingText = (await loadClosingProtocolContent()).trimEnd();
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: { additionalContext: closingText },
        }) + '\n',
      );
      return;
    }

    // Claude Code and Codex inject PostToolUse context through their JSON envelope.
    if (!parsed.ok) {
      throw new CLIError('The closing hook received invalid hook JSON on stdin.');
    }
    const toolInput = asRecord(parsed.data.tool_input);
    const command = stringField(toolInput, 'command');
    if (command && containsGitPush(command)) {
      const closingText = (await loadClosingProtocolContent()).trimEnd();
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PostToolUse',
            additionalContext: closingText,
          },
        }) + '\n',
      );
    }
  }
}

const sessionStartSubcommand = new Command('session-start')
  .description('Run SessionStart orientation wrapped in the harness wire envelope')
  .addOption(
    new Option('--format <format>', 'Target harness wire format')
      .choices([...HOOK_FORMATS])
      .default('claude'),
  )
  .option('--brief', 'Output abbreviated orientation (~35 lines)')
  .option('--status', 'Output dynamic status and policy grants without repeating the skill body')
  .option('--export', 'Output default content (ignores PRIME.md override)')
  .action(async (options: SessionStartOptions, command: Command) => {
    const handler = new HookSessionStartHandler(command);
    await handler.run(options);
  });

const postToolSubcommand = new Command('post-tool')
  .description('Passive PostToolUse observer for tracking pending closing reminders')
  .addOption(
    new Option('--format <format>', 'Target harness wire format')
      .choices([...HOOK_FORMATS])
      .default('antigravity'),
  )
  .action(async (options: PostToolOptions, command: Command) => {
    const handler = new HookPostToolHandler(command);
    await handler.run(options);
  });

const closingCheckSubcommand = new Command('closing-check')
  .description('Evaluate hook stdin and emit the session closing protocol reminder when due')
  .addOption(
    new Option('--format <format>', 'Target harness wire format')
      .choices([...HOOK_FORMATS])
      .default('claude'),
  )
  .action(async (options: ClosingCheckOptions, command: Command) => {
    const handler = new HookClosingCheckHandler(command);
    await handler.run(options);
  });

export const hookCommand = new Command('hook')
  .description('Run coding-agent hook adapters (session-start, post-tool, closing-check)')
  .addCommand(sessionStartSubcommand)
  .addCommand(postToolSubcommand)
  .addCommand(closingCheckSubcommand);
