---
type: is
id: is-01m8vzsz9wwzhdw8ffaefz0g5h
title: "PR #354 A2: duplicate handoff is a one-time write-time copy"
kind: bug
status: in_progress
priority: 1
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
hold: null
hold_until: null
created_at: 2026-12-02T18:20:56.508Z
updated_at: 2026-12-02T18:21:30.577Z
started_at: 2026-12-02T18:21:30.577Z
---
High, design. close.ts:161-219, issue-selection.ts:66-68. Later dependents, concurrent replicas, merges, hand edits, and pre-existing duplicates still release with no outcome; reopening the duplicate leaves the copied edge on the canonical bead. Owner decision 2026-12-02: resolve in the read path (a closed duplicate releases only when its duplicate_of target releases) and record the options and rationale in the design doc. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
