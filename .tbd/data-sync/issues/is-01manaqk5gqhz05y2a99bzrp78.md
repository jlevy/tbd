---
type: is
id: is-01manaqk5gqhz05y2a99bzrp78
title: "Verify full guideline refresh: build, setup --auto, lint, typecheck, and test suite"
kind: task
status: open
priority: 1
version: 1
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
labels: []
dependencies: []
parent_id: is-01manaqd6v00q8q5q7hy06sde6
created_at: 2026-12-25T00:48:35.503Z
updated_at: 2026-12-25T00:48:35.503Z
---
Run pnpm build, node packages/tbd/dist/bin.mjs setup --auto, pnpm format:check, pnpm lint:check, pnpm typecheck, and pnpm test across all guideline and contract test suites; confirm zero regressions and sync.
