/** Review transition evidence survives approximate workspace and outbox merges. */

import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { mergeIssues } from '../src/file/git.js';
import { readIssue, writeIssue } from '../src/file/storage.js';
import { importFromWorkspace, saveToWorkspace } from '../src/file/workspace.js';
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
