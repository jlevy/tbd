---
type: is
id: is-01m8scr8mfn0j0fac1shs1b188
title: "PR #351 C3: a history-derived timeout on a publish job cuts off its bounded registry waits"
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
created_at: 2026-12-01T18:09:28.719Z
updated_at: 2026-12-01T18:10:11.992Z
started_at: 2026-12-01T18:10:11.992Z
---
Medium finding C3 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:474-478 vs :457-459. Size publish/deploy timeouts from the sum of their bounded waits plus measured work; put history-derived limits on the jobs before publication.
