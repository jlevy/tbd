---
type: is
id: is-01m8q32avxkjxexxvy3gdnqp20
title: Add kind registry (KNOWN_KINDS, display order, trait table) and replace scattered kind literals
kind: task
status: open
priority: 2
version: 3
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32bqk5j5fxddjjc6m7wa6
  - type: blocks
    target: is-01m8q32d3bbtpv8156kkgeeeya
parent_id: is-01m8q32aemvqzc7z4kdbm5j6pd
created_at: 2026-11-30T20:41:44.061Z
updated_at: 2026-11-30T20:41:46.347Z
---
New lib/kinds.ts: KNOWN_KINDS, display order, traits {ready, answerable}, traitsFor(kind). Replace literals in schemas.ts IssueKind, issue-stats KIND_ORDER, cli/web/board.ts KIND_VALUES, web/core.ts IssueKindView, web/client.ts (2 places), import.ts. No behavior change.
