---
type: is
id: is-01maqdn30shv3am6kpaa6zpzps
title: "PR #390 A16: State that an explicit Bun trust list replaces the default list"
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
created_at: 2026-12-25T20:18:08.021Z
updated_at: 2026-12-25T21:17:11.150Z
started_at: 2026-12-25T20:18:20.987Z
closed_at: 2026-12-25T21:17:11.150Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/supply-chain-hardening.md:279

This section says the project list extends the built-in allowlist. `bun-monorepo-patterns.md:2465` implies every allowed package needs an explicit entry. Bun uses defaults only when the field is absent. [Bun lifecycle docs](https://bun.com/docs/pm/lifecycle#behavior-of-the-trusteddependencies-field)

Fix: Keep one rule. Omitting `trustedDependencies` uses Bun’s default allowlist. An explicit array replaces it, and `[]` blocks all dependency lifecycle scripts.
