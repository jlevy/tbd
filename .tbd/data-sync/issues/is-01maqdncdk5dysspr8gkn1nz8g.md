---
type: is
id: is-01maqdncdk5dysspr8gkn1nz8g
title: "PR #390 A31: Qualify GitHub Actions shell defaults"
kind: bug
status: closed
priority: 3
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:17.650Z
updated_at: 2026-12-25T21:17:11.231Z
started_at: 2026-12-25T20:18:21.128Z
closed_at: 2026-12-25T21:17:11.231Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Low, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/ci-and-gates-rules.md:147

GitHub enables `pipefail` for explicit `shell: bash`. The unspecified Linux/macOS shell uses `bash -e`. [GitHub shell table](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#defaultsrun.shell)

Fix: Say `under set -o pipefail (enabled by explicit shell: bash in GitHub Actions)`.
