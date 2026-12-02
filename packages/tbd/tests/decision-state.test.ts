/**
 * The decision kind: an answer releases dependents only with a matching approval.
 *
 * Release is decided in `blockerReleases` at read time, so no write path (a merge, a
 * tracker pull, a hand edit, a retype) can release work on an answer nobody approved;
 * the record stays parseable and simply blocks. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 */

import { describe, it, expect } from 'vitest';

import { IssueSchema } from '../src/lib/schemas.js';
import { mergeIssues } from '../src/file/git.js';
import { traitsFor } from '../src/lib/kinds.js';
import { blockerReleases, readyIssueIds } from '../src/lib/issue-selection.js';
import {
  answerChangeRefusal,
  approveDecisionRelease,
  decisionState,
  recordReviewTransition,
} from '../src/lib/issue-review.js';
import type { Issue } from '../src/lib/types.js';

const NOW = Date.parse('2026-12-02T12:00:00.000Z');
const DECISION = 'is-01aaaaaaaaaaaaaaaaaaaaaaaa';
const DEPENDENT = 'is-01bbbbbbbbbbbbbbbbbbbbbbbb';
const T0 = '2026-12-02T00:00:00.000Z';
const T1 = '2026-12-02T01:00:00.000Z';
const T2 = '2026-12-02T02:00:00.000Z';

function decision(overrides: Record<string, unknown> = {}): Issue {
  return IssueSchema.parse({
    type: 'is',
    id: DECISION,
    title: 'Glob-only matching, or keep auto-detection?',
    kind: 'decision',
    status: 'open',
    priority: 2,
    version: 1,
    created_at: T0,
    updated_at: T0,
    labels: [],
    dependencies: [{ type: 'blocks', target: DEPENDENT }],
    ...overrides,
  }) as unknown as Issue;
}

const dependent = IssueSchema.parse({
  type: 'is',
  id: DEPENDENT,
  title: 'Build on the answer',
  kind: 'task',
  status: 'open',
  priority: 2,
  version: 1,
  created_at: T0,
  updated_at: T0,
  labels: [],
  dependencies: [],
}) as unknown as Issue;

const releases = (issue: Issue) => blockerReleases(issue, new Map([[issue.id, issue]]));
const approved = (answer: string) => ({ answer, approval: { answer, by: 'josh', at: T1 } });

describe('decision traits', () => {
  it('keeps decisions out of tbd ready and requires an answer to release', () => {
    expect(traitsFor('decision')).toEqual({ ready: false, answerable: true });
    expect(traitsFor('task')).toEqual({ ready: true, answerable: false });
    expect(traitsFor('question')).toEqual({ ready: true, answerable: false });
  });

  it('never offers an open, unblocked decision as ready work', () => {
    expect(readyIssueIds([decision({ dependencies: [] })], NOW).size).toBe(0);
  });
});

describe('a decision releases its dependents only on an approved answer', () => {
  it('blocks while unanswered or merely proposed', () => {
    expect(releases(decision())).toBe(false);
    expect(releases(decision({ answer: 'B' }))).toBe(false);
  });

  it('releases a tentative or final answer whose approval matches it', () => {
    expect(releases(decision({ status: 'in_progress', review: 'pending', ...approved('B') }))).toBe(
      true,
    );
    expect(releases(decision({ status: 'closed', closed_at: T2, ...approved('B') }))).toBe(true);
    expect(
      readyIssueIds(
        [decision({ status: 'in_progress', review: 'pending', ...approved('B') }), dependent],
        NOW,
      ).has(DEPENDENT),
    ).toBe(true);
  });

  it('blocks a released state whose approval is missing or for another answer', () => {
    expect(releases(decision({ status: 'in_progress', review: 'pending', answer: 'B' }))).toBe(
      false,
    );
    expect(
      releases(
        decision({
          status: 'closed',
          closed_at: T2,
          answer: 'C',
          approval: { answer: 'B', by: 'josh', at: T1 },
        }),
      ),
    ).toBe(false);
    expect(releases(decision({ status: 'closed', closed_at: T2, ...approved('  ') }))).toBe(false);
  });

  it.each([
    ['decision', 'decision'],
    ['task', 'decision'],
    ['decision', 'task'],
  ])('follows a %s duplicate through its %s canonical bead', (kind, canonicalKind) => {
    const duplicate = decision({
      kind,
      status: 'closed',
      resolution: 'duplicate',
      duplicate_of: DEPENDENT,
    });
    const canonical = { ...dependent, kind: canonicalKind };
    expect(blockerReleases(duplicate, new Map([[canonical.id, canonical]]))).toBe(false);
    const closed = { ...canonical, status: 'closed' as const };
    expect(blockerReleases(duplicate, new Map([[closed.id, closed]]))).toBe(
      canonicalKind === 'task',
    );
    const approvedCanonical = { ...closed, ...approved('Final') };
    expect(blockerReleases(duplicate, new Map([[closed.id, approvedCanonical]]))).toBe(true);
  });

  it('releases a canceled decision with no answer: the work no longer needs one', () => {
    expect(releases(decision({ status: 'closed', closed_at: T2, resolution: 'canceled' }))).toBe(
      true,
    );
  });
});

