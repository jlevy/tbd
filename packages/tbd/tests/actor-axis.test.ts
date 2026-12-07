/**
 * The actor axis: who is accountable versus who is acting.
 *
 * `tbd start` used to claim by writing the agent name into `assignee`, because that was
 * the only actor field there was. In an agent-driven repository that is the wrong
 * field: `assignee` answers "whose plate is this on", and an agent in that slot
 * destroys the answer while adding one nobody asked for. A claim is a delegation, so it
 * writes `delegate` and leaves `assignee` alone.
 *
 * These tests drive the built CLI rather than the handler, because the claim's value is
 * the observable end state of the bead file — which field moved, and which did not.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every case here spawns the built CLI several times, which costs seconds rather than
// milliseconds and is sensitive to whatever else the suite is running in parallel. The
// 5s default is a load measurement, not a correctness signal; this matches the timeout
// the other binary-driving suites use.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));

let repo: string;

/** Run the built CLI in the scratch repo, returning trimmed stdout. */
function tbd(args: string[], env: Record<string, string> = {}): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd: repo,
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  }).trim();
}

function show(id: string): Record<string, unknown> {
  return JSON.parse(tbd(['show', id, '--json'])) as Record<string, unknown>;
}

function create(title: string, args: string[] = []): string {
  return (JSON.parse(tbd(['create', title, ...args, '--json'])) as { id: string }).id;
}

/** The structured result of `tbd start --json`, which collaborators check instead of the exit code. */
interface StartResult {
  claimed: string[];
  skipped: { id: string; reason: string }[];
  delegate: string;
}

function startJson(id: string, args: string[] = [], env: Record<string, string> = {}): StartResult {
  return JSON.parse(tbd(['start', id, ...args, '--json'], env)) as StartResult;
}

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-actor-'));
  execFileSync('git', ['init', '-q', '.'], { cwd: repo });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo });
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo });
  tbd(['init', '--prefix=act']);
}, 120_000);

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('tbd start claims the acting axis', () => {
  it('writes the agent to delegate and leaves assignee untouched', () => {
    const id = create('Claim me');
    tbd(['update', id, '--assignee', 'josh']);
    tbd(['start', id], { TBD_AGENT: 'claude-code' });

    const issue = show(id);
    expect(issue.status).toBe('in_progress');
    expect(issue.delegate).toBe('claude-code');
    // The accountable human survives the claim. This is the whole point.
    expect(issue.assignee).toBe('josh');
  });

  it('claims an unassigned bead without inventing an assignee', () => {
    const id = create('No owner');
    tbd(['start', id], { TBD_AGENT: 'claude-code' });

    const issue = show(id);
    expect(issue.delegate).toBe('claude-code');
    expect(issue.assignee ?? null).toBeNull();
  });

  it('reports another agent’s live claim instead of stealing it', () => {
    const id = create('Contended');
    tbd(['start', id], { TBD_AGENT: 'agent-one' });
    const out = tbd(['start', id], { TBD_AGENT: 'agent-two' });

    expect(out).toContain('already claimed by agent-one');
    expect(show(id).delegate).toBe('agent-one');
  });

  it('reports a foreign claim as structured skipped work without failing', () => {
    const id = create('Structured contention');
    tbd(['start', id], { TBD_AGENT: 'agent-one' });

    expect(startJson(id, [], { TBD_AGENT: 'agent-two' })).toEqual({
      claimed: [],
      skipped: [{ id, reason: 'already claimed by agent-one' }],
      delegate: 'agent-two',
    });
    expect(show(id).delegate).toBe('agent-one');
  });

  it('is idempotent for the same agent', () => {
    const id = create('Mine already');
    tbd(['start', id], { TBD_AGENT: 'agent-one' });
    expect(tbd(['start', id], { TBD_AGENT: 'agent-one' })).toContain('already yours');
    expect(startJson(id, ['--as', 'agent-one'])).toEqual({
      claimed: [],
      skipped: [{ id, reason: 'already yours' }],
      delegate: 'agent-one',
    });
    expect(show(id).delegate).toBe('agent-one');
  });

  // The guard covers only in-progress work, so coordinate-collaborators tells an agent to
  // read `delegate` before claiming rather than trusting `claimed` alone.
  it.each([
    [
      'update --delegate',
      () => {
        const id = create('Assigned by update');
        tbd(['update', id, '--delegate', 'agent-one']);
        return id;
      },
    ],
    ['create --delegate', () => create('Assigned at create', ['--delegate', 'agent-one'])],
  ])('replaces a delegate set by %s on an open bead', (_how, assignAhead) => {
    const id = assignAhead();
    expect(show(id)).toMatchObject({ status: 'open', delegate: 'agent-one' });

    expect(startJson(id, ['--as', 'agent-two'])).toEqual({
      claimed: [id],
      skipped: [],
      delegate: 'agent-two',
    });
    expect(show(id)).toMatchObject({ status: 'in_progress', delegate: 'agent-two' });
  });
});

