---
type: is
id: is-01m8s3r1545vha9kb5tyyr2bc0
title: "PR #351 A4: Apply timeouts to runner-executed jobs"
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
created_at: 2026-12-01T15:32:03.869Z
updated_at: 2026-12-01T15:44:53.701Z
started_at: 2026-12-01T15:32:13.164Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:474. Check runner jobs inside reusable workflows; caller jobs do not accept timeout-minutes. Record unverifiable external definitions as evidence gaps. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296

## Notes

Required timeout-minutes on runner jobs within pinned reusable callees, including nested definitions. Unverifiable external jobs are evidence gaps. Parsed YAML and actual workflow inventory distinguish runner jobs from uses callers.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
