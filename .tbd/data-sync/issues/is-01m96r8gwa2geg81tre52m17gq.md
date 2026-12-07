---
type: is
id: is-01m96r8gwa2geg81tre52m17gq
title: "Phase 1: Fix Antigravity/Gemini harness detection, conversation-scoped identity, and whoami --ensure-id (A3)"
kind: bug
status: closed
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies:
  - type: blocks
    target: is-01m96rcptg172p3enjf0769rc5
  - type: blocks
    target: is-01m96rdjp0czge5tf7zcvayp56
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
hold: null
hold_until: null
review: null
created_at: 2026-12-06T22:40:43.371Z
updated_at: 2026-12-07T00:00:14.777Z
started_at: 2026-12-06T22:45:33.684Z
closed_at: 2026-12-07T00:00:14.777Z
close_reason: Implemented and verified in Phase 1 commit 6d54087e on feat/phase1-antigravity-runtime-ergonomics
resolution: null
duplicate_of: null
---
Add antigravity to detectHarness(), remove GEMINI_API_KEY false positive, add GEMINI_MODEL to detectModel(), derive deterministic antigravity-<8hex>@<host> from ANTIGRAVITY_CONVERSATION_ID bypassing shared state.yml, guard cross-harness state.yml mismatches, and update whoami --ensure-id.
