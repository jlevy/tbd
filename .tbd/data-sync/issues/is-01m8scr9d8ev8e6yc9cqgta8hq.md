---
type: is
id: is-01m8scr9d8ev8e6yc9cqgta8hq
title: "PR #351 C5: checker bullets omit the parse, scope, and no-jobs lessons"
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
created_at: 2026-12-01T18:09:29.512Z
updated_at: 2026-12-01T19:14:33.941Z
started_at: 2026-12-01T18:10:11.997Z
closed_at: 2026-12-01T19:14:33.941Z
close_reason: "PR #351 C5: my fix fe7b87f9 was merged into b80633f5; the timeout checker bullet keeps my heading, and the cache allowlist keeps the other session's wording. Another session addressed the same finding in parallel; its bead tbd-thea tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnpbxhdqem7vm82d8nrw1
---
Low finding C5 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:275-277 and :489-490. Parse YAML, read composite actions and called workflows, read every on: form, fail when no jobs are found; point to :167-170.
