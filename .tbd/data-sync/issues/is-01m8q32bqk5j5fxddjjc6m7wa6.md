---
type: is
id: is-01m8q32bqk5j5fxddjjc6m7wa6
title: "Readiness: release dependents when a blocker has review: pending; apply ready trait"
kind: task
status: open
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32c682a7ep53bvradj09z
parent_id: is-01m8q32aemvqzc7z4kdbm5j6pd
created_at: 2026-11-30T20:41:44.946Z
updated_at: 2026-11-30T20:41:45.415Z
---
lib/issue-selection.ts readyIssueIds: blocker releases when closed OR review pending. Filter by traitsFor(kind).ready. Keep blocked computation consistent.
