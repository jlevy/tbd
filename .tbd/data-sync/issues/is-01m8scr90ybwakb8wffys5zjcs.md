---
type: is
id: is-01m8scr90ybwakb8wffys5zjcs
title: "PR #351 C4: release groups need queue: max; the default queue: single replaces a pending release"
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
created_at: 2026-12-01T18:09:29.117Z
updated_at: 2026-12-01T18:10:11.994Z
started_at: 2026-12-01T18:10:11.994Z
---
Medium finding C4 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:453-459. GitHub's default queue: single cancels a pending run when another queues; queue: max cannot combine with cancel-in-progress: true.
