---
type: is
id: is-01m8s3r09k60bmvkasx84brst9
title: "PR #351 A3: Serialize publication by immutable release identity"
kind: bug
status: in_progress
priority: 1
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:02.989Z
updated_at: 2026-12-01T15:44:53.211Z
started_at: 2026-12-01T15:32:12.352Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:442. Scope the example to validation; preserve non-cancelling serialization for publication and link release engineering rules. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296

## Notes

Scoped the per-run example to validation. Publication serializes by immutable release identity with a separate non-cancelling lock/group and explicit pending-queue/recovery checks, consistent with release-engineering-rules.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
