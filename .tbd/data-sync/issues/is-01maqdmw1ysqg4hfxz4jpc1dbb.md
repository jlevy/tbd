---
type: is
id: is-01maqdmw1ysqg4hfxz4jpc1dbb
title: "PR #390 A5: Align Changesets action and CLI versions"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:00.893Z
updated_at: 2026-12-25T21:17:11.093Z
started_at: 2026-12-25T20:18:20.885Z
closed_at: 2026-12-25T21:17:11.093Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/bun-monorepo-patterns.md:1834

The Bun example pins action v2.1.2 but passes `version` and `publish`, which v2 rejects. The pnpm example pins CLI v3 (line 3292) and action v1 (line 1675). The v1 parser looks for `New tag:` output, which the v3 CLI no longer emits in that form, so tag and release handling can be skipped. [Action v2 compatibility and inputs](https://github.com/changesets/action/blob/v2.1.2/README.md), [v1 parser](https://github.com/changesets/action/blob/v1/src/run.ts)

Fix: Use one CLI-v3/action-v2 example with `version-script` and `publish-script`, and show only the commands that differ by package manager.
