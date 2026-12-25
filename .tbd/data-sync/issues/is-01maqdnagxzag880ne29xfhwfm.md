---
type: is
id: is-01maqdnagxzag880ne29xfhwfm
title: "PR #390 A28: Run quality checks after syncing the Python release environment"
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
created_at: 2026-12-25T20:18:15.708Z
updated_at: 2026-12-25T20:18:21.108Z
started_at: 2026-12-25T20:18:21.108Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/python-modern-guidelines.md:277

The recipe calls `uv sync --locked` the quality gate. Sync installs the environment and checks the lockfile. It does not run lint, type checks, or tests. [uv sync](https://docs.astral.sh/uv/concepts/projects/sync/)

Fix: Describe the actual project gate running with the locked environment before the build and smoke test.
