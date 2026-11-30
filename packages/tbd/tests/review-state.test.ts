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
