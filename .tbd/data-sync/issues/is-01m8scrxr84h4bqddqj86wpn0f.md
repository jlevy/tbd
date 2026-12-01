---
type: is
id: is-01m8scrxr84h4bqddqj86wpn0f
title: Gate cache saves to the default branch in the pnpm and bun guideline CI examples
kind: task
status: open
priority: 3
version: 2
labels:
  - ci
dependencies: []
created_at: 2026-12-01T18:09:50.344Z
updated_at: 2026-12-01T18:10:07.543Z
---
Follow-up from PR #351 review C, finding C1 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). PR #351 removed caches from the credentialed release examples. The CI examples still save caches from pull_request runs, which ci-and-gates-rules ('Save from the default branch; pull requests only restore') says not to do: (1) packages/tbd/docs/guidelines/pnpm-monorepo-patterns.md 'GitHub Actions: CI Workflow' (setup-node 'cache: pnpm' in all three jobs, about lines 1250-1300); its Key points also state that pnpm/action-setup@v6 includes built-in caching, which should be checked against that action's inputs before relying on it. (2) packages/tbd/docs/guidelines/bun-monorepo-patterns.md CI examples (about lines 1262-1340): oven-sh/setup-bun@v2 defaults to no-cache: false and saves the Bun executable in its post step on every run, pull requests included. The fix is not mechanical: setup-node's and setup-bun's built-in caches cannot gate their save by event, so each job needs separate actions/cache/restore and actions/cache/save steps (save gated on push to the default branch and a missed exact key), or the built-in cache turned off. GitHub's cache-mode documentation lists four literal values (read, write, write-only, none) and documents no expression form, so do not rely on it to mean 'read on pull requests'. Waits on nothing; do it in its own PR.
