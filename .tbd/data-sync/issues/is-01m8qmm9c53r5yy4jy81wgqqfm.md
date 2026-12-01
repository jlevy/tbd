---
type: is
id: is-01m8qmm9c53r5yy4jy81wgqqfm
title: Retry lock recovery when another waiter seals the stale generation
kind: bug
status: in_progress
priority: 1
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8qm7y8rw4sx4hca2yqcgpad
hold: null
hold_until: null
created_at: 2026-12-01T01:48:38.142Z
updated_at: 2026-12-01T01:48:41.376Z
started_at: 2026-12-01T01:48:41.374Z
---
Main CI 46555149454 exposed EISDIR from readBoundedOwnerRecord while serializing waiters recovering the same dead generation. Fix the actual stale-lock recovery race and keep fail-closed owner validation. Add a deterministic regression and confirm focused lock/session suites before deciding release intake.
