/**
 * Agent identity: who is doing the work.
 *
 * Every bead change has an actor, and until now tbd recorded none — `assignee` was free
 * text that nothing set, and across 1,681 beads it had never once been used. That makes
 * "what is every agent working on right now" unanswerable, which is the question a
 * shared tracker exists to answer.
 *
 * ## Format
 *
 * The canonical id is `agid-{ulid}`: tbd's existing internal-ID shape with a different
 * prefix. That choice is load-bearing rather than cosmetic. Agent ids are minted
 * independently on many machines at session start, with no shared lock and no chance to
 * consult a registry before pushing — so the short, registry-checked form that makes
 * 4-character bead display ids safe cannot be used here. A ULID carries 80 bits of
 * randomness alongside its millisecond timestamp, which makes uncoordinated minting safe
 * by construction. See research-2026-08-14-agent-and-session-identity.md §5.2.
 *
 * The friendly name is a separate field joined onto that id, never concatenated into it.
 * Renaming an agent must not change who it is — the mistake in the January design, whose
 * `ag-{slugified-name}-{ulid}` made identity a function of a mutable label.
 *
 * ## Resolution
 *
 * Explicit beats ambient, and ambient beats derived:
 *
 *   1. `--as <name>`         an operator saying so outright
 *   2. `$TBD_AGENT`          the environment a harness or CI set up
 *   3. session state         minted at session start, stored machine-locally
 *   4. derived               `<harness>@<host>`, the honest last resort
 *
 * Resolution is total: something always comes back, because a bead claimed by an
 * unnameable agent is still better recorded than a bead claimed by nobody.
 */

import { createHash } from 'node:crypto';
import { hostname, userInfo } from 'node:os';

import { generateInternalId, extractUlidFromInternalId } from './ids.js';

/** Prefix for agent ids. Parallel to `is-` for issues. */
export const AGENT_ID_PREFIX = 'agid';

const AGENT_ID_PATTERN = new RegExp(`^${AGENT_ID_PREFIX}-[0-9a-z]{26}$`);
const CROCKFORD_BASE32 = '0123456789abcdefghjkmnpqrstvwxyz';
const KNOWN_HARNESSES = ['claude-code', 'antigravity', 'cursor', 'codex', 'gemini-cli'] as const;

/**
 * Mint a new agent id.
 *
 * No registry is consulted, and none is needed: two agents collide only by drawing the
 * same 80 random bits inside the same millisecond.
 */
export function generateAgentId(): string {
  return `${AGENT_ID_PREFIX}-${extractUlidFromInternalId(generateInternalId())}`;
}

/** Whether a string is a well-formed agent id. */
export function isAgentId(value: string): boolean {
  return AGENT_ID_PATTERN.test(value.toLowerCase());
}

/**
 * Parse a boolean-style environment flag (such as `ANTIGRAVITY_AGENT` or `GEMINI_CLI`),
 * rejecting empty, whitespace-only, `'0'`, and `'false'` values.
 */
export function isTruthyEnvFlag(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return Boolean(normalized) && normalized !== '0' && normalized !== 'false';
}

/**
 * Detect the coding-agent harness from the environment.
 *
 * Deliberately env-var based even though the agent-identity research argues hook stdin
 * is the portable channel: this runs inside an ordinary CLI invocation, which has no
 * stdin payload. `CLAUDECODE` is set in *every* subprocess Claude Code spawns, so a bare
 * `tbd start` self-attributes correctly with no hook installed at all. Codex sets no
 * equivalent, which is exactly why this degrades to `unknown` rather than guessing.
 */
export function detectHarness(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CLAUDECODE === '1' || Boolean(env.CLAUDE_CODE_ENTRYPOINT?.trim())) {
    return 'claude-code';
  }
  if (isTruthyEnvFlag(env.ANTIGRAVITY_AGENT) || Boolean(antigravityConversationId(env))) {
    return 'antigravity';
  }
  if (Boolean(env.CURSOR_PROJECT_DIR?.trim()) || Boolean(env.CURSOR_VERSION?.trim())) {
    return 'cursor';
  }
  if (Boolean(env.CODEX_HOME?.trim()) || Boolean(env.CODEX_SESSION_ID?.trim())) {
    return 'codex';
  }
  if (isTruthyEnvFlag(env.GEMINI_CLI)) {
    return 'gemini-cli';
  }
  return 'unknown';
}

