---
type: is
id: is-01m8w1x1579m3wqbvj7mz7err3
title: "PR #354 B7: tied review clocks merge an acceptance over a duplicate close"
kind: bug
status: closed
priority: 3
version: 3
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
hold: null
hold_until: null
review: null
created_at: 2026-12-02T18:57:33.863Z
updated_at: 2026-12-04T03:13:55.740Z
started_at: 2026-12-03T05:51:00.646Z
closed_at: 2026-12-04T03:13:55.740Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
Low. reviewOutcome treats every closed bead as a release; canonicalReviewWinner prefers the accepted side on identical clocks (git.ts ~1106-1113). Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
