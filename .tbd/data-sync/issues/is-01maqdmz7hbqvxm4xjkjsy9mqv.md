---
type: is
id: is-01maqdmz7hbqvxm4xjkjsy9mqv
title: "PR #390 A10: Check dependent operations before starting the next one"
kind: bug
status: in_progress
priority: 2
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:18:04.144Z
updated_at: 2026-12-25T20:18:20.931Z
started_at: 2026-12-25T20:18:20.931Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/error-handling-rules.md:57

Both positive sync examples (also line 254) call `push()` even when the pull has already returned a failure. The reporting improves, but the subsequent side effect still happens on a failed precondition.

Fix: Keep one example and return or throw on the pull failure before calling `push`.
