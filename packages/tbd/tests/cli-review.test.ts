/**
 * `tbd review request|accept|reject`, `tbd update --review`, `tbd list --review`, and
 * `tbd close` clearing review, driven through the built CLI.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Each case spawns the built CLI several times; match the other binary-driving suites.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let repo: string;

function tbd(args: string[]): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd: repo,
    encoding: 'utf-8',
    env: { ...process.env, TBD_AGENT: 'claude-code' },
  }).trim();
}
function tbdFails(args: string[]): string {
  try {
    tbd(args);
  } catch (error) {
    const failure = error as { stderr?: string; stdout?: string };
    return `${failure.stderr ?? ''}${failure.stdout ?? ''}`;
  }
  throw new Error(`expected tbd ${args.join(' ')} to fail`);
}
const show = (id: string) => JSON.parse(tbd(['show', id, '--json'])) as Record<string, unknown>;
const create = (title: string, ...extra: string[]) =>
  (JSON.parse(tbd(['create', title, '--json', ...extra])) as { id: string }).id;
const readyIds = () =>
  (JSON.parse(tbd(['ready', '--json'])) as { id: string }[]).map((issue) => issue.id);

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-review-'));
  execFileSync('git', ['init', '-q', '.'], { cwd: repo });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo });
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo });
  tbd(['init', '--prefix=rev']);
}, 120_000);

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('tbd review request', () => {
  it('puts the work in review, in progress, and releases what it blocks', () => {
    const blocker = create('Pick the matching rule');
    const dependent = create('Build on the rule', '--depends-on', blocker);
    expect(readyIds()).not.toContain(dependent);

    tbd(['review', 'request', blocker]);
    const after = show(blocker);
    expect(after.review).toBe('pending');
    expect(after.status).toBe('in_progress');
    expect(after.started_at).toBeTruthy();
    expect(readyIds()).toContain(dependent);
  });

  it('skips closed work and work already in review', () => {
    const done = create('Already done');
    tbd(['close', done]);
    const output = JSON.parse(tbd(['review', 'request', done, '--json'])) as {
      results: { action: string; reason?: string }[];
    };
    expect(output.results[0]?.action).toBe('skipped');
  });
});

describe('tbd review accept', () => {
  it('closes the work as completed and clears review', () => {
    const id = create('Accept me');
    tbd(['review', 'request', id]);
    tbd(['review', 'accept', id]);
    const after = show(id);
    expect(after.status).toBe('closed');
    expect(after.review ?? null).toBeNull();
    expect(after.resolution ?? null).toBeNull();
  });

  it('skips work that is not pending review', () => {
    const id = create('Never requested');
    const output = JSON.parse(tbd(['review', 'accept', id, '--json'])) as {
      results: { action: string }[];
    };
    expect(output.results[0]?.action).toBe('skipped');
    expect(show(id).status).toBe('open');
  });
});

describe('tbd review reject', () => {
  it('requires a reason', () => {
    const id = create('Needs a reason');
    tbd(['review', 'request', id]);
    expect(tbdFails(['review', 'reject', id])).toContain('--reason');
  });

  it('reopens the work, records why, blocks again, and names work at risk', () => {
    const blocker = create('Tentative answer');
    const dependent = create('Built on the answer', '--depends-on', blocker);
    tbd(['review', 'request', blocker]);
    tbd(['start', dependent]);

    const output = JSON.parse(
      tbd(['review', 'reject', blocker, '--reason', 'Wrong rule', '--json']),
    ) as { results: { action: string }[]; at_risk: { id: string; status: string }[] };
    expect(output.results[0]?.action).toBe('reopened');
    expect(output.at_risk.map((entry) => entry.id)).toEqual([dependent]);

    const after = show(blocker);
    expect(after.status).toBe('open');
    expect(after.review ?? null).toBeNull();
    expect(String(after.notes)).toContain('Review rejected: Wrong rule');
  });
});

describe('review through update, list, and close', () => {
  it('sets and clears review with update --review', () => {
    const id = create('Field level');
    tbd(['update', id, '--review', 'pending']);
    expect(show(id).review).toBe('pending');
    tbd(['update', id, '--review', 'none']);
    expect(show(id).review ?? null).toBeNull();
  });

  it('filters the review queue with list --review pending', () => {
    const id = create('In the queue');
    tbd(['review', 'request', id]);
    const listed = (
      JSON.parse(tbd(['list', '--review', 'pending', '--json'])) as { id: string }[]
    ).map((issue) => issue.id);
    expect(listed).toContain(id);
    expect(listed.every((listedId) => show(listedId).review === 'pending')).toBe(true);
  });

  it('rejects a misspelled --review filter instead of listing nothing', () => {
    expect(tbdFails(['list', '--review', 'approved'])).toContain('Invalid --review value');
  });

  it('clears review on close, since closing is the sign-off', () => {
    const id = create('Closed directly');
    tbd(['review', 'request', id]);
    tbd(['close', id]);
    const after = show(id);
    expect(after.status).toBe('closed');
    expect(after.review ?? null).toBeNull();
  });
});

describe('pending review in summaries', () => {
  it('reports the count in prime and stats', () => {
    const id = create('Counted');
    tbd(['review', 'request', id]);
    const pending = (JSON.parse(tbd(['list', '--review', 'pending', '--json'])) as unknown[])
      .length;
    expect(tbd(['prime'])).toContain(`| ${pending} pending review`);
    expect(tbd(['stats'])).toMatch(new RegExp(`pending review\\s+${pending}\\b`));
    expect((JSON.parse(tbd(['stats', '--json'])) as { pendingReview: number }).pendingReview).toBe(
      pending,
    );
  });
});
