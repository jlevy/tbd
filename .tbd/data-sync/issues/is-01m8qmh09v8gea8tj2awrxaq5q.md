---
type: is
id: is-01m8qmh09v8gea8tj2awrxaq5q
title: Decide the scope of the first-party package cool-off exemption
kind: task
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T01:46:50.554Z
updated_at: 2026-12-01T03:32:55.566Z
started_at: 2026-12-01T03:32:55.566Z
---
PR #340 proposes exempting a first-party package and its third-party transitive dependencies from the 14-day cool-off. A package/version exclusion can also apply to a direct third-party dependency shared with the transitive graph. Decide whether the policy should cover only first-party packages, allow approved third-party exceptions, or explicitly allow the wider effect. Existing rules apply to the v0.12.0 candidate. See https://github.com/jlevy/tbd/pull/340 and follow-up tbd-xg7y.
