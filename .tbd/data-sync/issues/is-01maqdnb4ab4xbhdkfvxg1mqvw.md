---
type: is
id: is-01maqdnb4ab4xbhdkfvxg1mqvw
title: "PR #390 A29: Describe the actual Biome gaps on checked JavaScript"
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
created_at: 2026-12-25T20:18:16.329Z
updated_at: 2026-12-25T20:18:21.114Z
started_at: 2026-12-25T20:18:21.114Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-lint-format-rules.md:294

The blanket claim that Biome’s promise rules do not cover JavaScript is also carried by `bun-monorepo-patterns.md:1574`. Biome documents JavaScript diagnostics for `noFloatingPromises`. [Biome JavaScript rule examples](https://biomejs.dev/linter/rules/no-floating-promises/javascript/)

Fix: Keep the smoke-test floor and require an overlay where the pinned version fails it.
