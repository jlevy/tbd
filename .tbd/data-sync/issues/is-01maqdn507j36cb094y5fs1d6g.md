---
type: is
id: is-01maqdn507j36cb094y5fs1d6g
title: "PR #390 A19: Give the checkout-free release job its repository"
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
created_at: 2026-12-25T20:18:10.054Z
updated_at: 2026-12-25T20:18:21.021Z
started_at: 2026-12-25T20:18:21.021Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/macos-webview-shell-patterns.md:2063

The publish job downloads artifacts without a checkout. `gh release create` needs an explicit repository. A read-only release lookup in the same context exited 1 with `fatal: not a git repository`, even with `GITHUB_REPOSITORY` set. [GitHub CLI environment](https://cli.github.com/manual/gh_help_environment)

Fix: Set `GH_REPO` to the workflow repository beside `GH_TOKEN`.
