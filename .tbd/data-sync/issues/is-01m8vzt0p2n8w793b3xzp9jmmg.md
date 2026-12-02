---
type: is
id: is-01m8vzt0p2n8w793b3xzp9jmmg
title: "PR #354 A3: duplicate handoff can create a dependency cycle silently"
kind: bug
status: closed
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
review: null
created_at: 2026-12-02T18:20:57.922Z
updated_at: 2026-12-02T19:05:37.143Z
closed_at: 2026-12-02T19:05:37.143Z
close_reason: "Fixed in 3d43ea3 on PR #354; dispositions: https://github.com/jlevy/tbd/pull/354#issuecomment-7355607336"
resolution: null
duplicate_of: null
---
Medium. close.ts:170-182 excludes only target === duplicateOf; X depends on D, C depends on X, close D as duplicate of C leaves C and X blocking each other. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
