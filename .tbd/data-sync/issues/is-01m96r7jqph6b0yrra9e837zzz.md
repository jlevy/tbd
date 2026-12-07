---
type: is
id: is-01m96r7jqph6b0yrra9e837zzz
title: "Phase 1: Add sandbox-aware EPERM diagnostics for shared git common-dir locks (A2)"
kind: task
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
created_at: 2026-12-06T22:40:12.532Z
updated_at: 2026-12-07T00:00:14.754Z
started_at: 2026-12-06T22:45:33.654Z
closed_at: 2026-12-07T00:00:14.754Z
close_reason: Implemented and verified in Phase 1 commit 6d54087e on feat/phase1-antigravity-runtime-ergonomics
resolution: null
duplicate_of: null
---
Update doctor.ts (preserving intentional lock probe) and common-dir-layout.ts so EPERM on /tbd/locks when workspace is writable or ANTIGRAVITY_AGENT is set lists agent sandboxing as one likely cause alongside OS permissions/ACLs.
