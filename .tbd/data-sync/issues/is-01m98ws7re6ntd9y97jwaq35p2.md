---
type: is
id: is-01m98ws7re6ntd9y97jwaq35p2
title: Smoke-test tbd 0.14.0 in the Antigravity desktop app
kind: task
status: in_progress
priority: 1
version: 4
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:38:21.244Z
delegate: codex@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
created_at: 2026-12-07T18:38:14.282Z
updated_at: 2026-12-07T18:41:44.325Z
started_at: 2026-12-07T18:41:44.319Z
---
Use an isolated disposable repository and a signed-in Antigravity desktop workspace. Confirm the installed hooks load, SessionStart provides tbd context, a scratch Git push schedules a reminder that appears on the first fully idle Stop, and successful tbd sync suppresses the reminder. The generated hooks already passed documented event fixtures. The desktop automation sandbox cannot open this chat's symlinked workspace, and shell accessibility is unavailable.
