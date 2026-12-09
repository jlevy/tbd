/**
 * Agent identity resolution and the `agid-` format.
 *
 * The format choice is the part worth pinning: `agid-{ulid}` reuses tbd's internal ID
 * shape because agent ids are minted independently on many machines at session start,
 * with no shared lock and no registry to consult before pushing. A short registry-checked
 * id — the thing that makes 4-character bead display ids safe — cannot be used here.
 */

import { describe, it, expect } from 'vitest';

import {
  generateAgentId,
  isAgentId,
  slugifyAgentName,
  detectHarness,
  detectModel,
  derivedAgentName,
  deriveConversationAgentId,
  resolveAgentIdentity,
  sanitizeAgentModel,
  AGENT_ID_PREFIX,
} from '../src/lib/agent-identity.js';

describe('agent id format', () => {
  it('mints agid- plus a 26-char ULID', () => {
    const id = generateAgentId();
    expect(id).toMatch(/^agid-[0-9a-z]{26}$/);
    expect(id.startsWith(`${AGENT_ID_PREFIX}-`)).toBe(true);
  });

  it('mints a distinct id every time, with no registry consulted', () => {
    // Uncoordinated minting is the whole reason for the ULID payload: this must hold
    // without any shared state to check against.
    const ids = new Set(Array.from({ length: 500 }, () => generateAgentId()));
    expect(ids.size).toBe(500);
  });

  it('is time-ordered, so ids sort into creation order', () => {
    const first = generateAgentId();
    const second = generateAgentId();
    expect(second > first).toBe(true);
  });

  it('validates its own output and rejects near-misses', () => {
    expect(isAgentId(generateAgentId())).toBe(true);
    expect(isAgentId('agid-tooshort')).toBe(false);
    expect(isAgentId('is-01hx5zzkbkactav9wevgemmvrz')).toBe(false);
    expect(isAgentId('agid-01HX5ZZKBKACTAV9WEVGEMMVRZ'.toUpperCase())).toBe(true);
  });
});

describe('agent name slugification', () => {
  it('keeps the characters a tracker label and query string tolerate', () => {
    expect(slugifyAgentName('claude-code@host.local')).toBe('claude-code@host.local');
    expect(slugifyAgentName('Some Agent Name')).toBe('some-agent-name');
    expect(slugifyAgentName('  spaced  ')).toBe('spaced');
  });

  it('never returns an empty name', () => {
    // An empty assignee is indistinguishable from an unclaimed bead, which is the
    // failure this whole command exists to remove.
    expect(slugifyAgentName('!!!')).toBe('agent');
    expect(slugifyAgentName('')).toBe('agent');
  });
});

describe('harness detection', () => {
  it('detects Claude Code from the variable set in every spawned subprocess', () => {
    // CLAUDECODE=1 is set in all subprocesses, so a bare `tbd start` self-attributes
    // with no hook installed at all.
    expect(detectHarness({ CLAUDECODE: '1' })).toBe('claude-code');
    expect(detectHarness({ CLAUDE_CODE_ENTRYPOINT: 'cli' })).toBe('claude-code');
  });

  it('detects the other harnesses from their own markers', () => {
    expect(detectHarness({ ANTIGRAVITY_AGENT: '1' })).toBe('antigravity');
    expect(detectHarness({ ANTIGRAVITY_CONVERSATION_ID: 'conv-123' })).toBe('antigravity');
    expect(detectHarness({ CURSOR_PROJECT_DIR: '/x' })).toBe('cursor');
    expect(detectHarness({ CODEX_HOME: '/x' })).toBe('codex');
    expect(detectHarness({ GEMINI_CLI: '1' })).toBe('gemini-cli');
  });

  it('does not treat GEMINI_API_KEY alone as Gemini CLI', () => {
    expect(detectHarness({ GEMINI_API_KEY: 'secret-key' })).toBe('unknown');
  });

  it('prefers Antigravity over a persistent CODEX_HOME shell variable', () => {
    expect(detectHarness({ ANTIGRAVITY_AGENT: '1', CODEX_HOME: '/Users/dev/.codex' })).toBe(
      'antigravity',
    );
  });

  it('reports unknown rather than guessing', () => {
    // Codex sets no per-subprocess marker, so an unmarked environment must degrade
    // honestly instead of being attributed to whatever ran last.
    expect(detectHarness({})).toBe('unknown');
  });

  it('records a model only when the environment offers one', () => {
    expect(detectModel({ ANTHROPIC_MODEL: 'opus' })).toBe('opus');
    expect(detectModel({ GEMINI_MODEL: 'gemini-pro' })).toBe('gemini-pro');
    expect(detectModel({})).toBeUndefined();
  });
});

