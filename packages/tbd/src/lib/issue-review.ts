/** Review outcome transitions shared by lifecycle writers and reconciliation. */

import { traitsFor } from './kinds.js';
import { blockerReleases } from './issue-selection.js';
import type { Issue } from './types.js';

export type ReviewOutcome = 'pending' | 'closed' | 'reblocked';
type ReviewState = Pick<Issue, 'status' | 'review' | 'review_changed_at'>;

/** Distinguish provisional release, final release, and work that blocks dependents. */
export function reviewOutcome(issue: Pick<Issue, 'status' | 'review'>): ReviewOutcome {
  return issue.status === 'closed'
    ? 'closed'
    : issue.review === 'pending'
      ? 'pending'
      : 'reblocked';
}

/**
 * Whether a write returns a bead that released its dependents to blocking them. Every
 * such write owes an impact report. Defined by {@link blockerReleases}, so the report
 * follows any change to what releases; `issueById` must hold the `duplicate_of` chain
 * of a bead closed as a duplicate, or that bead reads as not having released.
 */
export function reblocksDependents(
  previous: Issue,
  next: Issue,
  issueById: ReadonlyMap<string, Issue>,
): boolean {
  return blockerReleases(previous, issueById) && !blockerReleases(next, issueById);
}

/**
 * Record an effective outcome transition once a bead has participated in review.
 * Ordinary metadata edits retain the clock; never-reviewed lifecycle writes stay bare.
 */
export function recordReviewTransition(
  previous: ReviewState,
  issue: Issue,
  timestamp: string,
): void {
  const tracked =
    previous.review === 'pending' ||
    issue.review === 'pending' ||
    previous.review_changed_at != null;
  if (tracked && reviewOutcome(previous) !== reviewOutcome(issue)) {
    issue.review_changed_at = timestamp;
  }
  // An approval exists only while its release does. Every lifecycle writer, tracker
  // pulls included, passes through here, so a reopened decision cannot carry an old
  // approval into a later close that nobody approved.
  if (issue.approval != null && reviewOutcome(issue) === 'reblocked') {
    issue.approval = null;
  }
}

/**
 * Authorize a CLI transition that releases a decision's dependents (review request or
 * accept, close as completed, `tbd decide`): require a nonblank answer and record the
 * approval of that exact answer. Returns a message for the caller to refuse with, and
 * then changes nothing; otherwise returns null.
 *
 * Only CLI writers call this. A tracker pull or a merge never writes an approval, so it
 * can bring a decision to a released state but cannot release its dependents.
 * A canceled or duplicate close needs no answer, and kinds without the `answerable`
 * trait are untouched.
 */
export function approveDecisionRelease(
  previous: Pick<Issue, 'status' | 'review'>,
  issue: Issue,
  actor: string,
  timestamp: string,
): string | null {
  if (!traitsFor(issue.kind).answerable) {
    return null;
  }
  const outcome = reviewOutcome(issue);
  if (outcome === 'reblocked' || outcome === reviewOutcome(previous)) {
    return null;
  }
  if (
    outcome === 'closed' &&
    (issue.resolution === 'canceled' || issue.resolution === 'duplicate')
  ) {
    return null;
  }
  const answer = issue.answer?.trim();
  if (!answer) {
    return outcome === 'pending'
      ? 'a decision needs an answer before review: set one with --answer'
      : 'a decision needs an answer before it closes as completed: set one with --answer, or close it --as canceled';
  }
  issue.approval = { answer, by: actor, at: timestamp };
  return null;
}
