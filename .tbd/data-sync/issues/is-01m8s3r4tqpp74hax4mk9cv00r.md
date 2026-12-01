---
type: is
id: is-01m8s3r4tqpp74hax4mk9cv00r
title: "PR #351 B4: Exclude sensitive data from cached paths"
kind: bug
status: in_progress
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:07.635Z
updated_at: 2026-12-01T15:44:56.304Z
started_at: 2026-12-01T15:32:17.096Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:250. Exclude credentials, tokens, authentication configuration, and confidential data from paths because eligible pull requests can read caches. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Excluded credentials, tokens, authentication configuration, and confidential data from cache paths and documented eligible PR cache visibility. Checked official cache access guidance.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
