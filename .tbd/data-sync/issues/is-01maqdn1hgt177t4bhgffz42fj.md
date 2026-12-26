---
type: is
id: is-01maqdn1hgt177t4bhgffz42fj
title: "PR #390 A14: Align the Bun publisher with its supported workspace layouts"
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
created_at: 2026-12-25T20:18:06.510Z
updated_at: 2026-12-25T21:17:11.139Z
started_at: 2026-12-25T20:18:20.969Z
closed_at: 2026-12-25T21:17:11.139Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/bun-monorepo-patterns.md:1046

The helper scans only immediate children of `packages/`, regardless of declared workspace patterns. The tag workflow recommends it for single-package repos at line 1861, where a root-only package fails with `ENOENT`.

Fix: State the flat `packages/*` prerequisite and show the short root-only command, or use declared membership.
