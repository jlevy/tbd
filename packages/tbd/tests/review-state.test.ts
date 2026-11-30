/**
 * The review axis: an outcome exists and awaits sign-off.
 *
 * `review: pending` lets work that depends on a bead proceed without claiming the bead is
 * finished. It is the mechanism behind tentatively resolved decisions and behind stacked
 * work waiting for review. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 */

import { describe, it, expect } from 'vitest';

import { IssueSchema } from '../src/lib/schemas.js';
import { mergeIssues } from '../src/file/git.js';
import { serializeIssue, parseIssue } from '../src/file/parser.js';
import { blockerReleases, readyIssueIds } from '../src/lib/issue-selection.js';
import { defaultIssueQuery, describeQuery, selectIssues } from '../src/lib/issue-query.js';
import { dependentsAtRisk } from '../src/lib/issue-dependency-graph.js';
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

  it('still releases the dependent when the blocker closes', () => {
    const closed = pair({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' });
    expect(readyIssueIds(closed, NOW).has(DEPENDENT)).toBe(true);
  });

  it('defines release in one predicate the blocked views share', () => {
    expect(blockerReleases(asIssue(bead({ status: 'open' })))).toBe(false);
    expect(blockerReleases(asIssue(bead({ review: 'pending' })))).toBe(true);
    expect(
      blockerReleases(asIssue(bead({ status: 'closed', closed_at: '2026-11-30T01:00:00.000Z' }))),
    ).toBe(true);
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