describe('identity resolution order', () => {
  const session = { agent_id: 'agid-01aaaaaaaaaaaaaaaaaaaaaaaa', agent_name: 'session-agent' };

  it('prefers an explicit --as over everything', () => {
    const identity = resolveAgentIdentity({
      as: 'Explicit Name',
      session,
      env: { TBD_AGENT: 'env-agent', CLAUDECODE: '1' },
    });
    expect(identity.name).toBe('explicit-name');
    expect(identity.source).toBe('flag');
  });

  it('prefers $TBD_AGENT over the session', () => {
    const identity = resolveAgentIdentity({ session, env: { TBD_AGENT: 'env-agent' } });
    expect(identity.name).toBe('env-agent');
    expect(identity.source).toBe('env');
  });

  it('uses the session identity, carrying its id', () => {
    const identity = resolveAgentIdentity({ session, env: {} });
    expect(identity.name).toBe('session-agent');
    expect(identity.id).toBe(session.agent_id);
    expect(identity.source).toBe('session');
  });

  it('always resolves to something, even with nothing to go on', () => {
    // Resolution is total on purpose: a bead claimed by an imprecisely-named agent is
    // far better recorded than one claimed by nobody.
    const identity = resolveAgentIdentity({ env: {} });
    expect(identity.name.length).toBeGreaterThan(0);
    expect(identity.source).toBe('derived');
  });

  it('derives a name that names the harness and not the OS user', () => {
    // The existing user_map stance keeps person identity out of synced data by default;
    // an agent name should not be the thing that leaks it.
    const derived = derivedAgentName({ CLAUDECODE: '1' });
    expect(derived.startsWith('claude-code@')).toBe(true);
  });

  it('carries the harness and model through every resolution path', () => {
    const identity = resolveAgentIdentity({
      as: 'named',
      env: { CLAUDECODE: '1', ANTHROPIC_MODEL: 'opus' },
    });
    expect(identity.harness).toBe('claude-code');
    expect(identity.model).toBe('opus');
  });

  it('ignores a cached session belonging to a different harness', () => {
    const claudeSession = {
      agent_id: 'agid-01aaaaaaaaaaaaaaaaaaaaaaaa',
      agent_name: 'claude-code@dev.local',
    };
    const identity = resolveAgentIdentity({
      session: claudeSession,
      env: { ANTIGRAVITY_AGENT: '1' },
    });
    expect(identity.harness).toBe('antigravity');
    expect(identity.name.startsWith('antigravity@')).toBe(true);
    expect(identity.id).toBeUndefined();
    expect(identity.source).toBe('derived');
  });

  it('derives distinct deterministic conversation-scoped names and IDs for Antigravity', () => {
    const claudeSession = {
      agent_id: 'agid-01aaaaaaaaaaaaaaaaaaaaaaaa',
      agent_name: 'claude-code@dev.local',
    };
    const convA = resolveAgentIdentity({
      session: claudeSession,
      env: { ANTIGRAVITY_AGENT: '1', ANTIGRAVITY_CONVERSATION_ID: 'conv-aaa-111' },
    });
    const convB = resolveAgentIdentity({
      session: claudeSession,
      env: { ANTIGRAVITY_AGENT: '1', ANTIGRAVITY_CONVERSATION_ID: 'conv-bbb-222' },
    });
    const convAAgain = resolveAgentIdentity({
      session: claudeSession,
      env: { ANTIGRAVITY_AGENT: '1', ANTIGRAVITY_CONVERSATION_ID: 'conv-aaa-111' },
    });

    expect(convA.name).toMatch(/^antigravity-[0-9a-f]{8}@/);
    expect(convB.name).toMatch(/^antigravity-[0-9a-f]{8}@/);
    expect(convA.name).not.toBe(convB.name);
    expect(convA.name).toBe(convAAgain.name);

    const idA = deriveConversationAgentId('conv-aaa-111');
    const idB = deriveConversationAgentId('conv-bbb-222');
    expect(convA.id).toBe(idA);
    expect(convB.id).toBe(idB);
    expect(convAAgain.id).toBe(idA);
    expect(isAgentId(idA)).toBe(true);
    expect(idA).toBe(deriveConversationAgentId('CONV-AAA-111'));
    expect(idA).not.toBe(idB);
  });

  it('ignores falsy harness flags (0/false) and whitespace-only conversation IDs', () => {
    expect(
      resolveAgentIdentity({
        env: { ANTIGRAVITY_AGENT: '0', ANTIGRAVITY_CONVERSATION_ID: '   ', GEMINI_CLI: 'false' },
      }).harness,
    ).toBe('unknown');
    expect(resolveAgentIdentity({ env: { ANTIGRAVITY_AGENT: 'false' } }).harness).toBe('unknown');
    expect(resolveAgentIdentity({ env: { GEMINI_CLI: '0' } }).harness).toBe('unknown');
  });

  it('still prioritizes --as and TBD_AGENT over Antigravity conversation identity', () => {
    const env = {
      ANTIGRAVITY_AGENT: '1',
      ANTIGRAVITY_CONVERSATION_ID: 'conv-aaa-111',
      TBD_AGENT: 'custom-env',
    };
    expect(resolveAgentIdentity({ env }).name).toBe('custom-env');
    expect(resolveAgentIdentity({ as: 'custom-flag', env }).name).toBe('custom-flag');
  });

  it('sanitizes control characters, ANSI sequences, newlines, and length in agent model (B1)', () => {
    expect(sanitizeAgentModel('  \x1b[31mgemini-3-pro\x1b[0m\u202e\n=== INJECTED ===  ')).toBe(
      'gemini-3-pro === INJECTED ===',
    );
    expect(sanitizeAgentModel('\x1b[31m\n\t\x1b[0m')).toBeUndefined();
    const bounded = sanitizeAgentModel('a'.repeat(500));
    expect(bounded).toHaveLength(128);
    expect(
      resolveAgentIdentity({
        env: { TBD_AGENT_MODEL: 'claude\n\r\x1b[32m-opus\x1b[0m' },
      }).model,
    ).toBe('claude -opus');
  });
});
