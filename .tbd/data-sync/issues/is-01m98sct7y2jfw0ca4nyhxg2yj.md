---
type: is
id: is-01m98sct7y2jfw0ca4nyhxg2yj
title: Gemini CLI closing hook treats a failed push as successful
kind: bug
status: closed
priority: 2
version: 6
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:46:49.135Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
review: null
review_changed_at: 2026-12-09T08:19:22.257Z
created_at: 2026-12-07T17:39:01.492Z
updated_at: 2026-12-09T08:19:22.257Z
started_at: 2026-12-07T17:45:23.350Z
closed_at: 2026-12-09T08:19:22.257Z
close_reason: "Landed on main via PR #383 merge commit 9991df4384c1881551c8f78ef0c2a135f2185d70 (reviewed by A/B/C, 11/11 CI green at run 48200338469)."
resolution: null
duplicate_of: null
---
Release review at 24badcc7. A generated AfterTool launcher invoked with tool_response.error returned additionalContext for a failed git push. The failure helper checks Antigravity-shaped fields and never checks Gemini CLI’s documented tool_response.error. Cover the real wire format and keep the successful push reminder. See hook.ts lines 157-171 and 302-322, and https://geminicli.com/docs/hooks/reference/#aftertool.
