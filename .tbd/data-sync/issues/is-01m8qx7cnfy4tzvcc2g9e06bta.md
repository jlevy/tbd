---
type: is
id: is-01m8qx7cnfy4tzvcc2g9e06bta
title: "PR #332 F1: Reject malformed package publication timestamps"
kind: task
status: in_progress
priority: 3
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T04:18:52.718Z
updated_at: 2026-12-01T04:21:26.470Z
started_at: 2026-12-01T04:21:26.470Z
---
A malformed registry timestamp must fail the age check instead of being counted as verified. Cover exact fallback pin and malformed dates. Review F https://github.com/jlevy/tbd/pull/332#pullrequestreview-6125018275.
