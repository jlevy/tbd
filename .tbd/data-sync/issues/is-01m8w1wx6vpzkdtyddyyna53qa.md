---
type: is
id: is-01m8w1wx6vpzkdtyddyyna53qa
title: "PR #354 B4: close --as duplicate re-blocks dependents with no impact report"
kind: bug
status: closed
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
review: null
created_at: 2026-12-02T18:57:29.819Z
updated_at: 2026-12-02T20:03:39.029Z
closed_at: 2026-12-02T20:03:39.029Z
close_reason: "Fixed in e4cf76c on PR #354; dispositions: https://github.com/jlevy/tbd/pull/354#issuecomment-7357146084"
resolution: null
duplicate_of: null
---
Medium. Closing a pending-review bead as a duplicate of an open bead blocks its dependents; close.ts computes no report. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
