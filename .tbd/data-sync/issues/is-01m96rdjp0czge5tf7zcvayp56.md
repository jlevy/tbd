---
type: is
id: is-01m96rdjp0czge5tf7zcvayp56
title: "Phase 3: Implement tbd hook session-start, post-tool, and closing-check JSON adapters (A5)"
kind: feature
status: in_progress
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies:
  - type: blocks
    target: is-01m96rea0nbc6f6z93ypa3qhfc
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
hold: null
hold_until: null
created_at: 2026-12-06T22:43:29.086Z
updated_at: 2026-12-07T01:55:22.051Z
started_at: 2026-12-07T01:55:22.012Z
---
Implement tbd hook session-start (--format=claude|codex|antigravity|gemini-cli), tbd hook post-tool (--format=antigravity passive observer returning {} and tracking per-conversation pending push state cleared on tbd sync), and tbd hook closing-check (Antigravity Stop and Gemini CLI AfterTool) reusing git-push-detector.ts.
