/** Review transition evidence survives approximate workspace and outbox merges. */

import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { mergeIssues } from '../src/file/git.js';
import { initConfig } from '../src/file/config.js';
import { readIssue, writeIssue } from '../src/file/storage.js';
import { importFromWorkspace, saveToWorkspace } from '../src/file/workspace.js';
import { recordReviewTransition } from '../src/lib/issue-review.js';
import { AtticEntrySchema, IssueSchema } from '../src/lib/schemas.js';
import type { Issue } from '../src/lib/types.js';
import { createTestIssue, testId, TEST_ULIDS } from './test-helpers.js';

const T0 = '2026-11-30T00:00:00.000Z';
const T1 = '2026-11-30T01:00:00.000Z';
const T2 = '2026-11-30T02:00:00.000Z';
const T3 = '2026-11-30T03:00:00.000Z';
const id = testId(TEST_ULIDS.ULID_1);
function issue(overrides: Partial<Issue> = {}): Issue {
  return IssueSchema.parse(
    createTestIssue({ id, title: 'Review outcome', status: 'open', created_at: T0, ...overrides }),
  );
}

let root: string;
let live: string;
let workspace: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tbd-review-workspace-'));
  await initConfig(root, '0.12.1', 'test');
  live = join(root, 'live');
  workspace = join(root, 'workspace');
  for (const dir of [live, workspace]) {
    await mkdir(join(dir, 'issues'), { recursive: true });
    await mkdir(join(dir, 'mappings'));
  }
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function merge(direction: 'save' | 'import'): Promise<{ stored: Issue; attic: string }> {
  if (direction === 'save') {
    await saveToWorkspace(root, live, { dir: workspace });
    return { stored: await readIssue(workspace, id), attic: join(workspace, 'attic') };
  }
  await importFromWorkspace(root, live, { dir: workspace });
  return { stored: await readIssue(live, id), attic: join(live, 'attic') };
}

