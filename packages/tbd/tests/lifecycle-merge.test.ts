/** Closure and duplicate metadata are one transition, including never-reviewed work. */

import { describe, expect, it } from 'vitest';

import { mergeIssues } from '../src/file/git.js';
import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { IssueSchema } from '../src/lib/schemas.js';
import type { Issue } from '../src/lib/types.js';

const firstTarget = 'is-01bbbbbbbbbbbbbbbbbbbbbbbb';
const secondTarget = 'is-01cccccccccccccccccccccccc';
const early = '2026-12-02T01:00:00.000Z';
const late = '2026-12-02T02:00:00.000Z';

function bead(overrides: Partial<Issue> = {}): Issue {
  return IssueSchema.parse({
    type: 'is',
    id: 'is-01aaaaaaaaaaaaaaaaaaaaaaaa',
    title: 'Duplicate work',
    kind: 'task',
    status: 'closed',
    resolution: 'duplicate',
    duplicate_of: firstTarget,
    closed_at: '2026-12-02T00:00:00.000Z',
    priority: 2,
    version: 1,
    labels: [],
    dependencies: [],
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
    ...overrides,
  });
}

function reopened(base: Issue, updated_at: string): Issue {
  return bead({
    ...base,
    version: 2,
    status: 'open',
    resolution: null,
    duplicate_of: null,
    closed_at: null,
    updated_at,
  });
}

describe('coherent lifecycle merge', () => {
  it.each(['task', 'decision', 'review', 'handoff'])(
    'preserves the winning transition and archives the competing %s lifecycle',
    (kind) => {
      const base = bead({ kind });
      for (const reopeningWins of [false, true]) {
        const opened = reopened(base, reopeningWins ? late : early);
        const redirected = bead({
          ...base,
          version: 2,
          duplicate_of: secondTarget,
          closed_at: reopeningWins ? early : late,
          updated_at: reopeningWins ? early : late,
        });
        const winner = reopeningWins ? opened : redirected;
        const loser = reopeningWins ? redirected : opened;
        for (const [local, remote] of [
          [opened, redirected],
          [redirected, opened],
        ] as const) {
          const { merged, conflicts } = mergeIssues(base, local, remote);
          expect(IssueSchema.safeParse(merged).success).toBe(true);
          expect(parseIssue(serializeIssue(merged))).toMatchObject({
            status: winner.status,
            resolution: winner.resolution,
            duplicate_of: winner.duplicate_of,
            closed_at: winner.closed_at,
          });
          expect(conflicts).toHaveLength(1);
          expect(conflicts[0]).toMatchObject({
            field: 'lifecycle',
            lost_value: { status: loser.status, duplicate_of: loser.duplicate_of },
            winner_value: { status: winner.status, duplicate_of: winner.duplicate_of },
          });
        }
      }
    },
  );

  it('takes a one-sided reopening despite a newer metadata-only edit', () => {
    const base = bead();
    const opened = reopened(base, early);
    const edited = bead({ ...base, title: 'Edited title', updated_at: late });
    const { merged, conflicts } = mergeIssues(base, opened, edited);
    expect(merged).toMatchObject({ status: 'open', duplicate_of: null, title: 'Edited title' });
    expect(conflicts).toEqual([]);
  });

  it('does not infer an unchanged lifecycle from an approximate base', () => {
    const old = reopened(bead(), early);
    const current = bead({ duplicate_of: secondTarget, updated_at: late });
    for (const [local, remote] of [
      [old, current],
      [current, old],
    ] as const) {
      const { merged, conflicts } = mergeIssues(old, local, remote, { baseIsApproximate: true });
      expect(merged).toMatchObject({ status: 'closed', duplicate_of: secondTarget });
      expect(conflicts[0]?.field).toBe('lifecycle');
    }
  });

  it('archives a concurrent hold that cannot survive a terminal transition', () => {
    const base = reopened(bead(), early);
    const held = bead({ ...base, hold: 'paused', updated_at: late });
    const closed = bead({ ...base, status: 'closed', resolution: 'completed', closed_at: early });
    const { merged, conflicts } = mergeIssues(base, held, closed);
    expect(IssueSchema.safeParse(merged).success).toBe(true);
    expect(merged.status).toBe('closed');
    expect(merged.hold ?? null).toBeNull();
    expect(conflicts).toEqual([expect.objectContaining({ field: 'hold', lost_value: 'paused' })]);
  });

  it('reblocks incompatible terminal review dispositions tied at the same clock', () => {
    const base = bead({
      ...reopened(bead(), early),
      review: 'pending',
      review_changed_at: early,
    });
    const accepted = bead({
      ...base,
      status: 'closed',
      review: null,
      resolution: 'completed',
      closed_at: late,
      review_changed_at: late,
      updated_at: late,
    });
    for (const duplicate_of of [firstTarget, secondTarget]) {
      const duplicate = bead({ ...accepted, resolution: 'duplicate', duplicate_of });
      for (const [local, remote] of [
        [accepted, duplicate],
        [duplicate, accepted],
      ] as const) {
        const { merged, conflicts } = mergeIssues(base, local, remote);
        expect(IssueSchema.safeParse(merged).success).toBe(true);
        expect(merged).toMatchObject({ status: 'open', resolution: null, duplicate_of: null });
        expect(conflicts).toHaveLength(2);
        expect(conflicts.map((conflict) => conflict.lost_value)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ resolution: 'completed' }),
            expect.objectContaining({ resolution: 'duplicate', duplicate_of }),
          ]),
        );
      }
    }
  });

  it('reblocks competing legacy edits that inherited the same review clock', () => {
    const base = bead({ review_changed_at: early });
    const redirected = bead({ ...base, duplicate_of: secondTarget, updated_at: early });
    const canceled = bead({
      ...base,
      resolution: 'canceled',
      duplicate_of: null,
      updated_at: late,
    });
    for (const [local, remote] of [
      [redirected, canceled],
      [canceled, redirected],
    ] as const) {
      const { merged, conflicts } = mergeIssues(base, local, remote);
      expect(IssueSchema.safeParse(merged).success).toBe(true);
      expect(merged).toMatchObject({
        status: 'open',
        resolution: null,
        duplicate_of: null,
        review_changed_at: early,
      });
      expect(conflicts).toHaveLength(2);
      expect(conflicts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'review_lifecycle',
            lost_value: expect.objectContaining({
              resolution: 'duplicate',
              duplicate_of: secondTarget,
            }),
          }),
          expect.objectContaining({
            field: 'review_lifecycle',
            lost_value: expect.objectContaining({ resolution: 'canceled' }),
          }),
        ]),
      );
    }
  });
});
