---
type: is
id: is-01m98ws7re6ntd9y97jwaq35p2
title: Smoke-test tbd 0.14.0 in the Antigravity desktop app
kind: task
status: in_progress
priority: 1
version: 5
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
updated_at: 2026-12-07T18:41:59.491Z
started_at: 2026-12-07T18:41:44.319Z
---
Use an isolated disposable repository and a signed-in Antigravity desktop workspace. Confirm the installed hooks load, SessionStart provides tbd context, a scratch Git push schedules a reminder that appears on the first fully idle Stop, and successful tbd sync suppresses the reminder. The generated hooks already passed documented event fixtures. The desktop automation sandbox cannot open this chat's symlinked workspace, and shell accessibility is unavailable.

## Notes

Antigravity 2.38.0 is installed. Codex's desktop automation fails before launch because its writable workspace root is a symlink. macOS accessibility is also unavailable to the shell, so the installed app could not be driven from this session.

The disposable workspace /Volumes/spud-ext3/agent-scratch/tbd-release-review-01a2518e.4DpXaO/antigravity-desktop-smoke contains setup-generated hooks and an exact 0.14.0 tbd launcher at ./bin/tbd. Its origin is a local bare repository inside the fixture. Only the scratch hook settings prepend the candidate to PATH.

In a fresh Antigravity desktop conversation in that workspace, check that the tbd hook group is loaded. Confirm startup injects prime context. Exercise ./bin/tbd prime, guidelines, docs update --dry-run, docs unfork --dry-run, whoami, status, and doctor under the app's default sandbox. Then run git push --dry-run origin HEAD and verify one continuation on the first fully idle Stop. In a second conversation, run git push --dry-run origin HEAD followed by ./bin/tbd sync --issues and verify the resulting idle Stop does not continue.
