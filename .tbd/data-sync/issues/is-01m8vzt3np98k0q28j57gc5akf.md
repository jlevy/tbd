---
type: is
id: is-01m8vzt3np98k0q28j57gc5akf
title: "PR #354 A5: readiness change moves open pending-review beads from Todo to Backlog on tracker push"
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
created_at: 2026-12-02T18:21:00.981Z
updated_at: 2026-12-02T18:21:00.981Z
---
Medium. issue-selection.ts:119 feeds sync-engine.ts:750-757, mirror.ts:213, slots.ts:128-134; issue-changes.ts:459-462 also emits a ready-to-not-ready transition. Undocumented and untested; doc comment at issue-query.ts:51-52 is stale. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
