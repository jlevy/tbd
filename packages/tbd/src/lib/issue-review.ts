/** Review outcome transitions shared by lifecycle writers and reconciliation. */

import { traitsFor } from './kinds.js';
import { answerApproved, blockerReleases } from './issue-selection.js';
import type { Issue } from './types.js';

export type ReviewOutcome = 'pending' | 'closed' | 'reblocked';
/** Only these two lifecycle positions can carry a decision's own release evidence. */
export function decisionUsesApproval(issue: Issue): boolean {
  return (
    traitsFor(issue.kind).answerable &&
    (issue.review === 'pending' ||
      (issue.status === 'closed' && (issue.resolution ?? 'completed') === 'completed'))
  );
}

/** A merge may choose different sides for the answer and the lifecycle. */
export function clearInvalidApproval(issue: Issue): void {
  if (issue.approval != null && (!decisionUsesApproval(issue) || !answerApproved(issue))) {
    issue.approval = null;
  }
}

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
export function recordReviewTransition(previous: Issue, issue: Issue, timestamp: string): void {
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
  clearInvalidApproval(issue);
  if (issue.approval != null && (!decisionUsesApproval(previous) || !answerApproved(previous))) {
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
  previous: Issue,
  issue: Issue,
  actor: string,
  timestamp: string,
  explicitAnswer?: string,
  displayId = previous.id,
): string | null {
  if (!decisionUsesApproval(issue)) {
    return null;
  }
  const outcome = reviewOutcome(issue);
  const confirming = decisionUsesApproval(previous) && !answerApproved(previous);
  if (outcome === reviewOutcome(previous) && (!confirming || explicitAnswer === undefined)) {
    return null;
  }
  const answer = issue.answer?.trim();
  if (!answer) {
    return outcome === 'pending'
      ? `a decision needs an answer before review: use tbd update ${displayId} --answer "…"`
      : `a decision needs an answer before it closes as completed: use tbd update ${displayId} --answer "…", or close it --as canceled`;
  }
  if (confirming && explicitAnswer?.trim() !== answer) {
    const transition = issue.status === 'closed' ? '--status closed' : '--review pending';
    return `the current answer has no matching approval. Confirm it with tbd update ${displayId} ${transition} --answer "…", or reject/reopen it first`;
  }
  if (confirming && issue.review === 'pending') {
    issue.review_changed_at = timestamp;
  }
  issue.approval = { answer, by: actor, at: timestamp };
  return null;
}