describe('approval follows the transitions that release dependents', () => {
  it('records who released which answer, and refuses a release with no answer', () => {
    const before = decision({ answer: '  B: glob-only  ' });
    const after = { ...before, status: 'in_progress' as const, review: 'pending' as const };
    expect(approveDecisionRelease(before, after, 'josh', T1)).toBeNull();
    expect(after.approval).toEqual({ answer: 'B: glob-only', by: 'josh', at: T1 });

    const unanswered = decision();
    const closing = { ...unanswered, status: 'closed' as const, closed_at: T2 };
    expect(approveDecisionRelease(unanswered, closing, 'josh', T2)).toMatch(/answer/u);
    expect(closing.approval ?? null).toBeNull();
  });

  it('asks nothing of a canceled close or of kinds without the answerable trait', () => {
    const canceled = { ...decision(), status: 'closed' as const, resolution: 'canceled' as const };
    expect(approveDecisionRelease(decision(), canceled, 'josh', T2)).toBeNull();
    const task = { ...decision(), kind: 'task' };
    expect(
      approveDecisionRelease(task, { ...task, status: 'closed' as const }, 'x', T2),
    ).toBeNull();
  });

  it('clears approval on reopening and on closing as moot or duplicate', () => {
    const pending = decision({ status: 'in_progress', review: 'pending', ...approved('B') });
    const reopened: Issue = { ...pending, status: 'open', review: null };
    recordReviewTransition(pending, reopened, T2);
    expect(reopened.approval ?? null).toBeNull();
    for (const resolution of ['canceled', 'duplicate'] as const) {
      const closed: Issue = { ...pending, status: 'closed', review: null, resolution };
      recordReviewTransition(pending, closed, T2);
      expect(closed.approval).toBeNull();
    }
  });
});

describe('merges cannot pair an approval with an answer nobody approved', () => {
  it('clears approval when an outbox import cannot order review and completion', () => {
    const base = decision({ answer: 'A' });
    const pending = decision({
      ...approved('A'),
      review: 'pending',
      updated_at: T1,
      review_changed_at: T1,
    });
    const closed = decision({ ...approved('A'), status: 'closed', closed_at: T2, updated_at: T2 });
    const { merged } = mergeIssues(base, pending, closed, { baseIsApproximate: true });
    expect(merged.status).toBe('open');
    expect(merged.approval ?? null).toBeNull();
    expect(releases({ ...merged, status: 'closed' })).toBe(false);
  });

  it('keeps a direct close and concurrent start from producing an active bead with closure metadata', () => {
    const base = decision({ answer: 'A' });
    const closed = decision({ ...approved('A'), status: 'closed', closed_at: T1, updated_at: T1 });
    const started = decision({ answer: 'A', status: 'in_progress', updated_at: T2 });
    for (const [ours, theirs] of [
      [closed, started],
      [started, closed],
    ] as const) {
      const { merged } = mergeIssues(base, ours, theirs);
      expect(merged.status).toBe('in_progress');
      expect(merged.closed_at ?? null).toBeNull();
      expect(merged.approval ?? null).toBeNull();
    }
  });

  it('keeps competing direct closes and reopens from leaving an approval on open work', () => {
    const base = decision({ ...approved('A'), status: 'closed', closed_at: T0 });
    const open = decision({ answer: 'A', approval: null, version: 2, updated_at: T1 });
    const changed = decision({
      ...approved('B'),
      status: 'closed',
      closed_at: T2,
      updated_at: T2,
      version: 4,
    });
    for (const [ours, theirs] of [
      [open, changed],
      [changed, open],
    ] as const) {
      const { merged } = mergeIssues(base, ours, theirs);
      expect(merged.status).toBe('open');
      expect(merged.approval ?? null).toBeNull();
      expect(releases({ ...merged, status: 'closed' })).toBe(false);
    }
  });

  it('blocks when one replica requests review while another edits the answer', () => {
    const base = decision({ answer: 'B', updated_at: T0 });
    const requested = decision({
      status: 'in_progress',
      review: 'pending',
      review_changed_at: T1,
      ...approved('B'),
      updated_at: T1,
      version: 2,
    });
    const edited = decision({ answer: 'C', updated_at: T2, version: 2 });
    const { merged } = mergeIssues(base, requested, edited);
    expect(merged.review).toBe('pending');
    expect(merged.answer).toBe('C');
    expect(releases(merged)).toBe(false);
  });
});