const MAX_AGENT_MODEL_LENGTH = 128;

/**
 * Strip ANSI CSI/OSC escape sequences in linear time so untrusted model strings
 * cannot leak escape parameters (like `[31m`) after control characters are removed.
 */
function stripAnsiSequences(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 0x1b) {
      const next = text[i + 1];
      if (next === '[') {
        // CSI sequence: ESC [ <params/intermediates> <final byte 0x40-0x7E>
        let j = i + 2;
        while (j < text.length) {
          const code = text.charCodeAt(j);
          if (code >= 0x40 && code <= 0x7e) {
            i = j;
            break;
          }
          j++;
        }
        if (j >= text.length) {
          break;
        }
        continue;
      }
      if (next === ']') {
        // OSC sequence: ESC ] ... (BEL or ESC \)
        let j = i + 2;
        while (j < text.length) {
          if (text.charCodeAt(j) === 0x07) {
            i = j;
            break;
          }
          if (text.charCodeAt(j) === 0x1b && text[j + 1] === '\\') {
            i = j + 1;
            break;
          }
          j++;
        }
        if (j >= text.length) {
          break;
        }
        continue;
      }
    }
    out += text[i]!;
  }
  return out;
}

/**
 * Sanitize and bound a model identifier from environment variables or hook stdin
 * so untrusted values cannot inject newlines, headings, ANSI/BiDi controls, or
 * unbounded context into `tbd prime` or hook system messages.
 */
export function sanitizeAgentModel(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  // Keep agent-identity.ts a leaf module (do not import format-utils.ts -> paths.ts -> child_process).
  const singleLine = stripAnsiSequences(raw)
    .replace(/[\r\n\t\u2028\u2029]+/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  if (singleLine.length === 0) {
    return undefined;
  }
  return singleLine.slice(0, MAX_AGENT_MODEL_LENGTH);
}

/**
 * The model this agent is running, when the harness says so.
 *
 * Best-effort and frequently absent: Claude Code does not guarantee a model in hook
 * payloads and sets no `$CLAUDE_MODEL`, so this is recorded when offered and omitted
 * otherwise rather than inferred.
 */
export function detectModel(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return sanitizeAgentModel(
    env.TBD_AGENT_MODEL ?? env.ANTHROPIC_MODEL ?? env.CODEX_MODEL ?? env.GEMINI_MODEL ?? undefined,
  );
}

/**
 * Normalize an Antigravity conversation ID from the environment, or undefined if unset.
 */
export function antigravityConversationId(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const id = env.ANTIGRAVITY_CONVERSATION_ID?.trim();
  return id && id.length > 0 ? id : undefined;
}

/**
 * Derive a deterministic 8-character lowercase hex tag for a conversation ID.
 */
export function conversationShortTag(conversationId: string): string {
  return createHash('sha256')
    .update(conversationId.trim().toLowerCase(), 'utf8')
    .digest('hex')
    .slice(0, 8);
}

/**
 * Derive a deterministic, idempotent `agid-<26-char>` agent ID for a conversation-scoped
 * session so repeated `tbd whoami --ensure-id` calls in the same conversation return the
 * same ID without mutating the shared `.tbd/state.yml` slot.
 */
export function deriveConversationAgentId(conversationId: string): string {
  const digest = createHash('sha256')
    .update(`antigravity-conversation:${conversationId.trim().toLowerCase()}`, 'utf8')
    .digest();
  let chars = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of digest) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5 && chars.length < 26) {
      bits -= 5;
      chars += CROCKFORD_BASE32[(buffer >> bits) & 0x1f]!;
    }
    if (chars.length === 26) {
      break;
    }
  }
  return `${AGENT_ID_PREFIX}-${chars}`;
}

/**
 * Extract the harness prefix from a derived session name (`<harness>@...` or
 * `<harness>-<8hex>@...`), or undefined for custom operator-chosen names.
 */
