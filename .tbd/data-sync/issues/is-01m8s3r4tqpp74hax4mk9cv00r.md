---
type: is
id: is-01m8s3r4tqpp74hax4mk9cv00r
title: "PR #351 B4: Exclude sensitive data from cached paths"
kind: bug
status: in_progress
priority: 3
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:07.635Z
updated_at: 2026-12-01T15:32:17.099Z
started_at: 2026-12-01T15:32:17.096Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:250. Exclude credentials, tokens, authentication configuration, and confidential data from paths because eligible pull requests can read caches. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977
