---
type: is
id: is-01m8x4km4qmq9wvvvtz7t8pb6p
title: Align new bead-kind manual and plans with the f09 rollout
kind: task
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8x79r992nf9pt6xph21hxg4
hold: null
hold_until: null
review: null
created_at: 2026-12-03T05:04:05.782Z
updated_at: 2026-12-04T03:13:55.770Z
started_at: 2026-12-03T05:51:00.674Z
closed_at: 2026-12-04T03:13:55.770Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
Release A documentation audit on 70fc819d. The CLI manual create/list kind lists still omit some new kinds, and the manual lacks an end-to-end tbd decide example even though the command supports proposed, tentative, and final answers. Update the review/handoff plan status and verification checklist to reflect merged work; distinguish copying uncommitted drafts with --definition-file from linking committed paths. Keep the skill's task default for f08 and teach the f09 option at the appropriate rollout step. Align the promised Release A scope with tbd-bhor's pending decision-consent grant and avoid promising enablement before Release B.