describe('decisionState', () => {
  const approved = { answer: 'B', approval: { answer: 'B', by: 'josh', at: T1 } };
  const rows: [string, Record<string, unknown>, string | null][] = [
    ['no answer, open', {}, 'unanswered'],
    ['an unapproved answer, open', { answer: 'B' }, 'proposed'],
    [
      'an approved answer, in review',
      { ...approved, status: 'in_progress', review: 'pending' },
      'tentative',
    ],
    ['an approved answer, closed', { ...approved, status: 'closed', closed_at: T2 }, 'decided'],
    [
      'closed as canceled, unanswered',
      { status: 'closed', closed_at: T2, resolution: 'canceled' },
      'moot',
    ],
    [
      'closed as a duplicate',
      { status: 'closed', closed_at: T2, resolution: 'duplicate', duplicate_of: DEPENDENT },
      'duplicate',
    ],
    [
      'in review without an approval',
      { answer: 'B', status: 'in_progress', review: 'pending' },
      'unapproved',
    ],
    [
      'closed on an answer edited after approval',
      { ...approved, answer: 'C', status: 'closed', closed_at: T2 },
      'unapproved',
    ],
    ['closed without an answer', { status: 'closed', closed_at: T2 }, 'unapproved'],
  ];
  for (const [label, fields, state] of rows) {
    it(`reads ${label} as ${state}`, () => {
      expect(decisionState(decision(fields))).toBe(state);
    });
  }

  it('agrees with blockerReleases on every row', () => {
    const releases = new Set(['tentative', 'decided', 'moot']);
    for (const [, fields, state] of rows) {
      if (state === 'duplicate') {
        continue; // releases through its canonical bead, which this table has not got
      }
      const issue = decision(fields);
      expect(blockerReleases(issue, new Map([[issue.id, issue]]))).toBe(releases.has(state!));
    }
  });

  it('is null for a kind without the answerable trait, whatever its fields', () => {
    expect(decisionState(decision({ kind: 'task', answer: 'B' }))).toBeNull();
    expect(decisionState(decision({ kind: 'question' }))).toBeNull();
  });
});

describe('answerChangeRefusal', () => {
  const tentative = decision({
    answer: 'B',
    approval: { answer: 'B', by: 'josh', at: T1 },
    status: 'in_progress',
    review: 'pending',
  });

  it('refuses a new answer while dependents proceed on the approved one', () => {
    expect(answerChangeRefusal(tentative, { ...tentative, answer: 'C' })).toContain(
      'reject or reopen it first',
    );
    expect(
      answerChangeRefusal(tentative, { ...tentative, answer: 'C', status: 'closed', review: null }),
    ).toContain('reject or reopen it first');
  });

  it('allows the same answer, an unapproved one, and a write that blocks them again', () => {
    expect(answerChangeRefusal(tentative, { ...tentative, answer: ' B ' })).toBeNull();
    const proposed = decision({ answer: 'B' });
    expect(answerChangeRefusal(proposed, { ...proposed, answer: 'C' })).toBeNull();
    expect(
      answerChangeRefusal(tentative, { ...tentative, answer: 'C', status: 'open', review: null }),
    ).toBeNull();
  });
});
