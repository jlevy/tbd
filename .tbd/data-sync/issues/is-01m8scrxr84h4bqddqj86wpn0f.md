---
type: is
id: is-01m8scrxr84h4bqddqj86wpn0f
title: Turn off setup-bun's default executable cache in the bun guideline CI examples
kind: task
status: open
priority: 3
version: 3
labels:
  - ci
dependencies: []
created_at: 2026-12-01T18:09:50.344Z
updated_at: 2026-12-01T19:14:07.673Z
---
Follow-up from PR #351 review C, finding C1 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). Scope narrowed at PR head b80633f5: the pnpm CI examples no longer cache (f970295b sets package-manager-cache: false and points to the ci-and-gates-rules cache pattern), and every release example declares cache-mode: none.

Remaining: the three CI workflow examples in packages/tbd/docs/guidelines/bun-monorepo-patterns.md (oven-sh/setup-bun@v2 at about lines 1274, 1310, and 1324 at b80633f5) use setup-bun's default caching. setup-bun v2's action.yml defaults no-cache to false and runs a post step (dist/cache-save) that saves the Bun executable on every successful run, pull requests included. ci-and-gates-rules says to leave installed tools out of caches and to save only from trusted default-branch runs. Fix: add no-cache: true to those three setup-bun steps (and say why in one comment), matching the pnpm CI examples. Run pnpm format:check and the doc tests (doc-references, guideline-budget, guideline-groups) afterward. Waits on nothing; do it in its own PR once PR #351 merges.
