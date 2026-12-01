---
type: is
id: is-01m8scr44gbhszj6dm3k2thyjm
title: "PR #351 A2: let the outer workflow own cancellation; github.workflow is the caller's name in a called workflow"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
created_at: 2026-12-01T18:09:24.111Z
updated_at: 2026-12-01T18:10:11.960Z
started_at: 2026-12-01T18:10:11.960Z
---
High finding A2 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296). packages/tbd/docs/guidelines/ci-and-gates-rules.md:437-447. A called workflow that keys its group on github.workflow collides with its caller. Display names can collide across workflow files.
