---
type: is
id: is-01m8q32dh4rzdmzbtmv8fv22ct
title: "Linear: project review: pending to the in_review slot (outbound only)"
kind: task
status: open
priority: 2
version: 9
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32gv88t4vm3c2gskxbnrv
  - type: blocks
    target: is-01m8vzt3np98k0q28j57gc5akf
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
hold: null
hold_until: null
created_at: 2026-11-30T20:41:46.788Z
updated_at: 2026-12-02T19:05:39.833Z
started_at: 2026-11-30T21:01:28.585Z
---
Spec Open Question 1 (Linear review mapping). Decide inbound semantics, then project review: pending to the in_review slot. See notes.

## Notes

Deferred out of the Phase 1 PR (2026-11-30). Findings: linked pairs compare status through slotVocabulariesAgree (sync-engine.ts:928), which treats in_progress and in_review as equal because tbd could not store 'in review'. A pure outbound projection of review: pending would therefore only affect creates and the push-only mirror, never an existing link already In Progress. Dropping the equivalence when local has review: pending makes tbd authoritative, but then a human dragging the Linear issue out of In Review is pulled as in_progress, review stays set (pulls never touch review), and tbd re-pushes in_review: a loop that overrides a deliberate move. A correct design must decide inbound semantics: e.g. pulling a started slot other than in_review onto a review-pending bead clears review (the conservative direction, it re-blocks dependents), while pulling In Review onto a bead without review stays a refinement. That is spec Open Question 'Linear pull', reopened.
