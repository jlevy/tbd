---
type: is
id: is-01maqdn0wk27xsa9340drq1j27
title: "PR #390 A13: Distinguish persistence from write ordering on Apple platforms"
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
created_at: 2026-12-25T20:18:05.842Z
updated_at: 2026-12-25T20:18:20.960Z
started_at: 2026-12-25T20:18:20.960Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/filesystem-rules.md:148

The parenthetical presents `F_BARRIERFSYNC` inside the power-loss durability step. It orders I/O without providing the stronger flush. Apple describes `F_FULLFSYNC` as best effort. [Apple storage guidance](https://developer.apple.com/videos/play/wwdc2019/419/)

Fix: Name `F_FULLFSYNC` for the stronger flush on supported devices and omit the ordering-only flag from the durability recipe.
