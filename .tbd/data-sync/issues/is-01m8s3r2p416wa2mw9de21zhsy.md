---
type: is
id: is-01m8s3r2p416wa2mw9de21zhsy
title: "PR #351 B1: Separate cache compatibility from writer trust"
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
created_at: 2026-12-01T15:32:05.439Z
updated_at: 2026-12-01T15:44:54.809Z
started_at: 2026-12-01T15:32:14.660Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:247. Check every writer and its inputs independently from keys; keep dependency integrity verification enabled. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Separated compatible keys from trust in every writer and its inputs. Required lockfile/dependency-integrity verification on cache hits. Checked against the official cache security reference.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
