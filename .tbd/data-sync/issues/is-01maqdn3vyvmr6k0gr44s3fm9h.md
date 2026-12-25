---
type: is
id: is-01maqdn3vyvmr6k0gr44s3fm9h
title: "PR #390 A17: Use consistent CI cancellation and release queuing"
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
created_at: 2026-12-25T20:18:08.892Z
updated_at: 2026-12-25T20:18:20.999Z
started_at: 2026-12-25T20:18:20.999Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/bun-monorepo-patterns.md:1627

The two Bun CI examples also cancel earlier `main` runs (see line 1673), contrary to the canonical PR-only rule. Both Changesets examples can replace pending releases even with `cancel-in-progress: false` because they omit `queue: max` (`pnpm-monorepo-patterns.md:1618`, `bun-monorepo-patterns.md:1771`). [GitHub concurrency syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)

Fix: Use PR-only cancellation for CI and the canonical release queue setting.
