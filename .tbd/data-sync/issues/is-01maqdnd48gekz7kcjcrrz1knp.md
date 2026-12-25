---
type: is
id: is-01maqdnd48gekz7kcjcrrz1knp
title: "PR #390 A32: Handle escaped TOML keys in the Rust gate"
kind: bug
status: in_progress
priority: 3
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:18:18.374Z
updated_at: 2026-12-25T20:18:21.133Z
started_at: 2026-12-25T20:18:21.133Z
---
Low, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/scripts/check-rust-gate.mjs:570

The new scanner rejects legal basic-string keys with Unicode escapes. The probe returned `true` for `[lints]` with `workspace=true` and `false` for equivalent quoted `lints` or `workspace` keys using Unicode escapes. [TOML quoted keys](https://toml.io/en/v1.0.0#keys)

Fix: Decode basic-string key escapes and add those two acceptance cases.
