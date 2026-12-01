---
type: is
id: is-01m8s3qzbvg9p45d4xgqzwjabj
title: "PR #351 A2: Make outer validation callers own cancellation"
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
created_at: 2026-12-01T15:32:02.042Z
updated_at: 2026-12-01T15:44:52.762Z
started_at: 2026-12-01T15:32:11.508Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:437. Document caller-owned supersession and unique file namespaces because reusable workflows inherit github.workflow. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296

## Notes

Outer validation caller owns supersession. Fixed namespaces separate workflow files and independent callee/job invocations, matching GitHub reusable-workflow inheritance. Scratch namespace cases passed.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
