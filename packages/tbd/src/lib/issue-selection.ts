/**
 * Shared issue predicates used by list-like commands and snapshot change detection.
 */

import { traitsFor } from './kinds.js';
import type { Issue, IssueKindType, IssueStatusType } from './types.js';
import { matchesSpecPath } from './spec-matching.js';

/** Filters whose semantics are shared with `tbd list`. */
export interface SharedIssueFilters {
  labels: readonly string[];
  spec: string | null;
  status: IssueStatusType | null;
  /** Issue kind, e.g. `epic`. Null means any kind. */
  kind?: IssueKindType | null;
}

/** Match the label, spec, status, and kind predicates shared by list and watch. */
export function issueMatchesSharedFilters(issue: Issue, filters: SharedIssueFilters): boolean {
  if (filters.status !== null && issue.status !== filters.status) {
    return false;
  }
  if (filters.kind != null && issue.kind !== filters.kind) {
    return false;
  }
  if (filters.labels.some((label) => !issue.labels.includes(label))) {
    return false;
  }
  if (
    filters.spec !== null &&
    (issue.spec_path == null || !matchesSpecPath(issue.spec_path, filters.spec))
  ) {
    return false;
  }
  return true;
}

/**
 * Whether a bead is still waiting out a `deferred_until` at `now`.
 *
 * A deferral exactly at `now` has arrived, so the work is available. An unparseable
 * timestamp fails open — the schema validates the field, and hiding work because a
 * date could not be read is the worse failure of the two.
 */
function deferralPending(issue: Issue, now: number): boolean {
  if (issue.deferred_until == null) {
    return false;
  }
  const until = Date.parse(issue.deferred_until);
  return Number.isFinite(until) && until > now;
}

/**
 * Whether a blocker has stopped holding back the work it blocks.
 *
 * A closed blocker releases. So does one with `review: pending`: it has an
 * outcome that awaits sign-off, and proceeding on a reviewable outcome (a tentative
 * decision, a change in review) is what the review axis exists for. A rejection reopens
 * the blocker, which blocks again.
 *
 * A blocker closed as a duplicate tracked the same question as its `duplicate_of`
 * target, so it releases exactly when that target does, following a chain of duplicates.
 * A missing target or a cycle of duplicates means no outcome exists, so it blocks.
 * This is decided here, at read time, rather than by copying edges when the duplicate
 * closes, so dependents added later, merges, and hand edits are all covered
 * (tbd-design.md §7.1, Decision 8). `issueById` is the snapshot the blocker came from.
 *
 * The one definition `tbd ready`, `tbd blocked`, and the prime summary share, so the
 * views cannot disagree about whether something is blocked.
 */
export function blockerReleases(blocker: Issue, issueById: ReadonlyMap<string, Issue>): boolean {
  const followed = new Set<string>();
  let current: Issue | undefined = blocker;
  while (current?.status === 'closed' && current.resolution === 'duplicate') {
    if (current.duplicate_of == null || followed.has(current.id)) {
      return false;
    }
    followed.add(current.id);
    current = issueById.get(current.duplicate_of);
  }
  if (current === undefined || (current.status !== 'closed' && current.review !== 'pending')) {
    return false;
  }
  // A canceled bead needs no outcome; anything else of an answerable kind releases only
  // on the answer someone approved.
  if (current.status === 'closed' && current.resolution === 'canceled') {
    return true;
  }
  return !traitsFor(current.kind).answerable || answerApproved(current);
}

/** Whether a bead's current, nonblank answer is the one its approval records. */
export function answerApproved(issue: Pick<Issue, 'answer' | 'approval'>): boolean {
  const answer = issue.answer?.trim();
  return Boolean(answer) && issue.approval?.answer.trim() === answer;
}

/**
 * Compute ready issue IDs from one complete issue snapshot.
 *
 * A `blocks` relation is stored on the blocker and points to its blocked target.
 *
 * Ready means: open, unheld, not pending review, unblocked, and nobody acting on it.
 * Unblocked means every blocker passes {@link blockerReleases}.
 *
 * "Nobody acting" reads `delegate`, not `assignee`. The two stopped being the same
 * question when the actor axis landed: `assignee` is who is *accountable*, which in an
 * agent-driven repository is often the same person on every bead, and treating that as
 * "taken" would empty the ready list the moment ownership was recorded. `delegate` is
 * who is *doing it*, which is the fact readiness actually depends on.
 *
 * A held bead is never ready regardless of its dependencies: `blocked` means it is
 * waiting on something and `paused` means it was deliberately set down, and offering
 * either to an agent looking for work is how a hold gets quietly ignored.
 *
 * A `deferred_until` still in the future is the same kind of hold, written as a date
 * instead of a flag. It used to be recorded and then ignored here, so a bead deferred
 * to next year was offered as available work today and the field read as scheduling
 * while scheduling nothing.
 *
 * `now` is a required parameter rather than a `Date.now()` read inside the filter
 * because callers routinely evaluate readiness more than once for what must be a single
 * instant: `issue-changes.ts` diffs two snapshots, and the web board marks rows and
 * filters them in the same response. If each call took its own clock, a bead whose
 * deferral elapsed in between would surface as a ready transition that no edit caused.
 * It is required rather than defaulted because every such bug so far came from a caller
 * silently accepting the default.
 */
export function readyIssueIds(issues: Iterable<Issue>, now: number): ReadonlySet<string> {
  const allIssues = Array.from(issues);
  const issueById = new Map(allIssues.map((issue) => [issue.id, issue]));
  const blockerIdsByTarget = new Map<string, string[]>();

  for (const issue of allIssues) {
    for (const dependency of issue.dependencies) {
      if (dependency.type !== 'blocks') {
        continue;
      }
      const blockerIds = blockerIdsByTarget.get(dependency.target) ?? [];
      blockerIds.push(issue.id);
      blockerIdsByTarget.set(dependency.target, blockerIds);
    }
  }

  return new Set(
    allIssues
      .filter((issue) => {
        // A bead pending review already has an outcome, and its dependents proceed on
        // it; offering the bead itself as new work would invite redoing that outcome.
        if (issue.status !== 'open' || issue.delegate || issue.hold || issue.review) {
          return false;
        }
        // A decision is answered, not picked up as work (the `ready` trait).
        if (!traitsFor(issue.kind).ready) {
          return false;
        }
        if (deferralPending(issue, now)) {
          return false;
        }
        const blockerIds = blockerIdsByTarget.get(issue.id) ?? [];
        return blockerIds.every((blockerId) => {
          const blocker = issueById.get(blockerId);
          // Blocker ids come from this same snapshot, so the lookup cannot miss; if it
          // ever did, the edge would block.
          return blocker !== undefined && blockerReleases(blocker, issueById);
        });
      })
      .map((issue) => issue.id),
  );
}
