---
type: is
id: is-01m8scr44gbhszj6dm3k2thyjm
title: "PR #351 A2: let the outer workflow own cancellation; github.workflow is the caller's name in a called workflow"
kind: bug
status: closed
priority: 2
version: 3
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:09:24.111Z
updated_at: 2026-12-01T18:37:33.571Z
started_at: 2026-12-01T18:10:11.960Z
closed_at: 2026-12-01T18:37:33.570Z
close_reason: "PR #351 A2 was addressed in parallel by another session (f40af270, 1b90d7fc) and dispositioned at 1b90d7fc in https://github.com/jlevy/tbd/pull/351#issuecomment-7320761373; that session's bead tbd-9br2 tracks it."
resolution: duplicate
duplicate_of: is-01m8s3qzbvg9p45d4xgqzwjabj
---
High finding A2 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296). packages/tbd/docs/guidelines/ci-and-gates-rules.md:437-447. A called workflow that keys its group on github.workflow collides with its caller. Display names can collide across workflow files.
