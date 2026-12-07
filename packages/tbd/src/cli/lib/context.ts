/**
 * Command context and global options management.
 *
 * See: research-modern-typescript-cli-patterns.md#9-global-options
 */

import type { Command } from 'commander';
import { antigravityConversationId, isTruthyEnvFlag } from '../../lib/agent-identity.js';

/**
 * Output format options.
 */
export type OutputFormat = 'text' | 'json';

/**
 * Color output options.
 */
export type ColorOption = 'auto' | 'always' | 'never';

/**
 * Global command context extracted from Commander options.
 */
export interface CommandContext {
  dryRun: boolean;
  verbose: boolean;
  quiet: boolean;
  json: boolean;
  color: ColorOption;
  /** Debug mode: shows internal IDs alongside public IDs */
  debug: boolean;
}

/**
 * Process-wide mirror of the active command's `--quiet`.
 *
 * The low-level data layer (worktree auto-heal and config-migration stderr
 * notices in data-context.ts) has no access to the per-command CommandContext,
 * and threading a flag through `withDataSyncContext` and its ~18 call sites would
 * be far noisier than the fix deserves. `--quiet` is a process-global concern set
 * once per invocation, so getCommandContext records it here for those emitters to
 * honor. See tbd-29k3 / plan-2026-06-13-agent-cli-ergonomics.md.
 */
let quietNotices = false;

/** True when the active command was invoked with `--quiet`. */
export function quietNoticesActive(): boolean {
  return quietNotices;
}

/** Record the active command's `--quiet` for the low-level data layer. */
export function setQuietNotices(quiet: boolean): void {
  quietNotices = quiet;
}

/**
 * Extract command context from a Commander command.
 * Handles inheritance of global options through the command hierarchy.
 */
export function getCommandContext(command: Command): CommandContext {
  const opts = command.optsWithGlobals();

  const context: CommandContext = {
    dryRun: opts.dryRun ?? false,
    verbose: opts.verbose ?? false,
    quiet: opts.quiet ?? false,
    json: opts.json ?? false,
    color: (opts.color as ColorOption) ?? 'auto',
    debug: opts.debug ?? false,
  };
  setQuietNotices(context.quiet);
  return context;
}

/**
 * Whether the process is running inside a known coding-agent harness.
 *
 * Agent harnesses frequently allocate a PTY (`isTTY === true`) to capture
 * terminal output, even though no human is driving interactive pagers or
 * animated spinners. Checking these markers keeps CLI output plain and
 * crash-free across both piped and PTY-backed agent runners.
 */
export function isAgentHarnessEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    isTruthyEnvFlag(env.ANTIGRAVITY_AGENT) ||
    Boolean(antigravityConversationId(env)) ||
    env.CLAUDECODE === '1' ||
    Boolean(env.CLAUDE_CODE_ENTRYPOINT?.trim()) ||
    Boolean(env.CODEX_SESSION_ID?.trim()) ||
    isTruthyEnvFlag(env.GEMINI_CLI)
  );
}

/**
 * Determine whether `stream` is attached to an interactive human terminal.
 *
 * Returns false when the stream is not a TTY, `TERM=dumb`, `CI` is truthy, or
 * a known coding-agent harness environment variable is active.
 */
export function isInteractiveTerminal(
  stream: { isTTY?: boolean } = process.stdout,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!stream.isTTY) {
    return false;
  }
  if (env.TERM?.trim().toLowerCase() === 'dumb') {
    return false;
  }
  const ci = env.CI?.trim().toLowerCase();
  if (ci && ci !== '0' && ci !== 'false') {
    return false;
  }
  if (isAgentHarnessEnv(env)) {
    return false;
  }
  return true;
}

/**
 * Determine if output should be colorized based on options and environment.
 */
export function shouldColorize(
  colorOption: ColorOption,
  env: NodeJS.ProcessEnv = process.env,
  stream: { isTTY?: boolean } = process.stdout,
): boolean {
  // NO_COLOR takes precedence (unless --color=always explicitly set)
  if (env.NO_COLOR && colorOption !== 'always') {
    return false;
  }
  if (colorOption === 'always') {
    return true;
  }
  if (colorOption === 'never') {
    return false;
  }
  return isInteractiveTerminal(stream, env);
}

/**
 * Check if we should use interactive output features (colors, pagination).
 * Returns true when: interactive human terminal, not JSON mode, not quiet mode.
 *
 * This is specifically for human-readable output formatting. Agents capture
 * output via pipes or PTYs (`TERM=dumb`, harness env vars) or use `--json`, so
 * they get clean plain text without ANSI codes, pagers, or spinner frames.
 */
export function shouldUseInteractiveOutput(
  ctx: CommandContext,
  env: NodeJS.ProcessEnv = process.env,
  stream: { isTTY?: boolean } = process.stdout,
): boolean {
  return (
    !ctx.json &&
    !ctx.quiet &&
    shouldColorize(ctx.color, env, stream) &&
    isInteractiveTerminal(stream, env)
  );
}
