---
type: is
id: is-01maqdn83x6qncnrx4wst29bwg
title: "PR #390 A24: Propagate Commander help without overwriting command behavior"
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
created_at: 2026-12-25T20:18:13.242Z
updated_at: 2026-12-25T21:17:11.195Z
started_at: 2026-12-25T20:18:21.072Z
closed_at: 2026-12-25T21:17:11.195Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-cli-tool-rules.md:175

Calling `copyInheritedSettings(parent)` after command registration copies parsing and exit behavior along with help settings. In a probe, a child that accepted extra operands began failing with `commander.excessArguments`. Commander 15 has the same assignments. [Commander 15 source](https://raw.githubusercontent.com/tj/commander.js/v15.0.0/lib/command.js)

Fix: Set inherited defaults before registering children, or propagate only help settings afterward.
