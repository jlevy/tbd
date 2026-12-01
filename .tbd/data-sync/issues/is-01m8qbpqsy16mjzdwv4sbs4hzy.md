---
type: is
id: is-01m8qbpqsy16mjzdwv4sbs4hzy
title: "PR #348 C4: `packages/tbd/src/file/doc-cache.ts:192`. On the first stale-cache `docs list --json`, stdout held valid JSON but stderr started with plain text `Warning:`. Explicit `doc"
kind: bug
status: closed
priority: 2
version: 3
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:41.277Z
updated_at: 2026-12-01T00:08:12.936Z
started_at: 2026-11-30T23:12:41.893Z
closed_at: 2026-12-01T00:08:12.936Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
C4 (Low), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122207467

`packages/tbd/src/file/doc-cache.ts:192`. On the first stale-cache `docs list --json`, stdout held valid JSON but stderr started with plain text `Warning:`. Explicit `docs sync --dry-run --json` emitted the same warning as a JSON object. A consumer parsing the documented JSON diagnostics fails only when the cache refreshes implicitly. **Fix:** Deliver the warning through the command’s output manager, preserving quiet mode and the existing one-warning-per-refresh behavior. Parse both streams in the JSON test. [CLI output contract](https://github.com/jlevy/tbd/blob/e22d0f098141aad438e58a08bbba1590b2c2586e/docs/project/architecture/current/arch-cli-interface-design-system.md#mode-flags)
