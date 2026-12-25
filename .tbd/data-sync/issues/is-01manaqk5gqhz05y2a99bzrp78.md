---
type: is
id: is-01manaqk5gqhz05y2a99bzrp78
title: "Verify full guideline refresh: build, setup --auto, lint, typecheck, and test suite"
kind: task
status: closed
priority: 1
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: antigravity-1c6dfd17@spud10.local
labels: []
dependencies: []
parent_id: is-01manaqd6v00q8q5q7hy06sde6
hold: null
hold_until: null
review: null
created_at: 2026-12-25T00:48:35.503Z
updated_at: 2026-12-25T19:15:34.568Z
started_at: 2026-12-25T01:06:02.905Z
closed_at: 2026-12-25T19:15:34.568Z
close_reason: "All CI checks passed on PR #390 (https://github.com/jlevy/tbd/pull/390, run 51833227376, commit d9ad5272): Lint, Goldens/package proofs, Coverage, Benchmark, and full Ubuntu/macOS/Windows test matrix."
resolution: null
duplicate_of: null
---
Run pnpm build, node packages/tbd/dist/bin.mjs setup --auto, pnpm format:check, pnpm lint:check, pnpm typecheck, and pnpm test across all guideline and contract test suites; confirm zero regressions and sync.
