---
type: is
id: is-01m96rea0nbc6f6z93ypa3qhfc
title: "Phase 3: Implement hook launcher capability checks, safe JSON no-op fallback, and mixed-version proof (A5)"
kind: task
status: open
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
labels: []
dependencies:
  - type: blocks
    target: is-01m96rfk46823p6y5s2dyvxtt2
  - type: blocks
    target: is-01m96rfyvxg0nddxcc50xsbkdr
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
created_at: 2026-12-06T22:43:52.966Z
updated_at: 2026-12-06T22:44:47.086Z
---
Build capability/minimum-version checks and valid JSON {} fallback with actionable stderr in .agents/scripts/ and .gemini/ launchers for both local and tbd_fallback_version paths, and prove mixed-version behavior (v0.11.0/v0.13.0 and 14-day cool-off) gating default promotion of antigravity.
