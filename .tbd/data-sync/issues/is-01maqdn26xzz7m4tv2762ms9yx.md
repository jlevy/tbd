---
type: is
id: is-01maqdn26xzz7m4tv2762ms9yx
title: "PR #390 A15: Make the age guard validate the lockfile shape and source types"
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
created_at: 2026-12-25T20:18:07.194Z
updated_at: 2026-12-25T20:18:20.977Z
started_at: 2026-12-25T20:18:20.977Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/supply-chain-hardening.md:362

`lock.packages ?? {}` passes unsupported npm lockfile v1 or a missing package graph with zero checks. Iterating every versioned record also looks up unpublished local workspaces on the hardcoded public registry. [npm lockfile format](https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json/)

Fix: Reject unsupported formats and validate the graph. Skip local/link entries, honor the registry for registry-backed records, and state the supported scope.
