---
type: is
id: is-01m96r7ac13jpddbwzsadva9xg
title: "Phase 1: Fix docs unfork --dry-run data loss, lock-free docs update --dry-run, and conflictFlagPending (A2, A4, A11)"
kind: bug
status: closed
priority: 0
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
hold: null
hold_until: null
review: null
created_at: 2026-12-06T22:40:03.964Z
updated_at: 2026-12-07T00:00:14.690Z
started_at: 2026-12-06T22:45:33.600Z
closed_at: 2026-12-07T00:00:14.690Z
close_reason: Implemented and verified in Phase 1 commit 6d54087e on feat/phase1-antigravity-runtime-ergonomics
resolution: null
duplicate_of: null
---
Wire global and subcommand --dry-run into DocsUnforkHandler lock-free before unforkDoc(), make DocsUpdateHandler lock-free under --dry-run, add conflictFlagPending (existing readable file required, preserving JSON state, decorating text only), emit explicit clearedConflicts in docs update, update fork-update.ts wording, and add tests.
