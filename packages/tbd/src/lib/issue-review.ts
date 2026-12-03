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

/**
 * Where a decision stands, derived from its answer, approval, review, status, and
 * resolution. The one place surfaces (show, list, stats, doctor) read it from.
 *
 * - `unanswered`: no answer, not closed. Blocks its dependents.
 * - `proposed`: an answer nobody approved, not in review or closed. Blocks them.
 * - `tentative`: pending review on an approved answer. Releases them.
 * - `decided`: closed as completed on an approved answer. Releases them.
 * - `moot`: closed as canceled. Releases them.
 * - `duplicate`: closed as a duplicate; releases when its canonical bead does.
 * - `unapproved`: pending or closed as completed without an approval of the current
 *   answer, as a tracker pull, a merge, a retype, or a hand edit can leave it. Blocks
 *   them; `tbd doctor` reports it.
 */
export type DecisionState =
  | 'unanswered'
  | 'proposed'
  | 'tentative'
  | 'decided'
  | 'moot'
  | 'duplicate'
  | 'unapproved';

/** A decision's state, or null for a kind without the `answerable` trait. */
export function decisionState(
  issue: Pick<Issue, 'kind' | 'status' | 'review' | 'resolution' | 'answer' | 'approval'>,
): DecisionState | null {
  if (!traitsFor(issue.kind).answerable) {
    return null;
  }
  if (issue.status === 'closed' && issue.resolution === 'canceled') {
    return 'moot';
  }
  if (issue.status === 'closed' && issue.resolution === 'duplicate') {
    return 'duplicate';
  }
  if (issue.status === 'closed' || issue.review === 'pending') {
    if (!answerApproved(issue)) {
      return 'unapproved';
    }
    return issue.status === 'closed' ? 'decided' : 'tentative';
  }
  return issue.answer?.trim() ? 'proposed' : 'unanswered';
}

/** What each state means for the work that depends on the decision, for display. */
export const DECISION_STATE_MEANING: Record<DecisionState, string> = {
  unanswered: 'no answer yet; its dependents wait',
  proposed: 'answer not approved; its dependents wait',
  tentative: 'answer approved for review; its dependents may proceed',
  decided: 'answer approved and final',
  moot: 'closed as canceled; its dependents no longer wait',
  duplicate: 'its dependents wait on the decision it duplicates',
  unapproved: 'released state without an approval of this answer; its dependents wait',
};

/**
 * Refuse a write that changes the answer of a decision whose dependents proceed on its
 * approved answer and keeps it released: the change would move them onto an answer
 * nobody approved for them, or silently revoke their release. Rejecting or reopening
 * first blocks them visibly and reports the impact. Returns the message, or null.
 */
export function answerChangeRefusal(previous: Issue, next: Issue): string | null {
  const changes = (next.answer ?? '').trim() !== (previous.answer ?? '').trim();
  const staysReleased = decisionUsesApproval(previous) && decisionUsesApproval(next);
  if (changes && staysReleased && answerApproved(previous)) {
    return (
      'its dependents are proceeding on the approved answer. To change it, reject or reopen ' +
      'it first (tbd review reject / tbd reopen), which blocks them again and lists the ' +
      'work at risk'
    );
  }
  return null;
}
