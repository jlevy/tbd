---
type: is
id: is-01m8w1wvzthzhhya0c6w6vjz4v
title: "PR #354 B3: a duplicate_of cycle through blocks edges deadlocks the canonical bead"
kind: bug
status: closed
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
review: null
created_at: 2026-12-02T18:57:28.570Z
updated_at: 2026-12-02T20:03:39.027Z
closed_at: 2026-12-02T20:03:39.027Z
close_reason: "Fixed in e4cf76c on PR #354; dispositions: https://github.com/jlevy/tbd/pull/354#issuecomment-7357146084"
resolution: null
duplicate_of: null
---
Medium. D blocks C (directly or transitively) and D closed as duplicate of C: C never becomes ready; doctor reports no cycle; self-duplicate accepted. Design doc Decision 8 claims no cycle to handle. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
