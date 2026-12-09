---
type: is
id: is-01m98scnnvnw4azm9t3vh5qt85
title: Antigravity Stop consumes the closing reminder while background work is active
kind: bug
status: closed
priority: 2
version: 6
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:46:48.230Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
review: null
review_changed_at: 2026-12-09T08:19:22.246Z
created_at: 2026-12-07T17:38:56.826Z
updated_at: 2026-12-09T08:19:22.246Z
started_at: 2026-12-07T17:45:20.692Z
closed_at: 2026-12-09T08:19:22.246Z
close_reason: "Landed on main via PR #383 merge commit 9991df4384c1881551c8f78ef0c2a135f2185d70 (reviewed by A/B/C, 11/11 CI green at run 48200338469)."
resolution: null
duplicate_of: null
---
Release review at 24badcc7. With a pending push, a documented Stop event with fullyIdle=false and continuationActive=false returned decision=continue and consumed the pending record. A background sync can still be running, and the later idle event has no record. Check fullyIdle before consuming and keep the record for the next idle event. Add a regression test for both events. See hook.ts lines 269-296 and https://antigravity.google/docs/hooks/#stop.
