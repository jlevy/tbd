/**
 * The review axis: an outcome exists and awaits sign-off.
 *
 * `review: pending` lets work that depends on a bead proceed without claiming the bead is
 * finished. It is the mechanism behind tentatively resolved decisions and behind stacked
 * work waiting for review. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 */

import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect } from 'vitest';

import { IssueSchema } from '../src/lib/schemas.js';
import { mergeIssues } from '../src/file/git.js';
import { serializeIssue, parseIssue } from '../src/file/parser.js';
import { readIssue, writeIssue } from '../src/file/storage.js';
import { blockerReleases, readyIssueIds } from '../src/lib/issue-selection.js';
import { defaultIssueQuery, describeQuery, selectIssues } from '../src/lib/issue-query.js';
import { dependentsAtRisk } from '../src/lib/issue-dependency-graph.js';
import { loadDuplicateChains } from '../src/cli/lib/review-impact.js';
import { computeIssueStats } from '../src/lib/issue-stats.js';
import type { Issue } from '../src/lib/types.js';

const ULID_A = 'is-01aaaaaaaaaaaaaaaaaaaaaaaa';

function bead(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'is',
    id: ULID_A,
    title: 'Pick the matching rule',
    kind: 'task',
    status: 'in_progress',
    priority: 2,
    version: 1,
    created_at: '2026-11-30T00:00:00.000Z',
    updated_at: '2026-11-30T00:00:00.000Z',
    labels: [],
    dependencies: [],
    ...('review' in overrides
      ? { review_changed_at: overrides.updated_at ?? '2026-11-30T00:00:00.000Z' }
      : {}),
    ...overrides,
  };
}

function asIssue(raw: Record<string, unknown>): Issue {
  return IssueSchema.parse(raw) as unknown as Issue;
}

