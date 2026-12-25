---
type: is
id: is-01maqdnagxzag880ne29xfhwfm
title: "PR #390 A28: Run quality checks after syncing the Python release environment"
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
created_at: 2026-12-25T20:18:15.708Z
updated_at: 2026-12-25T21:17:11.216Z
started_at: 2026-12-25T20:18:21.108Z
closed_at: 2026-12-25T21:17:11.216Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/python-modern-guidelines.md:277

The recipe calls `uv sync --locked` the quality gate. Sync installs the environment and checks the lockfile. It does not run lint, type checks, or tests. [uv sync](https://docs.astral.sh/uv/concepts/projects/sync/)

Fix: Describe the actual project gate running with the locked environment before the build and smoke test.
