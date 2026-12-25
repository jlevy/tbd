---
type: is
id: is-01maqdn8p7hwpcrjbk89qjw0gj
title: "PR #390 A25: Apply forced color to Commander’s output policy"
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
created_at: 2026-12-25T20:18:13.830Z
updated_at: 2026-12-25T20:18:21.081Z
started_at: 2026-12-25T20:18:21.081Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-cli-tool-rules.md:171

Commander independently strips ANSI from help when the output color callback is false. A redirected-help probe stripped the forced picocolors styling until `getOutHasColors` was set. [Commander 15 source](https://raw.githubusercontent.com/tj/commander.js/v15.0.0/lib/command.js)

Fix: Apply the parsed mode to `configureOutput` for both streams and keep per-stream detection in auto mode.
