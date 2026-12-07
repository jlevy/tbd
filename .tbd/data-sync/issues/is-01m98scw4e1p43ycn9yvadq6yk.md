---
type: is
id: is-01m98scw4e1p43ycn9yvadq6yk
title: Deliver tbd closing reminders to Claude Code and Codex via PostToolUse JSON
kind: bug
status: in_progress
priority: 2
version: 5
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:46:49.565Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
review: pending
review_changed_at: 2026-12-07T18:46:50.483Z
created_at: 2026-12-07T17:39:03.436Z
updated_at: 2026-12-07T18:46:50.483Z
started_at: 2026-12-07T17:45:24.674Z
---
Release review at 24badcc7. The generated Claude Code and Codex PostToolUse scripts exit 0 and emit only Markdown on git push. Current clients require hookSpecificOutput.additionalContext for model-visible, non-blocking PostToolUse feedback. Both published v0.13.0 and the candidate reproduced the same output. Preserve SessionStart behavior, add per-harness validation against actual clients, and keep feedback non-blocking. See setup.ts lines 950-1005, https://code.claude.com/docs/en/hooks#posttooluse-decision-control, and https://learn.chatgpt.com/docs/hooks#posttooluse.
