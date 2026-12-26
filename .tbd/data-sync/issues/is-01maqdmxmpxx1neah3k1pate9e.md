---
type: is
id: is-01maqdmxmpxx1neah3k1pate9e
title: "PR #390 A7: Validate the final tarball before granting publishing authority"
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
created_at: 2026-12-25T20:18:02.517Z
updated_at: 2026-12-25T21:17:11.104Z
started_at: 2026-12-25T20:18:20.904Z
closed_at: 2026-12-25T21:17:11.104Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/pnpm-monorepo-patterns.md:940

Both tag workflows pack after validation (`bun-monorepo-patterns.md:1939`), and their `prepack` scripts rebuild (`pnpm-monorepo-patterns.md:3236`, `bun-monorepo-patterns.md:2842`). The Changesets variants also build inside publishing jobs. [pnpm pack lifecycle](https://pnpm.io/cli/pack), [Bun pack lifecycle](https://bun.com/docs/pm/cli/pm)

Fix: Build and pack in the read-only job, validate the explicit tarball, then pass that artifact to the publisher.
