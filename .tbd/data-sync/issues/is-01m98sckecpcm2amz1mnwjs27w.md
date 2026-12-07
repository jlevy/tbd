---
type: is
id: is-01m98sckecpcm2amz1mnwjs27w
title: Antigravity can lose a closing reminder after a push and failed sync
kind: bug
status: in_progress
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:46:47.780Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
review: pending
review_changed_at: 2026-12-07T18:46:50.472Z
created_at: 2026-12-07T17:38:54.538Z
updated_at: 2026-12-07T18:46:50.472Z
started_at: 2026-12-07T17:45:19.301Z
---
Release review at 24badcc7. The Antigravity PostToolUse handler gates the entire compound shell command on the final tool error, and the parser assumes a textually later tbd sync completed. A successful git push followed by a failing sync loses the reminder both with an overall error and when the failure is masked by a shell fallback. The generated launcher fixture returned no continuation after git push && tbd sync || true. Preserve pending pushes when sync success cannot be established. Add fixtures for a push that succeeds before a failing sync, an overall failure, and a masked failure. See hook.ts lines 226-242 and git-push-detector.ts lines 354-365.
