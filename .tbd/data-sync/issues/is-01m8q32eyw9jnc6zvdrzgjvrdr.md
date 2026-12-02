---
type: is
id: is-01m8q32eyw9jnc6zvdrzgjvrdr
title: "Decide: decision-autonomy CLI check refuses or warns"
kind: task
status: in_progress
priority: 2
version: 6
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32gv88t4vm3c2gskxbnrv
  - type: blocks
    target: is-01m8q8cs4vnmdhcr330z263r94
parent_id: is-01m8q32a0v47rvdxsdfb03sxzd
review: pending
review_changed_at: 2026-12-02T06:49:07.583Z
created_at: 2026-11-30T20:41:48.252Z
updated_at: 2026-12-02T06:49:07.583Z
started_at: 2026-12-02T06:49:07.583Z
---
Spec Open Question 3. Blocks Phase 2.

## Notes

PROPOSED ANSWER 2026-12-02 (awaiting sign-off): refuse. A warning still releases dependents, which is the whole failure the check exists to prevent. Implement as one rule inside recordReviewTransition (lib/issue-review.ts), which is already called by every lifecycle writer: close.ts:194, reopen.ts:150, review.ts:212, update.ts:305 and :526, and sync-engine.ts:351. Entering pending or completed closure on an answerable kind requires a nonblank answer and writes the approval record; leaving a released state clears it; the tracker caller writes no approval, so a pulled Done never releases; tbd update --answer on a released decision is refused with a hint to reject or reopen first. Deliberately NOT a schema refinement: IssueSchema is the write schema for merge replay (storage.ts:111 throws, called from git.ts:3395), so a cross-field invariant there makes sync throw on a record the merge synthesized from two individually valid sides. Safety does not rest on the refusal: blockerReleases requires approval.answer to equal the current answer, so an unapproved answer blocks rather than releases.
