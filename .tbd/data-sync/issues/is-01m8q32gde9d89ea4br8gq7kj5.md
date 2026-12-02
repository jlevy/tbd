---
type: is
id: is-01m8q32gde9d89ea4br8gq7kj5
title: "Decide: representation for superseded decisions"
kind: task
status: in_progress
priority: 3
version: 4
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8q32a0v47rvdxsdfb03sxzd
review: pending
review_changed_at: 2026-12-02T06:49:07.586Z
created_at: 2026-11-30T20:41:49.742Z
updated_at: 2026-12-02T06:49:07.586Z
started_at: 2026-12-02T06:49:07.586Z
---
Spec Open Question 6.

## Notes

PROPOSED ANSWER 2026-12-02 (awaiting sign-off): keep the spec's lean - a ref or note on the superseded bead plus resolution: duplicate - and add no typed supersession edge. But the spec's own test expectation ('closing a duplicate leaves its former consumers blocked by an unanswered canonical decision') has no mechanism behind it: blockerReleases returns true for any closed blocker regardless of resolution (issue-selection.ts:63-65) and close.ts:176-181 redirects nothing, so closing a duplicate RELEASES its dependents today. Fix in the same change: tbd close --as duplicate copies the closed bead's outgoing blocks edges onto the --duplicate-of target. dependencies is union-merged (git.ts:501), so the redirect is merge-safe.
