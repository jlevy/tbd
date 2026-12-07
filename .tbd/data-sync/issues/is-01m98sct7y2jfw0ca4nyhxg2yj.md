---
type: is
id: is-01m98sct7y2jfw0ca4nyhxg2yj
title: Gemini CLI closing hook treats a failed push as successful
kind: bug
status: in_progress
priority: 2
version: 5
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
review: pending
review_changed_at: 2026-12-07T18:46:50.481Z
created_at: 2026-12-07T17:39:01.492Z
updated_at: 2026-12-07T18:46:50.481Z
started_at: 2026-12-07T17:45:23.350Z
---
Release review at 24badcc7. A generated AfterTool launcher invoked with tool_response.error returned additionalContext for a failed git push. The failure helper checks Antigravity-shaped fields and never checks Gemini CLI’s documented tool_response.error. Cover the real wire format and keep the successful push reminder. See hook.ts lines 157-171 and 302-322, and https://geminicli.com/docs/hooks/reference/#aftertool.
