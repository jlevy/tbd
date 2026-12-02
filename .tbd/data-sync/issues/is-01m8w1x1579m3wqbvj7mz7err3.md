---
type: is
id: is-01m8w1x1579m3wqbvj7mz7err3
title: "PR #354 B7: tied review clocks merge an acceptance over a duplicate close"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
created_at: 2026-12-02T18:57:33.863Z
updated_at: 2026-12-02T18:57:33.863Z
---
Low. reviewOutcome treats every closed bead as a release; canonicalReviewWinner prefers the accepted side on identical clocks (git.ts ~1106-1113). Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
