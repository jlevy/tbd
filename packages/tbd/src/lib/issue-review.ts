/** Review outcome transitions shared by lifecycle writers and reconciliation. */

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
}
