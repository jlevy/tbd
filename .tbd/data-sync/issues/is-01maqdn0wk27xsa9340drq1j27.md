---
type: is
id: is-01maqdn0wk27xsa9340drq1j27
title: "PR #390 A13: Distinguish persistence from write ordering on Apple platforms"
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
created_at: 2026-12-25T20:18:05.842Z
updated_at: 2026-12-25T21:17:11.134Z
started_at: 2026-12-25T20:18:20.960Z
closed_at: 2026-12-25T21:17:11.134Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/filesystem-rules.md:148

The parenthetical presents `F_BARRIERFSYNC` inside the power-loss durability step. It orders I/O without providing the stronger flush. Apple describes `F_FULLFSYNC` as best effort. [Apple storage guidance](https://developer.apple.com/videos/play/wwdc2019/419/)

Fix: Name `F_FULLFSYNC` for the stronger flush on supported devices and omit the ordering-only flag from the durability recipe.