describe('review field', () => {
  it('accepts review: pending on work that is not closed', () => {
    expect(asIssue(bead({ review: 'pending' })).review).toBe('pending');
    expect(asIssue(bead({ status: 'open', review: 'pending' })).review).toBe('pending');
  });

  it('is absent by default, so existing beads gain no new key', () => {
    const issue = asIssue(bead());
    expect(issue.review ?? null).toBeNull();
    expect(serializeIssue(issue)).not.toContain('review');
  });

  it('rejects an unknown review value', () => {
    expect(IssueSchema.safeParse(bead({ review: 'approved' })).success).toBe(false);
  });

  it('rejects review on a closed bead, since closing is the sign-off', () => {
    const result = IssueSchema.safeParse(
      bead({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z', review: 'pending' }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      'review is only valid on work that is not closed',
    );
  });

  it('may coexist with a hold', () => {
    expect(IssueSchema.safeParse(bead({ review: 'pending', hold: 'paused' })).success).toBe(true);
  });

  it('serializes in the scheduling group, after the hold fields', () => {
    const text = serializeIssue(
      asIssue(bead({ review: 'pending', hold: 'paused', hold_until: '2026-12-01T00:00:00.000Z' })),
    );
    const order = ['hold:', 'hold_until:', 'review:', 'created_at:'].map((key) =>
      text.indexOf(`\n${key}`),
    );
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(parseIssue(text).review).toBe('pending');
  });

  it('merges last-writer-wins, like the other lifecycle modifiers', () => {
    const base = asIssue(bead());
    const local = asIssue(
      bead({ review: 'pending', version: 2, updated_at: '2026-11-30T01:00:00.000Z' }),
    );
    const remote = asIssue(
      bead({ title: 'Retitled', version: 2, updated_at: '2026-11-30T00:30:00.000Z' }),
    );
    const { merged } = mergeIssues(base, local, remote);
    expect(merged.review).toBe('pending');
    expect(merged.title).toBe('Retitled');
  });
});

describe('readiness with a blocker in review', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');
  const BLOCKER = 'is-01bbbbbbbbbbbbbbbbbbbbbbbb';
  const DEPENDENT = 'is-01cccccccccccccccccccccccc';

  function pair(blocker: Record<string, unknown>): Issue[] {
    return [
      asIssue(
        bead({
          id: BLOCKER,
          status: 'open',
          dependencies: [{ type: 'blocks', target: DEPENDENT }],
          ...blocker,
        }),
      ),
      asIssue(bead({ id: DEPENDENT, title: 'Build on the answer', status: 'open' })),
    ];
  }

  it('keeps the dependent blocked while the blocker has no outcome', () => {
    expect(readyIssueIds(pair({}), NOW).has(DEPENDENT)).toBe(false);
  });

  it('releases the dependent once the blocker is pending review', () => {
    const ready = readyIssueIds(pair({ status: 'in_progress', review: 'pending' }), NOW);
    expect(ready.has(DEPENDENT)).toBe(true);
    // The blocker itself is in progress, so it is not offered as new work.
    expect(ready.has(BLOCKER)).toBe(false);
  });

  it('never offers an open bead pending review as work, since its outcome exists', () => {
    // `tbd update --review pending`, `--status open`, and a tracker pull to a started slot
    // all leave the pair open + pending without passing through `tbd review request`.
    const ready = readyIssueIds(pair({ status: 'open', review: 'pending' }), NOW);
    expect(ready.has(BLOCKER)).toBe(false);
    expect(ready.has(DEPENDENT)).toBe(true);
  });

  it('still releases the dependent when the blocker closes', () => {
    const closed = pair({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' });
    expect(readyIssueIds(closed, NOW).has(DEPENDENT)).toBe(true);
  });

  it('defines release in one predicate the blocked views share', () => {
    const none = new Map<string, Issue>();
    expect(blockerReleases(asIssue(bead({ status: 'open' })), none)).toBe(false);
    expect(blockerReleases(asIssue(bead({ review: 'pending' })), none)).toBe(true);
    expect(
      blockerReleases(
        asIssue(bead({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' })),
        none,
      ),
    ).toBe(true);
  });
});

describe('a bead closed as a duplicate releases through its canonical bead', () => {
  // The duplicate tracked the same question as its canonical bead, so the work it gates
  // needs that bead's outcome. Resolved at read time: no edge is copied, so dependents
  // added later, merges, and hand edits are covered alike (tbd-design.md Decision 8).
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');
  const DUPLICATE = 'is-01ffffffffffffffffffffffff';
  const CANONICAL = 'is-01gggggggggggggggggggggggg';
  const OTHER = 'is-01hhhhhhhhhhhhhhhhhhhhhhhh';
  const DEPENDENT = 'is-01jjjjjjjjjjjjjjjjjjjjjjjj';
  const CLOSED = { status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' };
  const duplicateOf = (target: string) => ({
    ...CLOSED,
    resolution: 'duplicate',
    duplicate_of: target,
  });

  function graph(beads: Record<string, unknown>[]): Issue[] {
    return [
      asIssue(
        bead({
          id: DUPLICATE,
          dependencies: [{ type: 'blocks', target: DEPENDENT }],
          ...duplicateOf(CANONICAL),
        }),
      ),
      asIssue(bead({ id: DEPENDENT, status: 'open' })),
      ...beads.map((overrides) => asIssue(bead(overrides))),
    ];
  }
  const dependentReady = (beads: Record<string, unknown>[]) =>
    readyIssueIds(graph(beads), NOW).has(DEPENDENT);

  it('blocks while the canonical bead has no outcome', () => {
    expect(dependentReady([{ id: CANONICAL, status: 'open' }])).toBe(false);
  });

  it('releases once the canonical bead closes or is pending review', () => {
    expect(dependentReady([{ id: CANONICAL, ...CLOSED }])).toBe(true);
    expect(dependentReady([{ id: CANONICAL, review: 'pending' }])).toBe(true);
  });

  it('follows a chain of duplicates to the bead with the outcome', () => {
    expect(
      dependentReady([
        { id: CANONICAL, ...duplicateOf(OTHER) },
        { id: OTHER, status: 'open' },
      ]),
    ).toBe(false);
    expect(
      dependentReady([
        { id: CANONICAL, ...duplicateOf(OTHER) },
        { id: OTHER, ...CLOSED },
      ]),
    ).toBe(true);
  });

  it('blocks when no outcome exists: a missing target or a cycle of duplicates', () => {
    expect(dependentReady([])).toBe(false);
    expect(dependentReady([{ id: CANONICAL, ...duplicateOf(DUPLICATE) }])).toBe(false);
  });

  it('still releases a bead closed as canceled: the work no longer needs an outcome', () => {
    const canceled = graph([]).map((issue) =>
      issue.id === DUPLICATE
        ? { ...issue, resolution: 'canceled' as const, duplicate_of: null }
        : issue,
    );
    expect(readyIssueIds(canceled, NOW).has(DEPENDENT)).toBe(true);
  });
});

describe('the review filter', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');
  const issues = [
    asIssue(bead({ id: 'is-01dddddddddddddddddddddddd', review: 'pending' })),
    asIssue(bead({ id: 'is-01eeeeeeeeeeeeeeeeeeeeeeee' })),
  ];

  it('keeps only beads pending review', () => {
    const selected = selectIssues(issues, { ...defaultIssueQuery(), review: 'pending' }, NOW);
    expect(selected.map((issue) => issue.id)).toEqual(['is-01dddddddddddddddddddddddd']);
  });

  it('is off by default', () => {
    expect(defaultIssueQuery().review).toBeNull();
    expect(selectIssues(issues, defaultIssueQuery(), NOW)).toHaveLength(2);
  });

  it('prints as tbd list --review pending, which tbd ready cannot express', () => {
    expect(describeQuery({ ...defaultIssueQuery(), review: 'pending' })).toEqual({
      command: 'tbd list --review pending',
      exact: true,
    });
    expect(describeQuery({ ...defaultIssueQuery(), ready: true, review: 'pending' }).exact).toBe(
      false,
    );
  });
});

describe('reading a duplicate chain', () => {
  it('stops when a file name and its embedded id disagree, instead of looping', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tbd-chain-'));
    try {
      await mkdir(join(dir, 'issues'), { recursive: true });
      const X = 'is-01kkkkkkkkkkkkkkkkkkkkkkkk';
      const Y = 'is-01mmmmmmmmmmmmmmmmmmmmmmmm';
      const Z = 'is-01nnnnnnnnnnnnnnnnnnnnnnnn';
      const closedAsDuplicateOf = (target: string) => ({
        status: 'closed',
        closed_at: '2026-12-02T00:00:00.000Z',
        resolution: 'duplicate',
        duplicate_of: target,
      });
      // X's file holds bead Y, which points back at X: reading X yields Y again.
      await writeIssue(dir, asIssue(bead({ id: Y, ...closedAsDuplicateOf(X) })));
      await copyFile(join(dir, 'issues', `${Y}.md`), join(dir, 'issues', `${X}.md`));
      const start = asIssue(bead({ id: Z, ...closedAsDuplicateOf(X) }));
      const result = await loadDuplicateChains(dir, [start], new Map([[Z, start]]));
      expect(result.unresolved.size).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 10_000);
});

describe('work at risk when a review is rejected', () => {
  const A = 'is-01aaaaaaaaaaaaaaaaaaaaaaab';
  const B = 'is-01bbbbbbbbbbbbbbbbbbbbbbbc';
  const C = 'is-01cccccccccccccccccccccccd';
  const D = 'is-01ddddddddddddddddddddddde';
  const E = 'is-01eeeeeeeeeeeeeeeeeeeeeeef';
  const closed = { status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' };
  // A blocks B and C; B blocks D. E is unrelated.
  const issues = [
    asIssue(
      bead({
        id: A,
        dependencies: [
          { type: 'blocks', target: B },
          { type: 'blocks', target: C },
        ],
      }),
    ),
    asIssue(bead({ id: B, status: 'in_progress', dependencies: [{ type: 'blocks', target: D }] })),
    asIssue(bead({ id: C, status: 'open' })),
    asIssue(bead({ id: D, ...closed })),
    asIssue(bead({ id: E, status: 'in_progress' })),
  ];

  it('lists started or finished work reachable through blocks edges, transitively', () => {
    expect(dependentsAtRisk(issues, [A]).map((issue) => issue.id)).toEqual([B, D]);
  });

  it('never lists the rejected bead itself or unrelated work', () => {
    const ids = dependentsAtRisk(issues, [A]).map((issue) => issue.id);
    expect(ids).not.toContain(A);
    expect(ids).not.toContain(E);
  });

  it('does not reach past unstarted work, which never built on the outcome', () => {
    const F = 'is-01ffffffffffffffffffffffff';
    // A blocks C (open, unstarted), which blocks F (in progress): F waited on C, not A.
    const throughUnstarted = [
      asIssue(bead({ id: A, dependencies: [{ type: 'blocks', target: C }] })),
      asIssue(bead({ id: C, status: 'open', dependencies: [{ type: 'blocks', target: F }] })),
      asIssue(bead({ id: F, status: 'in_progress' })),
    ];
    expect(dependentsAtRisk(throughUnstarted, [A])).toEqual([]);
  });

  it('reaches past an open bead pending review, which released its dependents', () => {
    const F = 'is-01ffffffffffffffffffffffff';
    // A blocks C (open, pending review), which blocks F (in progress): C has an outcome
    // built on A's, and F proceeded on it.
    const throughPending = [
      asIssue(bead({ id: A, dependencies: [{ type: 'blocks', target: C }] })),
      asIssue(
        bead({
          id: C,
          status: 'open',
          review: 'pending',
          dependencies: [{ type: 'blocks', target: F }],
        }),
      ),
      asIssue(bead({ id: F, status: 'in_progress' })),
    ];
    expect(dependentsAtRisk(throughPending, [A]).map((issue) => issue.id)).toEqual([C, F]);
  });

  it("reaches the dependents of the start's duplicates, which release through it", () => {
    const F = 'is-01ffffffffffffffffffffffff';
    // D is closed as a duplicate of A and blocks F (in progress): when A stops
    // releasing, D does too, so F is at risk; D itself did no work.
    const throughDuplicate = [
      asIssue(bead({ id: A })),
      asIssue(
        bead({
          id: D,
          ...closed,
          resolution: 'duplicate',
          duplicate_of: A,
          dependencies: [{ type: 'blocks', target: F }],
        }),
      ),
      asIssue(bead({ id: F, status: 'in_progress' })),
    ];
    expect(dependentsAtRisk(throughDuplicate, [A]).map((issue) => issue.id)).toEqual([F]);
  });

  it('terminates on a dependency cycle', () => {
    const cyclic = [
      asIssue(bead({ id: A, dependencies: [{ type: 'blocks', target: B }] })),
      asIssue(
        bead({ id: B, status: 'in_progress', dependencies: [{ type: 'blocks', target: A }] }),
      ),
    ];
    expect(dependentsAtRisk(cyclic, [A]).map((issue) => issue.id)).toEqual([B]);
  });
});

describe('pending review in stats', () => {
  it('counts beads pending review', () => {
    const stats = computeIssueStats([
      asIssue(bead({ id: 'is-01aaaaaaaaaaaaaaaaaaaaaaac', review: 'pending' })),
      asIssue(bead({ id: 'is-01aaaaaaaaaaaaaaaaaaaaaaad' })),
    ]);
    expect(stats.pendingReview).toBe(1);
  });
});

describe('review lifecycle reconciliation', () => {
  it('reads legacy closed/pending records while keeping writes strict', () => {
    const raw = asIssue(bead({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' }));
    const text = serializeIssue(raw).replace('status: closed', 'status: closed\nreview: pending');
    expect(parseIssue(text).review ?? null).toBeNull();
    expect(IssueSchema.safeParse({ ...raw, review: 'pending' }).success).toBe(false);
    expect(() => parseIssue(text.replace('review: pending', 'review: approved'))).toThrow();
    expect(() =>
      parseIssue(text.replace('review: pending', 'review: pending\nhold: paused')),
    ).toThrow();
  });

  it.each(['open', 'in_progress'] as const)(
    'keeps competing dispositions coherent from %s/pending in both input orders',
    (status) => {
      const base = asIssue(bead({ status, review: 'pending' }));
      const accepted = asIssue(
        bead({
          status: 'closed',
          review: null,
          version: 2,
          closed_at: '2026-11-30T01:00:00.000Z',
          close_reason: 'Approved',
          updated_at: '2026-11-30T01:00:00.000Z',
        }),
      );
      for (const rejectedTime of [
        '2026-11-30T00:30:00.000Z',
        '2026-11-30T02:00:00.000Z',
        '2026-11-30T01:00:00.000Z',
      ]) {
        const rejected = asIssue(
          bead({
            status: 'open',
            review: null,
            version: 2,
            notes: 'Review rejected: Corrections required',
            updated_at: rejectedTime,
          }),
        );
        for (const [local, remote] of [
          [accepted, rejected],
          [rejected, accepted],
        ]) {
          const { merged, conflicts } = mergeIssues(base, local!, remote!);
          const rejectionWins = rejectedTime >= accepted.updated_at;
          expect(merged.status).toBe(rejectionWins ? 'open' : 'closed');
          expect(merged.closed_at ?? null).toBe(rejectionWins ? null : accepted.closed_at);
          expect(merged.close_reason ?? null).toBe(rejectionWins ? null : 'Approved');
          expect(conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(true);
          expect(IssueSchema.safeParse(merged).success).toBe(true);
          expect(parseIssue(serializeIssue(merged)).status).toBe(merged.status);
        }
      }
    },
  );

  it.each([
    ['open', 'open'],
    ['open', 'in_progress'],
    ['in_progress', 'in_progress'],
  ] as const)(
    'persists a concurrent close against a newer %s → %s/pending request in both input orders',
    async (baseStatus, requestStatus) => {
      const base = asIssue(bead({ status: baseStatus }));
      const closed = asIssue(
        bead({
          status: 'closed',
          version: 2,
          updated_at: '2026-11-30T01:00:00.000Z',
          closed_at: '2026-11-30T01:00:00.000Z',
        }),
      );
      const requested = asIssue(
        bead({
          status: requestStatus,
          review: 'pending',
          version: 2,
          updated_at: '2026-11-30T02:00:00.000Z',
        }),
      );
      const dir = await mkdtemp(join(tmpdir(), 'tbd-review-merge-store-'));
      try {
        await mkdir(join(dir, 'issues'));
        for (const [local, remote] of [
          [closed, requested],
          [requested, closed],
        ]) {
          const { merged, conflicts } = mergeIssues(base, local!, remote!);
          expect(merged.status).toBe('closed');
          expect(merged.review ?? null).toBeNull();
          expect(conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(true);
          await writeIssue(dir, merged);
          const persisted = await readIssue(dir, merged.id);
          expect(persisted.status).toBe('closed');
          expect(persisted.review ?? null).toBeNull();
          expect(persisted.closed_at).toBe(closed.closed_at);
        }
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it('keeps an explicit reopen and request against an unrelated edit to a closed base', () => {
    const base = asIssue(
      bead({
        status: 'closed',
        closed_at: '2026-11-30T00:00:00.000Z',
        close_reason: 'Previous approval',
      }),
    );
    const labeled = asIssue({
      ...base,
      labels: ['triaged'],
      version: 2,
      updated_at: '2026-11-30T02:00:00.000Z',
    });
    const requested = asIssue(
      bead({
        status: 'in_progress',
        review: 'pending',
        version: 3,
        updated_at: '2026-11-30T01:00:00.000Z',
      }),
    );
    for (const [local, remote] of [
      [labeled, requested],
      [requested, labeled],
    ]) {
      const { merged } = mergeIssues(base, local!, remote!);
      expect(merged.status).toBe('in_progress');
      expect(merged.review).toBe('pending');
      expect(merged.closed_at ?? null).toBeNull();
      expect(merged.close_reason ?? null).toBeNull();
      expect(merged.labels).toContain('triaged');
      expect(IssueSchema.safeParse(merged).success).toBe(true);
    }
  });

  it('keeps acceptance final against a concurrent hold and preserves discarded hold evidence', () => {
    const base = asIssue(bead({ review: 'pending' }));
    const accepted = asIssue(
      bead({
        status: 'closed',
        review: null,
        version: 2,
        updated_at: '2026-11-30T01:00:00.000Z',
        closed_at: '2026-11-30T01:00:00.000Z',
      }),
    );
    const held = asIssue(
      bead({
        status: 'open',
        review: 'pending',
        review_changed_at: '2026-11-30T00:00:00.000Z',
        hold: 'paused',
        version: 2,
        hold_until: '2026-12-01T00:00:00.000Z',
        updated_at: '2026-11-30T02:00:00.000Z',
      }),
    );
    for (const [local, remote] of [
      [accepted, held],
      [held, accepted],
    ]) {
      const { merged, conflicts } = mergeIssues(base, local!, remote!);
      expect(merged.status).toBe('closed');
      expect(merged.hold ?? null).toBeNull();
      expect(merged.hold_until ?? null).toBeNull();
      expect(IssueSchema.safeParse(merged).success).toBe(true);
      for (const field of ['hold', 'hold_until'] as const) {
        const holdConflicts = conflicts.filter((conflict) => conflict.field === field);
        expect(holdConflicts).toHaveLength(1);
        expect(holdConflicts[0]).toMatchObject({
          lost_value: held[field],
          winner_value: null,
          winner_source: local === accepted ? 'local' : 'remote',
        });
      }
    }
  });
  it('orders dispositions by transition clock after unrelated edits on either replica', () => {
    const base = asIssue(bead({ review: 'pending' }));
    const accepted = asIssue(
      bead({
        status: 'closed',
        review: null,
        review_changed_at: '2026-11-30T01:00:00.000Z',
        closed_at: '2026-11-30T01:00:00.000Z',
        close_reason: 'Approved',
        updated_at: '2026-11-30T03:00:00.000Z',
        labels: ['later edit'],
        version: 3,
      }),
    );
    const rejected = asIssue(
      bead({
        status: 'open',
        review: null,
        review_changed_at: '2026-11-30T02:00:00.000Z',
        updated_at: '2026-11-30T02:00:00.000Z',
        notes: 'Corrections required',
        version: 2,
      }),
    );
    for (const [local, remote] of [
      [accepted, rejected],
      [rejected, accepted],
    ]) {
      const { merged, conflicts } = mergeIssues(base, local!, remote!);
      expect(merged.status).toBe('open');
      expect(merged.review).toBeNull();
      expect(merged.review_changed_at).toBe(rejected.review_changed_at);
      expect(merged.closed_at ?? null).toBeNull();
      expect(merged.close_reason ?? null).toBeNull();
      expect(merged.notes).toBe('Corrections required');
      expect(merged.labels).toContain('later edit');
      expect(conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(true);
    }
    const earlierRejection = {
      ...rejected,
      review_changed_at: '2026-11-30T00:30:00.000Z',
      updated_at: '2026-11-30T04:00:00.000Z',
    };
    expect(mergeIssues(base, accepted, earlierRejection).merged.status).toBe('closed');
  });

  it('treats alternate timestamp spellings for one instant as a conservative tie', () => {
    const base = asIssue(bead({ review: 'pending' }));
    const accepted = asIssue(
      bead({
        status: 'closed',
        review: null,
        review_changed_at: '2026-11-30T01:00:00.000Z',
        closed_at: '2026-11-30T01:00:00.000Z',
      }),
    );
    const rejected = asIssue(
      bead({
        status: 'open',
        review: null,
        review_changed_at: '2026-11-30T01:00Z',
        updated_at: '2026-11-30T00:30:00.000Z',
      }),
    );
    for (const [local, remote] of [
      [accepted, rejected],
      [rejected, accepted],
    ]) {
      expect(mergeIssues(base, local!, remote!).merged.status).toBe('open');
    }
  });

  it('conservatively reblocks competing legacy dispositions without transition evidence', () => {
    const base = asIssue(bead({ review: 'pending', review_changed_at: undefined }));
    const accepted = asIssue(
      bead({
        status: 'closed',
        review: null,
        review_changed_at: undefined,
        updated_at: '2026-11-30T03:00:00.000Z',
        closed_at: '2026-11-30T01:00:00.000Z',
      }),
    );
    const rejected = asIssue(
      bead({
        status: 'open',
        review: null,
        review_changed_at: undefined,
        updated_at: '2026-11-30T02:00:00.000Z',
      }),
    );
    expect(mergeIssues(base, accepted, rejected).merged.status).toBe('open');
    expect(mergeIssues(base, rejected, accepted).merged.status).toBe('open');
  });

  it('keeps ordinary lifecycle and note merges when only a shared historical clock remains', () => {
    const base = asIssue(
      bead({
        status: 'open',
        review: null,
        review_changed_at: '2026-11-30T00:00:00.000Z',
        notes: 'Original',
      }),
    );
    const local = asIssue({
      ...base,
      status: 'in_progress',
      updated_at: '2026-11-30T03:00:00.000Z',
    });
    const remote = asIssue({
      ...base,
      status: 'blocked',
      notes: 'Later note',
      updated_at: '2026-11-30T02:00:00.000Z',
    });
    const result = mergeIssues(base, local, remote);
    expect(result.merged.status).toBe('in_progress');
    expect(result.merged.notes).toBe('Later note');
    expect(result.conflicts.some((conflict) => conflict.field === 'review_lifecycle')).toBe(false);
  });
});
