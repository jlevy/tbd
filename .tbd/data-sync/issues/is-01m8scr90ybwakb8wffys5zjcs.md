---
type: is
id: is-01m8scr90ybwakb8wffys5zjcs
title: "PR #351 C4: release groups need queue: max; the default queue: single replaces a pending release"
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
created_at: 2026-12-01T18:09:29.117Z
updated_at: 2026-12-01T19:14:33.607Z
started_at: 2026-12-01T18:10:11.994Z
closed_at: 2026-12-01T19:14:33.607Z
close_reason: "PR #351 C4: my fix fe7b87f9 was merged into b80633f5, whose resolution keeps the other session's queue: max wording. Another session addressed the same finding in parallel; its bead tbd-6rjd tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnndmsfa47rbraakh6xy2
---
Medium finding C4 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:453-459. GitHub's default queue: single cancels a pending run when another queues; queue: max cannot combine with cancel-in-progress: true.
