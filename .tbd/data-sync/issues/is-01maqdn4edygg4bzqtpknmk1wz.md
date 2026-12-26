---
type: is
id: is-01maqdn4edygg4bzqtpknmk1wz
title: "PR #390 A18: Scope version tags to the package"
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
created_at: 2026-12-25T20:18:09.484Z
updated_at: 2026-12-25T21:17:11.163Z
started_at: 2026-12-25T20:18:21.008Z
closed_at: 2026-12-25T21:17:11.163Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/pnpm-monorepo-patterns.md:1131

The new parser accepts package-prefixed tags, but `git describe` remains unrestricted and the parser discards the prefix. Package B can report package A’s version in an independently versioned workspace.

Fix: Filter to the current package’s tag namespace, or limit the helper explicitly to shared-version workspaces.
