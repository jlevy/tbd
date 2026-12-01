---
type: is
id: is-01m8qmm9c53r5yy4jy81wgqqfm
title: Retry lock recovery when another waiter seals the stale generation
kind: bug
status: closed
priority: 1
version: 4
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8qm7y8rw4sx4hca2yqcgpad
hold: null
hold_until: null
review: null
created_at: 2026-12-01T01:48:38.142Z
updated_at: 2026-12-01T02:19:22.090Z
started_at: 2026-12-01T01:48:41.374Z
closed_at: 2026-12-01T02:19:22.085Z
close_reason: "Merged PR #349 into main at 70a47905b6c015a12e0395e0e88471335c30c435 after commit d2ab5142 passed exact-head senior, correctness, security, and all seven CI checks. The regression reproduces the concurrent owner-layout race. https://github.com/jlevy/tbd/pull/349 https://github.com/jlevy/tbd/actions/runs/46557893780"
resolution: null
duplicate_of: null
---
Main CI 46555149454 exposed EISDIR from readBoundedOwnerRecord while serializing waiters recovering the same dead generation. Fix the actual stale-lock recovery race and keep fail-closed owner validation. Add a deterministic regression and confirm focused lock/session suites before deciding release intake.

## Notes

Fix PR #349 at d2ab5142. The deterministic owner-layout regression failed before the fix. 42 focused tests passed, plus 40 lock/permission tests under coverage. Senior, correctness and security reviews cleared the exact head. https://github.com/jlevy/tbd/pull/349
