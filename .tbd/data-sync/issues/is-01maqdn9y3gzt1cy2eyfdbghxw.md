---
type: is
id: is-01maqdn9y3gzt1cy2eyfdbghxw
title: "PR #390 A27: Make the Rust cross-target gate match the documented package selection"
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
created_at: 2026-12-25T20:18:15.105Z
updated_at: 2026-12-25T21:17:11.211Z
started_at: 2026-12-25T20:18:21.099Z
closed_at: 2026-12-25T21:17:11.211Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/rust-lint-format-rules.md:412

The guide tells readers to select pure-Rust members for cross-linting. The helper always passes `--workspace` (`scripts/check-rust-gate.mjs:1044`), and a probe confirmed `--package` is rejected. A workspace member’s manifest does not narrow `--workspace`. [Cargo package selection](https://doc.rust-lang.org/cargo/commands/cargo-check.html#package-selection)

Fix: Show a selected-package Cargo invocation for this exception, or add and test package selection in the helper.
