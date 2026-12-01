---
type: is
id: is-01m8s3r42jqm8qr7g2eq4e0g4x
title: "PR #351 B3: Apply release cache isolation to artifact producers"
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
created_at: 2026-12-01T15:32:06.859Z
updated_at: 2026-12-01T15:44:55.681Z
started_at: 2026-12-01T15:32:16.179Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:270. Include upstream and reusable artifact producers, explain promoted-artifact integrity, and preserve credential separation. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Applied cache isolation to release artifact producers, including upstream and reusable jobs, because dependencies affect promoted bytes. Retained separate publication credentials per release-engineering-rules.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
