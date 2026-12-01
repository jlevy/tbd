---
type: is
id: is-01m8scr8mfn0j0fac1shs1b188
title: "PR #351 C3: a history-derived timeout on a publish job cuts off its bounded registry waits"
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
created_at: 2026-12-01T18:09:28.719Z
updated_at: 2026-12-01T19:14:33.269Z
started_at: 2026-12-01T18:10:11.992Z
closed_at: 2026-12-01T19:14:33.269Z
close_reason: "PR #351 C3: my fix fe7b87f9 was merged into b80633f5, whose resolution keeps the other session's publication-budget bullet. Another session addressed the same finding in parallel; its bead tbd-0mnn tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnmbsntj3t84y2nkyazb6
---
Medium finding C3 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:474-478 vs :457-459. Size publish/deploy timeouts from the sum of their bounded waits plus measured work; put history-derived limits on the jobs before publication.
