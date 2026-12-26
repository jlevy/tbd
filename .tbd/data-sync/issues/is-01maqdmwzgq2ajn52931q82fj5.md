---
type: is
id: is-01maqdmwzgq2ajn52931q82fj5
title: "PR #390 A6: Check artifact identity before treating a Bun retry as published"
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
created_at: 2026-12-25T20:18:01.838Z
updated_at: 2026-12-25T21:17:11.098Z
started_at: 2026-12-25T20:18:20.894Z
closed_at: 2026-12-25T21:17:11.098Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/bun-monorepo-patterns.md:1098

Any registry HTTP 200 skips publishing before the script checks that the frozen local tarball exists or matches the registry package. A conflicting version can still lead to a successful GitHub release.

Fix: Require the tarball and compare its integrity with registry `dist.integrity`. Skip publication only when they match.
