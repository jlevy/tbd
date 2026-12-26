---
type: is
id: is-01maqdn6bk2sft4xhppwz7spzf
title: "PR #390 A21: Preserve an exact Convex total or expose truncation"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:11.442Z
updated_at: 2026-12-25T21:17:11.180Z
started_at: 2026-12-25T20:18:21.041Z
closed_at: 2026-12-25T21:17:11.180Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/convex-limits-best-practices.md:511

The new `.take(100)` feeds `getUserStats.totalRecords` at line 519, so 101 records are reported as 100.

Fix: Use an aggregate for the exact total, or expose the capped count explicitly.
