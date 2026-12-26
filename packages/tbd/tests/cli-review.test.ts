/**
 * `tbd review request|accept|reject`, `tbd update --review`, `tbd list --review`, and
 * `tbd close` clearing review, driven through the built CLI.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import * as storage from '../src/file/storage.js';
import * as errors from '../src/cli/lib/errors.js';
import { loadIdMapping, resolveToInternalId } from '../src/file/id-mapping.js';
import { reviewCommand } from '../src/cli/commands/review.js';
import { REVIEW_MAX_ISSUE_BYTES } from '../src/file/storage.js';
import { DEFAULT_MAX_BODY_BYTES } from '../src/lib/settings.js';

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

describe('a bead closed as a duplicate releases through its canonical bead', () => {
  it('blocks dependents, including ones added after the close, until the canonical releases', () => {
    const canonical = create('Canonical question');
    const duplicate = create('Same question, asked again');
    const before = create('Needed the answer before the close', '--depends-on', duplicate);
    expect(
      JSON.parse(
        tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical, '--json']),
      ),
    ).toEqual({ id: duplicate, closed: true, alreadyClosed: false });
    const after = create('Needs the answer after the close', '--depends-on', duplicate);
    expect(readyIds()).not.toContain(before);
    expect(readyIds()).not.toContain(after);
    // Nothing is written to the canonical bead: release is decided at read time.
    expect(show(canonical).dependencies ?? []).toEqual([]);

    tbd(['close', canonical]);
    expect(readyIds()).toEqual(expect.arrayContaining([before, after]));
  });

  it('reports work at risk on reopen only when the canonical bead had released it', () => {
    const canonical = create('Answered elsewhere');
    const duplicate = create('Answered elsewhere, again');
    const dependent = create('Built on the answer', '--depends-on', duplicate);
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);
    tbd(['start', dependent]);
    expect(JSON.parse(tbd(['reopen', duplicate, '--json']))).toEqual({
      id: duplicate,
      reopened: true,
    });
    tbd(['close', canonical]);
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);
    expect(
      (JSON.parse(tbd(['reopen', duplicate, '--json'])) as { at_risk: { id: string }[] }).at_risk,
    ).toEqual([expect.objectContaining({ id: dependent })]);
  });

  it('refuses a duplicate close that would wait on itself', () => {
    const lone = create('Its own duplicate?');
    expect(tbdFails(['close', lone, '--as', 'duplicate', '--duplicate-of', lone])).toContain(
      'cannot be a duplicate of itself',
    );
    const duplicate = create('Blocks what it duplicates');
    const middle = create('In between', '--depends-on', duplicate);
    const canonical = create('Waits on its own duplicate', '--depends-on', middle);
    expect(
      tbdFails(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]),
    ).toContain('would wait on that bead forever');
    const first = create('First of a pair');
    const second = create('Second of a pair');
    tbd(['close', first, '--as', 'duplicate', '--duplicate-of', second]);
    expect(tbdFails(['close', second, '--as', 'duplicate', '--duplicate-of', first])).toContain(
      'leads back to it',
    );
    expect(show(duplicate).status).toBe('open');
    expect(show(second).status).toBe('open');
  });

  it('refuses a duplicate close that would cycle through both blockers and duplicate targets', () => {
    const source = create('Would close as a duplicate');
    const blocked = create('Blocked by the source', '--depends-on', source);
    const alias = create('Duplicate of the blocked bead');
    tbd(['close', alias, '--as', 'duplicate', '--duplicate-of', blocked]);

    expect(tbdFails(['close', source, '--as', 'duplicate', '--duplicate-of', alias])).toContain(
      'would wait on that bead forever',
    );
    expect(show(source).status).toBe('open');

    const canonical = create('Canonical of an existing duplicate');
    const duplicate = create('Existing duplicate that blocks another bead');
    const dependent = create('Blocked through the existing duplicate', '--depends-on', duplicate);
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);

    expect(
      tbdFails(['close', canonical, '--as', 'duplicate', '--duplicate-of', dependent]),
    ).toContain('would wait on that bead forever');
    expect(show(canonical).status).toBe('open');
  });

  it('rejects a missing duplicate target and diagnoses a target lost after closing', async () => {
    const unknown = 'is-01aaaaaaaaaaaaaaaaaaaaaaaa';
    const duplicate = create('Bead with a missing target');
    expect(
      tbdFails(['close', duplicate, '--as', 'duplicate', '--duplicate-of', unknown]),
    ).toContain('is missing or unreadable');
    expect(show(duplicate).status).toBe('open');

    const target = create('Target lost after closing');
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', target]);
    const path = await storedPath(target);
    const original = await readFile(path, 'utf-8');
    await rm(path);
    try {
      const doctor = spawnSync(process.execPath, [BIN, 'doctor'], { cwd: repo, encoding: 'utf-8' });
      expect(`${doctor.stdout}${doctor.stderr}`).toContain('unavailable duplicate target');
    } finally {
      await writeFile(path, original);
    }
  });

  it('reports work at risk when closing pending work as a duplicate of an open bead', () => {
    const canonical = create('Still open elsewhere');
    const pending = create('Outcome awaiting review');
    const dependent = create('Proceeded on the outcome', '--depends-on', pending);
    tbd(['review', 'request', pending]);
    tbd(['start', dependent]);
    const output = JSON.parse(
      tbd(['close', pending, '--as', 'duplicate', '--duplicate-of', canonical, '--json']),
    ) as { at_risk?: { id: string }[] };
    expect(output.at_risk?.map((entry) => entry.id)).toEqual([dependent]);
  });

  it("names the duplicates' dependents when the canonical bead stops releasing", () => {
    const canonical = create('Canonical, closed then reopened');
    const duplicate = create('Duplicate of the canonical');
    const dependent = create('Proceeded through the duplicate', '--depends-on', duplicate);
    tbd(['close', canonical]);
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);
    tbd(['start', dependent]);
    expect(
      (JSON.parse(tbd(['reopen', canonical, '--json'])) as { at_risk?: { id: string }[] }).at_risk,
    ).toEqual([expect.objectContaining({ id: dependent })]);
  });

  it('names an unreadable canonical bead instead of silently reporting nothing', async () => {
    const canonical = create('Canonical that will be unreadable');
    const duplicate = create('Duplicate with an unreadable canonical');
    const dependent = create('Started on it', '--depends-on', duplicate);
    tbd(['close', canonical]);
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);
    tbd(['start', dependent]);
    const path = await storedPath(canonical);
    const saved = await readFile(path, 'utf-8');
    await writeFile(path, 'not a bead');
    try {
      const output = JSON.parse(tbd(['reopen', duplicate, '--json'])) as {
        at_risk?: { id: string }[];
        at_risk_unreadable?: string[];
      };
      expect(output.at_risk_unreadable).toHaveLength(1);
      expect(output.at_risk?.map((entry) => entry.id)).toEqual([dependent]);
    } finally {
      await writeFile(path, saved);
    }
  });

  it('is reported by doctor when a hand edit creates a wait cycle', async () => {
    const duplicate = create('Hand-edited into a cycle');
    const canonical = create('Blocked by its duplicate', '--depends-on', duplicate);
    const path = await storedPath(duplicate);
    const canonicalInternal = basename(await storedPath(canonical), '.md');
    const text = await readFile(path, 'utf-8');
    await writeFile(
      path,
      text.replace(
        'status: open',
        `status: closed\nclosed_at: 2026-12-02T00:00:00.000Z\nresolution: duplicate\nduplicate_of: ${canonicalInternal}`,
      ),
    );
    const doctor = spawnSync(process.execPath, [BIN, 'doctor'], {
      cwd: repo,
      encoding: 'utf-8',
      env: { ...process.env, TBD_AGENT: 'claude-code', NO_COLOR: '1' },
    });
    expect(`${doctor.stdout}${doctor.stderr}`).toContain('depends-on cycle');
    expect(`${doctor.stdout}${doctor.stderr}`).toContain('reopen it or close it --as canceled');
    tbd(['reopen', duplicate]);
  });

  it('can be returned to work with update --status, which clears the terminal fields', () => {
    const canonical = create('Canonical for update');
    const duplicate = create('Duplicate for update');
    tbd(['close', duplicate, '--as', 'duplicate', '--duplicate-of', canonical]);
    tbd(['update', duplicate, '--status', 'open']);
    const after = show(duplicate);
    expect(after.status).toBe('open');
    expect(after.resolution ?? null).toBeNull();
    expect(after.duplicate_of ?? null).toBeNull();
    expect(after.closed_at ?? null).toBeNull();
  });

  it('records closed_at when update --status closes work', () => {
    const work = create('Closed through update');
    tbd(['update', work, '--status', 'closed']);
    expect(show(work).closed_at).toBeTruthy();
  });
});

describe('every other write that blocks dependents again names work at risk', () => {
  /** A released blocker with one started dependent; returns both ids. */
  function released(release: 'close' | 'review'): { blocker: string; dependent: string } {
    const blocker = create(`Released by ${release}`);
    const dependent = create(`Started on the ${release} outcome`, '--depends-on', blocker);
    tbd(release === 'close' ? ['close', blocker] : ['review', 'request', blocker]);
    tbd(['start', dependent]);
    return { blocker, dependent };
  }
  const atRiskIds = (output: string) =>
    ((JSON.parse(output) as { at_risk?: { id: string }[] }).at_risk ?? []).map((e) => e.id);

  it('tbd reopen', () => {
    const { blocker, dependent } = released('close');
    expect(atRiskIds(tbd(['reopen', blocker, '--json']))).toEqual([dependent]);
  });

  it('tbd reopen keeps its legacy JSON when nothing had started', () => {
    const lone = create('Nothing depends on this');
    tbd(['close', lone]);
    expect(JSON.parse(tbd(['reopen', lone, '--json']))).toEqual({ id: lone, reopened: true });
  });

  it('tbd update --status open on closed work', () => {
    const { blocker, dependent } = released('close');
    expect(atRiskIds(tbd(['update', blocker, '--status', 'open', '--json']))).toEqual([dependent]);
  });

  it('reports an unreadable dependent instead of failing the write (advisory)', async () => {
    const { blocker, dependent } = released('close');
    const path = await storedPath(dependent);
    const saved = await readFile(path, 'utf-8');
    await rm(path);
    try {
      const output = JSON.parse(tbd(['reopen', blocker, '--json'])) as {
        reopened: boolean;
        at_risk_unreadable: string[];
      };
      expect(output.reopened).toBe(true);
      expect(output.at_risk_unreadable).toHaveLength(1);
      expect(show(blocker).status).toBe('open');
    } finally {
      await writeFile(path, saved);
    }
  });

  it('previews work at risk in --dry-run', () => {
    const { blocker, dependent } = released('close');
    const preview = JSON.parse(tbd(['reopen', blocker, '--dry-run', '--json'])) as {
      at_risk?: { id: string }[];
    };
    expect(preview.at_risk?.map((entry) => entry.id)).toEqual([dependent]);
    expect(show(blocker).status).toBe('closed');
  });

  it('tbd update --review none, single and bulk', () => {
    const one = released('review');
    expect(atRiskIds(tbd(['update', one.blocker, '--review', 'none', '--json']))).toEqual([
      one.dependent,
    ]);
    const a = released('review');
    const b = released('review');
    expect(
      atRiskIds(tbd(['update', a.blocker, b.blocker, '--review', 'none', '--json'])).sort(),
    ).toEqual([a.dependent, b.dependent].sort());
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

describe('review validation and terminal cleanup', () => {
  it('rejects blank reasons without changing the bead', () => {
    const id = create('Blank reason');
    tbd(['review', 'request', id]);
    const before = show(id);
    expect(tbdFails(['review', 'reject', id, '--reason', '   '])).toContain('--reason');
    expect(show(id)).toEqual(before);
  });

  it('validates review filters before resolving unknown parents', () => {
    expect(tbdFails(['list', '--parent', 'rev-zzzz', '--review', 'approved', '--json'])).toContain(
      'Invalid --review value',
    );
  });

  it('clears review and holds on both direct close paths', () => {
    for (const command of ['close', 'update']) {
      const id = create(`Held ${command}`);
      tbd(['review', 'request', id]);
      tbd(['pause', id, '--until', '2026-12-31']);
      tbd(command === 'close' ? ['close', id] : ['update', id, '--status', 'closed']);
      const after = show(id);
      expect(after.status).toBe('closed');
      expect(after.review ?? null).toBeNull();
      expect(after.hold ?? null).toBeNull();
      expect(after.hold_until ?? null).toBeNull();
    }
  });

  it('preflights review on every target before previews or writes', () => {
    const open = create('Open preflight');
    const closed = create('Closed preflight');
    tbd(['close', closed]);
    const before = [show(open), show(closed)];
    for (const ids of [[closed], [open, closed], [closed, open]]) {
      for (const preview of [[], ['--dry-run']]) {
        expect(tbdFails(['update', ...ids, '--review', 'pending', '--json', ...preview])).toContain(
          'review',
        );
        expect([show(open), show(closed)]).toEqual(before);
      }
    }
  });

  it('applies explicit review values from YAML round-trip edits', async () => {
    const id = create('Round trip review');
    const path = join(repo, 'edit-review.md');
    await writeFile(path, '---\nreview: pending\n---\n');
    tbd(['update', id, '--from-file', path]);
    expect(show(id).review).toBe('pending');
    await writeFile(path, '---\npriority: 1\n---\n');
    tbd(['update', id, '--from-file', path]);
    expect(show(id).review).toBe('pending');
    await writeFile(path, '---\nreview: null\n---\n');
    tbd(['update', id, '--from-file', path]);
    expect(show(id).review ?? null).toBeNull();
    const before = show(id);
    await writeFile(path, '---\nreview: approved\n---\n');
    expect(tbdFails(['update', id, '--from-file', path])).toContain('review');
    expect(show(id)).toEqual(before);
    await rm(path);
  });

  it('keeps quiet rejection silent and renders one safe line per dependent', () => {
    const blocker = create('Quiet blocker');
    const title = 'Line one\nLine two\twith\u202eformat';
    const dependent = create(title, '--depends-on', blocker);
    tbd(['review', 'request', blocker]);
    tbd(['start', dependent]);
    const quiet = spawnSync(
      process.execPath,
      [BIN, 'review', 'reject', blocker, '--reason', 'Change', '--quiet'],
      {
        cwd: repo,
        encoding: 'utf-8',
        env: { ...process.env, TBD_AGENT: 'claude-code' },
      },
    );
    expect(quiet.status).toBe(0);
    expect(quiet.stdout).toBe('');
    expect(quiet.stderr).toBe('');
    tbd(['review', 'request', blocker]);
    // The rows go to stderr with their warning header, so stdout stays the result.
    const text = spawnSync(
      process.execPath,
      [BIN, 'review', 'reject', blocker, '--reason', 'Change'],
      {
        cwd: repo,
        encoding: 'utf-8',
        env: { ...process.env, TBD_AGENT: 'claude-code' },
      },
    );
    expect(text.stderr).toContain('Line one Line two withformat');
    expect(text.stderr).not.toMatch(/[\u202e\t]/u);
    expect(text.stdout).not.toContain('Line one');
    tbd(['review', 'request', blocker]);
    const json = JSON.parse(tbd(['review', 'reject', blocker, '--reason', 'Change', '--json'])) as {
      at_risk: { title: string }[];
    };
    expect(json.at_risk.find((entry) => entry.title === title)).toBeDefined();
  });
});

async function storedPath(id: string): Promise<string> {
  const mapping = await loadIdMapping(storeDir());
  return join(storeDir(), 'issues', `${resolveToInternalId(id, mapping)}.md`);
}

function storeDir(): string {
  return join(repo, '.git', 'tbd', 'data-sync-worktree', '.tbd', 'data-sync');
}

describe('review input snapshots', () => {
  it('requires a complete graph before rejecting, then reports transitive impact on retry', async () => {
    const first = create('Snapshot first');
    const middle = create('Snapshot middle', '--depends-on', first);
    const last = create('Snapshot last', '--depends-on', middle);
    tbd(['review', 'request', first, middle]);
    tbd(['start', last]);
    const path = await storedPath(middle);
    const original = await readFile(path, 'utf-8');
    const before = show(first);
    try {
      await writeFile(path, 'invalid record');
      expect(tbdFails(['review', 'reject', first, '--reason', 'Rework', '--json'])).toContain(
        'incomplete issue snapshot',
      );
      expect(show(first)).toEqual(before);
    } finally {
      await writeFile(path, original);
    }
    const result = JSON.parse(tbd(['review', 'reject', first, '--reason', 'Rework', '--json'])) as {
      at_risk: { id: string }[];
    };
    expect(result.at_risk.map((entry) => entry.id)).toContain(last);
  });

  it('does not load the unrelated graph for a leaf-only rejection batch', async () => {
    const first = create('Leaf one');
    const second = create('Leaf two');
    tbd(['review', 'request', first, second]);
    const extra = join(storeDir(), 'issues', 'unrelated-invalid.md');
    try {
      await writeFile(extra, 'invalid record');
      const result = JSON.parse(
        tbd(['review', 'reject', first, second, '--reason', 'Change', '--json']),
      ) as {
        at_risk: unknown[];
      };
      expect(result.at_risk).toEqual([]);
      expect(show(first).review ?? null).toBeNull();
      expect(show(second).review ?? null).toBeNull();
    } finally {
      await rm(extra, { force: true });
    }
  });

  it('rejects oversized snapshot records before saving a rejection', async () => {
    const first = create('Bounded first');
    const dependent = create('Bounded dependent', '--depends-on', first);
    tbd(['review', 'request', first]);
    const before = show(first);
    const extra = await storedPath(dependent);
    const original = await readFile(extra, 'utf-8');
    try {
      await writeFile(extra, Buffer.alloc(REVIEW_MAX_ISSUE_BYTES + 1, 32));
      expect(tbdFails(['review', 'reject', first, '--reason', 'Rework', '--json'])).toContain(
        `exceeds ${REVIEW_MAX_ISSUE_BYTES} bytes`,
      );
      expect(show(first)).toEqual(before);
    } finally {
      await writeFile(extra, original);
    }
  });

  it('binds selected records to filenames before any batch write, including ignore-missing', async () => {
    const first = create('Selected first');
    const second = create('Selected second');
    const other = create('Unselected record');
    const path = await storedPath(second);
    const original = await readFile(path, 'utf-8');
    const otherPath = await storedPath(other);
    const otherBytes = await readFile(otherPath, 'utf-8');
    const firstBefore = show(first);
    try {
      await writeFile(path, otherBytes);
      for (const ignore of [[], ['--ignore-missing']]) {
        expect(tbdFails(['review', 'request', first, second, ...ignore])).toContain(
          'does not match',
        );
        expect(show(first)).toEqual(firstBefore);
        expect(await readFile(otherPath, 'utf-8')).toBe(otherBytes);
      }
    } finally {
      await writeFile(path, original);
    }
  });

  it.skipIf(process.platform === 'win32')(
    'rejects link-shaped targets before any batch write',
    async () => {
      const first = create('Regular first');
      const linked = create('Linked target');
      const path = await storedPath(linked);
      const original = await readFile(path, 'utf-8');
      const fixture = join(repo, 'linked-record.md');
      const firstBefore = show(first);
      try {
        await writeFile(fixture, original);
        await rm(path);
        await symlink(fixture, path);
        expect(tbdFails(['review', 'request', first, linked, '--ignore-missing'])).toContain(
          'regular file',
        );
        expect(show(first)).toEqual(firstBefore);
        expect(await readFile(fixture, 'utf-8')).toBe(original);
      } finally {
        await rm(path, { force: true });
        await writeFile(path, original);
        await rm(fixture, { force: true });
      }
    },
  );

  it('preflights selected and dependent display mappings before writes, then permits repair and retry', async () => {
    const first = create('Mapping blocker');
    const dependent = create('Mapping dependent', '--depends-on', first);
    tbd(['review', 'request', first]);
    tbd(['start', dependent]);
    const mappingPath = join(storeDir(), 'mappings', 'ids.yml');
    const original = await readFile(mappingPath, 'utf-8');
    const mapping = await loadIdMapping(storeDir());
    const firstInternal = resolveToInternalId(first, mapping);
    const dependentInternal = resolveToInternalId(dependent, mapping);
    const path = await storedPath(first);
    const before = await readFile(path, 'utf-8');
    try {
      for (const missing of [firstInternal, dependentInternal]) {
        await writeFile(
          mappingPath,
          original
            .split('\n')
            .filter((line) => !line.includes(missing.slice(3)))
            .join('\n'),
        );
        expect(
          tbdFails(['review', 'reject', firstInternal, '--reason', 'Rework', '--json']),
        ).toContain('No short ID mapping');
        expect(await readFile(path, 'utf-8')).toBe(before);
      }
    } finally {
      await writeFile(mappingPath, original);
    }
    const result = JSON.parse(tbd(['review', 'reject', first, '--reason', 'Rework', '--json'])) as {
      at_risk: { id: string }[];
    };
    expect(result.at_risk.map((entry) => entry.id)).toContain(dependent);

    // A selected unmapped record must also remain unchanged on a request.
    const requestBefore = await readFile(path, 'utf-8');
    try {
      await writeFile(
        mappingPath,
        original
          .split('\n')
          .filter((line) => !line.includes(firstInternal.slice(3)))
          .join('\n'),
      );
      expect(tbdFails(['review', 'request', firstInternal, '--json'])).toContain(
        'No short ID mapping',
      );
      expect(await readFile(path, 'utf-8')).toBe(requestBefore);
    } finally {
      await writeFile(mappingPath, original);
    }
  });
});

it('keeps prime and blocked consistent for explicit blocks and closed dependents', () => {
  const first = create('Count blocker');
  const explicit = create('Count explicit', '--depends-on', first);
  tbd(['update', explicit, '--status', 'blocked']);
  tbd(['review', 'request', first]);
  const count = () => (JSON.parse(tbd(['blocked', '--json'])) as unknown[]).length;
  const primeCount = () => Number(/\| (\d+) blocked/.exec(tbd(['prime']))?.[1] ?? 0);
  expect(primeCount()).toBe(count());
  tbd(['close', explicit]);
  tbd(['review', 'reject', first, '--reason', 'Rework']);
  expect(primeCount()).toBe(count());
});

it('reports successful upstream rejections and failed selected dependents without losing impact', async () => {
  const upstream = create('Partial upstream');
  const downstream = create('Partial downstream', '--depends-on', upstream);
  const unrelated = create('Partial unrelated');
  const unrelatedDependent = create('Partial unrelated dependent', '--depends-on', unrelated);
  tbd(['review', 'request', upstream, downstream, unrelated]);
  tbd(['start', unrelatedDependent]);
  const downstreamBefore = show(downstream);
  const unrelatedBefore = show(unrelated);
  const upstreamInternal = resolveToInternalId(upstream, await loadIdMapping(storeDir()));
  const realWrite = storage.writeIssue;
  const init = vi.spyOn(errors, 'requireInit').mockResolvedValue(repo);
  const writes = vi
    .spyOn(storage, 'writeIssue')
    .mockImplementation(async (base, issue, expected) => {
      if (issue.id !== upstreamInternal) {
        throw new Error('EIO: injected issue publication failure');
      }
      return realWrite(base, issue, expected);
    });
  const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    const root = new Command().option('--json').addCommand(reviewCommand);
    await expect(
      root.parseAsync(
        ['review', 'reject', upstream, downstream, unrelated, '--reason', 'Rework', '--json'],
        { from: 'user' },
      ),
    ).rejects.toThrow('2 of 3 attempted reject review writes failed');
    const result = JSON.parse(String(output.mock.calls[0]?.[0])) as {
      results: { id: string; action: string }[];
      at_risk: { id: string; status: string }[];
    };
    expect(result.results.map((entry) => entry.action)).toEqual(['reopened', 'failed', 'failed']);
    expect(result.at_risk).toEqual([
      { id: downstream, title: 'Partial downstream', status: 'in_progress' },
    ]);
  } finally {
    init.mockRestore();
    writes.mockRestore();
    output.mockRestore();
  }
  expect(show(upstream).status).toBe('open');
  expect(show(downstream)).toEqual(downstreamBefore);
  expect(show(unrelated)).toEqual(unrelatedBefore);
});

it('validates appended rejection notes for every target before previews or writes', async () => {
  const first = create('Notes preflight first');
  const second = create('Notes preflight second');
  tbd(['review', 'request', first, second]);
  const notesPath = join(repo, 'preflight-notes.txt');
  await writeFile(notesPath, 'x'.repeat(DEFAULT_MAX_BODY_BYTES));
  try {
    tbd(['update', second, '--notes-file', notesPath]);
  } finally {
    await rm(notesPath, { force: true });
  }
  const before = [show(first), show(second)];
  for (const preview of [[], ['--dry-run']]) {
    expect(
      tbdFails(['review', 'reject', first, second, '--reason', 'Rework', '--json', ...preview]),
    ).toContain('notes');
    expect([show(first), show(second)]).toEqual(before);
  }
});

it('reads an older f08 lifecycle write and reblocks dependents on a current-client reopen', async () => {
  const blocker = create('Legacy writer blocker');
  const dependent = create('Legacy writer dependent', '--depends-on', blocker);
  tbd(['review', 'request', blocker]);
  const path = await storedPath(blocker);
  const original = await readFile(path, 'utf-8');
  // The preceding f08 client closes status while preserving the unknown review key.
  await writeFile(path, original.replace('status: in_progress', 'status: closed'));
  expect(show(blocker).status).toBe('closed');
  expect(show(blocker).review ?? null).toBeNull();
  const listed = JSON.parse(tbd(['list', '--all', '--json'])) as { id: string }[];
  expect(listed.map((issue) => issue.id)).toContain(blocker);
  tbd(['reopen', blocker]);
  expect(show(blocker).review ?? null).toBeNull();
  expect(readyIds()).not.toContain(dependent);
});
