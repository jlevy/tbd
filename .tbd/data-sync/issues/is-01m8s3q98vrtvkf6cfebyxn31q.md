---
type: is
id: is-01m8s3q98vrtvkf6cfebyxn31q
title: "PR #351 A1: Align cancellation with PR validation groups"
kind: bug
status: in_progress
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:31:39.413Z
updated_at: 2026-12-01T15:44:52.256Z
started_at: 2026-12-01T15:32:10.627Z
---
Medium. packages/tbd/docs/guidelines/ci-and-gates-rules.md:443. Use the same pull_request event predicate for concurrency grouping and cancellation; separate per-run event namespaces. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296

## Notes

Aligned the group and cancellation predicates to pull_request, with distinct pr/run namespaces. Scratch validation reproduced the old target-event collision and passed the seven-event truth table.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
