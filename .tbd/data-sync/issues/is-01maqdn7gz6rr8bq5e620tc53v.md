---
type: is
id: is-01maqdn7gz6rr8bq5e620tc53v
title: "PR #390 A23: Correct the Electrobun runner requirement"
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
created_at: 2026-12-25T20:18:12.633Z
updated_at: 2026-12-25T21:17:11.190Z
started_at: 2026-12-25T20:18:21.064Z
closed_at: 2026-12-25T21:17:11.190Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/electrobun-app-development-patterns.md:586

The guide rules out macOS ARM-to-x64 builds while the recommended 2.0.8 release supports same-OS cross-architecture builds for the documented runtimes. Line 1096 acknowledges this. The 2.0.6 limitations list also retains gaps already closed in 2.0.8. [Build guide](https://docs.electrobun.dev/electrobun/guides/cross-platform-development/), [2.0.8 changelog](https://docs.electrobun.dev/electrobun/guides/changelog/v2-0-8/)

Fix: State the supported runtime scope, keep target-hardware testing, and drop the resolved limitations.
