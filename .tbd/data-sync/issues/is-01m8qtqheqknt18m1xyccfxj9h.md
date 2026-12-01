---
type: is
id: is-01m8qtqheqknt18m1xyccfxj9h
title: "PR #21 C1: Reconcile missing plan annotations before allocating bead IDs"
kind: task
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T03:35:16.182Z
updated_at: 2026-12-01T03:35:45.883Z
started_at: 2026-12-01T03:35:45.880Z
---
Review C found that a removed annotation on a bound Markdown plan can look like a new checkbox and allocate a duplicate bead. Require explicit recovery or acknowledgement of missing owned bead references before creating IDs. Link https://github.com/jlevy/tbd/pull/21#pullrequestreview-6124686017.