describe('delegate is settable directly', () => {
  it('continues an explicit handoff using the resolved incoming actor name', () => {
    const id = create('Explicit handoff');
    tbd(['start', id, '--as', 'agent-one']);
    const identity = JSON.parse(tbd(['whoami', '--as', 'Agent Two', '--json'])) as { name: string };
    expect(identity.name).toBe('agent-two');
    const alias = JSON.parse(tbd(['whoami', '--as', 'agent-two', '--json'])) as { name: string };
    expect(alias.name).toBe(identity.name);
    tbd(['update', id, '--delegate', identity.name]);

    expect(startJson(id, ['--as', 'Agent Two'])).toEqual({
      claimed: [],
      skipped: [{ id, reason: 'already yours' }],
      delegate: identity.name,
    });
    expect(show(id)).toMatchObject({ status: 'in_progress', delegate: identity.name });
  });

  // `update --delegate` is an override and does not normalize, so a raw name is a
  // different actor from the one `start --as` resolves it to.
  it('stores a raw --delegate verbatim, so start under that name reports a foreign claim', () => {
    const id = create('Raw handoff');
    tbd(['start', id, '--as', 'agent-one']);
    tbd(['update', id, '--delegate', 'Agent Two']);
    expect(show(id).delegate).toBe('Agent Two');

    expect(startJson(id, ['--as', 'Agent Two'])).toEqual({
      claimed: [],
      skipped: [{ id, reason: 'already claimed by Agent Two' }],
      delegate: 'agent-two',
    });
    expect(show(id).delegate).toBe('Agent Two');
  });

  it('accepts --delegate on create and update, and clears on empty', () => {
    const id = create('Direct');
    tbd(['update', id, '--delegate', 'cyrus']);
    expect(show(id).delegate).toBe('cyrus');

    // The empty-string-clears convention every other actor flag uses.
    tbd(['update', id, '--delegate', '']);
    expect(show(id).delegate ?? null).toBeNull();
  });
});

describe('readiness follows the acting axis', () => {
  it('keeps accountable-but-unclaimed work in the ready pool', () => {
    const id = create('Owned but unclaimed');
    tbd(['update', id, '--assignee', 'josh']);
    // Recording who is accountable must not empty the ready list. In an agent-driven
    // repository one human is accountable for nearly everything, so treating
    // `assignee` as "taken" would leave `tbd ready` permanently empty.
    expect(tbd(['ready', '--json'])).toContain(id);
  });

  it('drops work once an agent is actually acting on it', () => {
    const id = create('Claimed');
    tbd(['update', id, '--delegate', 'claude-code']);
    expect(tbd(['ready', '--json'])).not.toContain(id);
  });

  it('drops held work regardless of its dependencies', () => {
    const paused = create('Set down');
    const blocked = create('Waiting');
    tbd(['pause', paused]);
    tbd(['update', blocked, '--hold', 'blocked']);

    const ready = tbd(['ready', '--json']);
    expect(ready).not.toContain(paused);
    expect(ready).not.toContain(blocked);

    // And returns once the hold lifts.
    tbd(['resume', paused]);
    expect(tbd(['ready', '--json'])).toContain(paused);
  });
});

describe('Antigravity conversation identity isolation and whoami --ensure-id (A3, B5)', () => {
  it('isolates interleaved Antigravity conversations on tbd start without polluting shared state.yml', () => {
    // Seed a Claude Code session in `.tbd/state.yml`.
    const claudeWhoami = JSON.parse(
      tbd(['whoami', '--ensure-id', '--json'], {
        CLAUDECODE: '1',
        ANTIGRAVITY_AGENT: '',
        ANTIGRAVITY_CONVERSATION_ID: '',
        TBD_AGENT: '',
      }),
    ) as { name: string; id: string; harness: string };
    expect(claudeWhoami.harness).toBe('claude-code');
    expect(claudeWhoami.id).toMatch(/^agid-/);

    const envA = {
      CLAUDECODE: '',
      CLAUDE_CODE_ENTRYPOINT: '',
      ANTIGRAVITY_AGENT: '1',
      ANTIGRAVITY_CONVERSATION_ID: 'conv-alpha-111',
      TBD_AGENT: '',
    };
    const envB = {
      CLAUDECODE: '',
      CLAUDE_CODE_ENTRYPOINT: '',
      ANTIGRAVITY_AGENT: '1',
      ANTIGRAVITY_CONVERSATION_ID: 'conv-beta-222',
      TBD_AGENT: '',
    };

    const whoA1 = JSON.parse(tbd(['whoami', '--ensure-id', '--json'], envA)) as {
      name: string;
      id: string;
      harness: string;
    };
    const whoA2 = JSON.parse(tbd(['whoami', '--ensure-id', '--json'], envA)) as {
      name: string;
      id: string;
      harness: string;
    };
    const whoB = JSON.parse(tbd(['whoami', '--ensure-id', '--json'], envB)) as {
      name: string;
      id: string;
      harness: string;
    };

    expect(whoA1.harness).toBe('antigravity');
    expect(whoA1.name).toMatch(/^antigravity-[0-9a-f]{8}@/);
    expect(whoA1).toEqual(whoA2);
    expect(whoB.name).not.toBe(whoA1.name);
    expect(whoB.id).not.toBe(whoA1.id);
    expect(whoA1.id).not.toBe(claudeWhoami.id);

    // Interleaved claims: conversation B sees conversation A's live claim instead of "already yours".
    const id = create('Concurrent Antigravity claim');
    expect(startJson(id, [], envA)).toEqual({
      claimed: [id],
      skipped: [],
      delegate: whoA1.name,
    });
    expect(startJson(id, [], envA)).toEqual({
      claimed: [],
      skipped: [{ id, reason: 'already yours' }],
      delegate: whoA1.name,
    });
    expect(startJson(id, [], envB)).toEqual({
      claimed: [],
      skipped: [{ id, reason: `already claimed by ${whoA1.name}` }],
      delegate: whoB.name,
    });

    // Claude Code's cached session in `.tbd/state.yml` remained intact.
    const claudeAfter = JSON.parse(
      tbd(['whoami', '--json'], {
        CLAUDECODE: '1',
        ANTIGRAVITY_AGENT: '',
        ANTIGRAVITY_CONVERSATION_ID: '',
        TBD_AGENT: '',
      }),
    ) as { name: string; id: string; harness: string };
    expect(claudeAfter.id).toBe(claudeWhoami.id);
    expect(claudeAfter.name).toBe(claudeWhoami.name);
  });
});
