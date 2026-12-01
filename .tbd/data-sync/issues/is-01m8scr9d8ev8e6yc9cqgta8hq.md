---
type: is
id: is-01m8scr9d8ev8e6yc9cqgta8hq
title: "PR #351 C5: checker bullets omit the parse, scope, and no-jobs lessons"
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
created_at: 2026-12-01T18:09:29.512Z
updated_at: 2026-12-01T18:10:11.997Z
started_at: 2026-12-01T18:10:11.997Z
---
Low finding C5 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:275-277 and :489-490. Parse YAML, read composite actions and called workflows, read every on: form, fail when no jobs are found; point to :167-170.