describe('review workspace reconciliation', () => {
  for (const direction of ['save', 'import'] as const) {
    it.each([true, false])(
      `retains stamped rejection versus stale pending on ${direction} (live rejected: %s)`,
      async (liveRejected) => {
        const rejected = issue({
          review: null,
          review_changed_at: T2,
          updated_at: T2,
          notes: 'Review rejected: Corrections required',
          version: 3,
        });
        const pending = issue({
          review: 'pending',
          review_changed_at: T0,
          updated_at: T3,
          title: 'Unrelated later retitle',
          version: 4,
        });
        await writeIssue(live, liveRejected ? rejected : pending);
        await writeIssue(workspace, liveRejected ? pending : rejected);
        const { stored, attic } = await merge(direction);
        expect(stored.status).toBe('open');
        expect(stored.review).toBeNull();
        expect(stored.review_changed_at).toBe(T2);
        expect(stored.notes).toBe(rejected.notes);
        expect(stored.title).toBe('Unrelated later retitle');
        const evidence = [];
        for (const file of (await readdir(attic)).filter((name) => name.endsWith('.yml'))) {
          evidence.push(AtticEntrySchema.parse(parse(await readFile(join(attic, file), 'utf8'))));
        }
        expect(evidence).toContainEqual(
          expect.objectContaining({
            field: 'review_lifecycle',
            lost_value: expect.stringContaining('pending'),
          }),
        );
      },
    );

    it(`keeps a fresh stamped terminal outcome through ${direction} and the return trip`, async () => {
      await writeIssue(live, issue({ updated_at: T0 }));
      const accepted = issue({
        status: 'closed',
        review: null,
        review_changed_at: T2,
        closed_at: T2,
        close_reason: 'Approved before offline sync',
        notes: 'The accepted outcome',
        updated_at: T2,
        version: 3,
      });
      await writeIssue(workspace, accepted);
      const first = await merge(direction);
      expect(first.stored.status).toBe('closed');
      expect(first.stored.review_changed_at).toBe(T2);
      expect(first.stored.closed_at).toBe(T2);
      expect(first.stored.close_reason).toBe(accepted.close_reason);
      expect(first.stored.notes).toBe(accepted.notes);
      const second = await merge(direction === 'save' ? 'import' : 'save');
      expect(second.stored.status).toBe('closed');
      expect(second.stored.review_changed_at).toBe(T2);
      expect(second.stored.close_reason).toBe(accepted.close_reason);
    });

    it(`keeps a later close after a stamped rejection through ${direction} and the return trip`, async () => {
      const rejected = issue({
        review: null,
        review_changed_at: T1,
        updated_at: T1,
        notes: 'Review rejected: Corrections required',
        version: 3,
      });
      const closed = issue({
        ...rejected,
        status: 'closed',
        review_changed_at: T2,
        closed_at: T2,
        close_reason: 'Corrections completed',
        updated_at: T2,
        version: 4,
      });
      await writeIssue(live, rejected);
      await writeIssue(workspace, closed);
      const first = await merge(direction);
      expect(first.stored.status).toBe('closed');
      expect(first.stored.review_changed_at).toBe(T2);
      expect(first.stored.close_reason).toBe(closed.close_reason);
      expect(first.stored.notes).toBe(rejected.notes);
      const second = await merge(direction === 'save' ? 'import' : 'save');
      expect(second.stored.status).toBe('closed');
      expect(second.stored.review_changed_at).toBe(T2);
      expect(second.stored.notes).toBe(rejected.notes);
    });

    it(`keeps an ambiguous reblock after a later unstamped legacy replay on ${direction}`, async () => {
      const accepted = issue({
        status: 'closed',
        closed_at: T1,
        updated_at: T3,
        notes: 'Legacy approval notes',
        version: 3,
      });
      const pending = issue({
        review: 'pending',
        updated_at: T2,
        notes: 'Tentative outcome notes',
        version: 2,
      });
      await writeIssue(live, accepted);
      await writeIssue(workspace, pending);
      const first = await merge(direction);
      expect(first.stored.status).toBe('open');
      expect(first.stored.review).toBeNull();
      const staleDir = direction === 'save' ? live : workspace;
      const replayedAt = new Date(Date.parse(first.stored.updated_at) + 60_000).toISOString();
      await writeIssue(
        staleDir,
        issue({
          ...accepted,
          updated_at: replayedAt,
          title: 'Later legacy retitle',
          labels: ['later-label'],
          version: 4,
        }),
      );
      const replayed = await merge(direction);
      expect(replayed.stored.status).toBe('open');
      expect(replayed.stored.review).toBeNull();
      expect(replayed.stored.review_changed_at).toBe(T3);
      expect(replayed.stored.closed_at ?? null).toBeNull();
      expect(replayed.stored.notes).toBe(first.stored.notes);
      expect(replayed.stored.title).toBe('Later legacy retitle');
      expect(replayed.stored.labels).toContain('later-label');
      const entries = [];
      for (const file of (await readdir(replayed.attic)).filter((name) => name.endsWith('.yml'))) {
        entries.push(
          AtticEntrySchema.parse(parse(await readFile(join(replayed.attic, file), 'utf8'))),
        );
      }
      const repeated = entries.filter(
        (entry) =>
          entry.field === 'review_lifecycle' && entry.context.local_updated_at === replayedAt,
      );
      expect(repeated).toHaveLength(1);
      expect(repeated[0]?.loser_source).toBe('local');
      expect(JSON.parse(repeated[0]!.lost_value)).toMatchObject({
        status: 'closed',
        notes: accepted.notes,
      });
    });

    it(`keeps a fresh stamped request through ordinary ${direction} and the return trip`, async () => {
      await writeIssue(live, issue({ updated_at: T0 }));
      await writeIssue(
        workspace,
        issue({
          status: 'in_progress',
          review: 'pending',
          review_changed_at: T1,
          updated_at: T1,
          version: 2,
        }),
      );
      const first = await merge(direction);
      expect(first.stored.review).toBe('pending');
      expect(first.stored.review_changed_at).toBe(T1);
      const second = await merge(direction === 'save' ? 'import' : 'save');
      expect(second.stored.review).toBe('pending');
      expect(second.stored.review_changed_at).toBe(T1);
    });
  }

  it.each(['closed', 'pending'] as const)(
    'keeps a deliberate %s resolution when replaying the observed legacy input',
    async (outcome) => {
      const accepted = issue({ status: 'closed', closed_at: T1, updated_at: T3 });
      const pending = issue({ status: 'in_progress', review: 'pending', updated_at: T2 });
      await writeIssue(live, outcome === 'closed' ? accepted : pending);
      await writeIssue(workspace, outcome === 'closed' ? pending : accepted);
      const { stored: reblocked } = await merge('import');
      expect(reblocked.review).toBeNull();
      expect(reblocked.status).toBe('open');

      const resolutionTime = new Date(Date.parse(reblocked.updated_at) + 60_000).toISOString();
      const resolved = issue({
        ...reblocked,
        status: outcome === 'closed' ? 'closed' : 'in_progress',
        review: outcome === 'closed' ? null : 'pending',
        closed_at: outcome === 'closed' ? resolutionTime : null,
        updated_at: resolutionTime,
        version: reblocked.version + 1,
      });
      recordReviewTransition(reblocked, resolved, resolutionTime);
      await writeIssue(live, resolved);

      const { stored: replayed } = await merge('import');
      expect(replayed).toMatchObject({
        status: resolved.status,
        review: resolved.review,
        review_changed_at: resolutionTime,
      });
    },
  );

  it('marks same-creation no-base merges approximate instead of trusting the older side', () => {
    const rejected = issue({ review: null, review_changed_at: T2, updated_at: T2, version: 3 });
    const pending = issue({ review: 'pending', review_changed_at: T0, updated_at: T3, version: 4 });
    for (const [local, remote] of [
      [rejected, pending],
      [pending, rejected],
    ]) {
      const { merged, conflicts } = mergeIssues(null, local!, remote!);
      expect(merged.review).toBeNull();
      expect(merged.review_changed_at).toBe(T2);
      expect(conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(true);
    }
  });

  it('reblocks contradictory workspace dispositions with a tied retained clock', () => {
    const accepted = issue({
      status: 'closed',
      review: null,
      review_changed_at: T1,
      closed_at: T1,
      updated_at: T3,
    });
    const rejected = issue({ review: null, review_changed_at: T1, updated_at: T2 });
    for (const [local, remote] of [
      [accepted, rejected],
      [rejected, accepted],
    ]) {
      const { merged, conflicts } = mergeIssues(local!, local!, remote!, {
        baseIsApproximate: true,
      });
      expect(merged.status).toBe('open');
      expect(merged.review).toBeNull();
      expect(conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(true);
    }
  });

  it('reblocks and archives both ambiguous legacy release states', async () => {
    const accepted = issue({ status: 'closed', closed_at: T1, updated_at: T3 });
    const pending = issue({ review: 'pending', updated_at: T2 });
    const { merged, conflicts } = mergeIssues(null, accepted, pending);
    expect(merged.status).toBe('open');
    expect(merged.review).toBeNull();
    expect(merged.closed_at).toBeNull();
    expect(conflicts.filter((conflict) => conflict.field === 'review_lifecycle')).toHaveLength(2);
    await writeIssue(live, accepted);
    await writeIssue(workspace, pending);
    const saved = await merge('save');
    const entries = [];
    for (const file of (await readdir(saved.attic)).filter((name) => name.endsWith('.yml'))) {
      entries.push(AtticEntrySchema.parse(parse(await readFile(join(saved.attic, file), 'utf8'))));
    }
    const lifecycleEntries = entries.filter((entry) => entry.field === 'review_lifecycle');
    expect(lifecycleEntries.map((entry) => entry.loser_source).sort()).toEqual(['local', 'remote']);
    for (const entry of lifecycleEntries) {
      expect(JSON.parse(entry.lost_value)).toMatchObject({
        review_conflict: 'ambiguous_conservative_reblock',
      });
    }
  });
});