export function extractSessionHarnessPrefix(sessionName: string | undefined): string | undefined {
  if (!sessionName) {
    return undefined;
  }
  const normalized = slugifyAgentName(sessionName);
  for (const known of KNOWN_HARNESSES) {
    if (
      normalized.startsWith(`${known}@`) ||
      new RegExp(`^${known}-[0-9a-f]{8}@`).test(normalized)
    ) {
      return known;
    }
  }
  return undefined;
}

/**
 * Whether a cached `.tbd/state.yml` session name belongs to a different concrete harness
 * than the one currently running.
 */
export function isMismatchedSessionHarness(
  sessionName: string | undefined,
  liveHarness: string,
): boolean {
  if (liveHarness === 'unknown') {
    return false;
  }
  const cachedHarness = extractSessionHarnessPrefix(sessionName);
  return cachedHarness !== undefined && cachedHarness !== liveHarness;
}

/** Where a resolved identity came from, so `tbd whoami` can explain itself. */
export type AgentIdentitySource = 'flag' | 'env' | 'session' | 'derived';

export interface AgentIdentity {
  /** Friendly name. This is what `tbd start` records in `delegate`. */
  name: string;
  /** Canonical id, when the session has one minted. */
  id?: string;
  /** Which harness this is running under, or 'unknown'. */
  harness: string;
  /** Model, when the harness exposed one. */
  model?: string;
  source: AgentIdentitySource;
}

/**
 * Slugify a name into something safe to put in `delegate` and to filter on.
 *
 * Kept conservative — lowercase, alphanumerics, `-`, `_`, `@`, `.` — because the value
 * flows into tracker labels and query strings.
 */
export function slugifyAgentName(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'agent';
}

/**
 * A non-person-identifying default: the harness plus the host.
 *
 * Deliberately not the OS username. The existing `user_map` stance keeps person
 * identity out of synced data by default, and an agent's identity should not be the
 * first thing to leak it. `userInfo()` is consulted only when there is no hostname to
 * use, where something is better than `agent@unknown`.
 */
export function derivedAgentName(env: NodeJS.ProcessEnv = process.env): string {
  const harness = detectHarness(env);
  let host = '';
  try {
    host = hostname();
  } catch {
    host = '';
  }
  if (!host) {
    try {
      host = userInfo().username;
    } catch {
      host = 'unknown';
    }
  }
  if (harness === 'antigravity') {
    const convId = antigravityConversationId(env);
    if (convId) {
      return slugifyAgentName(`antigravity-${conversationShortTag(convId)}@${host}`);
    }
  }
  return slugifyAgentName(`${harness}@${host}`);
}

/**
 * Resolve the acting identity.
 *
 * `session` carries whatever a SessionStart hook minted for this working directory; it
 * is machine-local state, not something committed.
 */
export function resolveAgentIdentity(options: {
  as?: string;
  session?: { agent_id?: string; agent_name?: string };
  env?: NodeJS.ProcessEnv;
}): AgentIdentity {
  const env = options.env ?? process.env;
  const harness = detectHarness(env);
  const model = detectModel(env);

  if (options.as) {
    return { name: slugifyAgentName(options.as), harness, model, source: 'flag' };
  }

  const fromEnv = env.TBD_AGENT?.trim();
  if (fromEnv) {
    return { name: slugifyAgentName(fromEnv), harness, model, source: 'env' };
  }

  // Concurrent Antigravity conversations share a checkout and `.tbd/state.yml`, so each
  // conversation gets its own deterministic name (`antigravity-<8hex>@<host>`) and ID
  // (`agid-<26char>`) and never inherits another conversation's or harness's cached entry.
  const convId = harness === 'antigravity' ? antigravityConversationId(env) : undefined;
  if (convId) {
    return {
      name: derivedAgentName(env),
      id: deriveConversationAgentId(convId),
      harness,
      model,
      source: 'derived',
    };
  }

  const sessionName = options.session?.agent_name?.trim();
  const sessionMatchesHarness = !isMismatchedSessionHarness(sessionName, harness);
  if (sessionName && sessionMatchesHarness) {
    return {
      name: slugifyAgentName(sessionName),
      id: options.session?.agent_id,
      harness,
      model,
      source: 'session',
    };
  }

  return {
    name: derivedAgentName(env),
    id: sessionMatchesHarness ? options.session?.agent_id : undefined,
    harness,
    model,
    source: 'derived',
  };
}
