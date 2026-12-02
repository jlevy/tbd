---
type: is
id: is-01m8tr8ksqsd76fe9gk0vpggnr
title: Spec and code disagree on whether a tracker column move is sign-off
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8q32a0v47rvdxsdfb03sxzd
created_at: 2026-12-02T06:49:53.207Z
updated_at: 2026-12-02T06:49:53.207Z
---
The spec says a tracker column move alone cannot establish approval (Linear section, API Changes). The shipped code treats a tracker Done as sign-off: applyBeadPatch clears review and closes the bead (integrations/core/sync-engine.ts:344-349). Decide which is authoritative. Proposed: the spec sentence applies to decisions specifically, and the decision design enforces it structurally rather than by policy, because the tracker caller writes no approval record, so a pulled Done cannot release an answerable bead. Correct the spec wording to say so, and keep today's behavior for non-answerable kinds.
