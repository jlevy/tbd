---
type: is
id: is-01m8w1wx6vpzkdtyddyyna53qa
title: "PR #354 B4: close --as duplicate re-blocks dependents with no impact report"
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
created_at: 2026-12-02T18:57:29.819Z
updated_at: 2026-12-02T18:57:29.819Z
---
Medium. Closing a pending-review bead as a duplicate of an open bead blocks its dependents; close.ts computes no report. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
