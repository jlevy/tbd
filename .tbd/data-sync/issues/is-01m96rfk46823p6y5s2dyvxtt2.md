---
type: is
id: is-01m96rfk46823p6y5s2dyvxtt2
title: "Phase 3: Add default antigravity and opt-in gemini surfaces, uninstall ownership rules, and multi-surface parity (A5)"
kind: feature
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
hold: null
hold_until: null
review: null
created_at: 2026-12-06T22:44:35.075Z
updated_at: 2026-12-07T02:44:31.476Z
started_at: 2026-12-07T01:55:22.097Z
closed_at: 2026-12-07T02:44:31.476Z
close_reason: Implemented and verified Phase 3 on feat/phase3-antigravity-gemini-surfaces (commit 73db0e33)
resolution: null
duplicate_of: null
---
Add antigravity (.agents/hooks.json with SessionStart, PostToolUse, Stop) to default --surfaces=all once mixed-version proof passes, add opt-in gemini (.gemini/settings.json SessionStart + AfterTool, no PreCompress, string/array context.fileName merge), bump AGENT_INTEGRATION_FORMAT to f102 if needed, implement explicit shared-settings ownership rules in uninstall.ts, and update prime/status/doctor/README/help.
