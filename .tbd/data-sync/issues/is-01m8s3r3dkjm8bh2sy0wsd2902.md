---
type: is
id: is-01m8s3r3dkjm8bh2sy0wsd2902
title: "PR #351 B2: Check effective cache permissions and backends"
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
created_at: 2026-12-01T15:32:06.194Z
updated_at: 2026-12-01T15:44:55.230Z
started_at: 2026-12-01T15:32:15.356Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:266. Cover job overrides, write-only, implicit cache actions, and reusable inheritance; scope cache-mode to GitHub Actions storage. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Covered effective defaults/overrides, setup caching, GitHub-storage scope, read/write-only independence, and caller/requested capabilities. Required explicit read/none caps for low-trust reusable callers. Scratch checks passed all 16 mode pairs, uncapped/capped default cases, and 63 save-condition cases.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
