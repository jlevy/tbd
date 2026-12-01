---
type: is
id: is-01m8qx7bhhh1xch84gfhfbj4ve
title: "PR #332 E1: Avoid empty elements in generated hook PATH"
kind: task
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T04:18:51.568Z
updated_at: 2026-12-01T04:21:26.449Z
started_at: 2026-12-01T04:21:26.448Z
---
Retain the selected runtime order and avoid implicit current-directory search when PATH is empty. Cover generated hooks and the shared gh installer. Review E https://github.com/jlevy/tbd/pull/332#pullrequestreview-6124953929.
