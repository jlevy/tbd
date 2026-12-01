---
type: is
id: is-01m8qm9gd60zbxjjqgdmnke6ar
title: Report the local bead for every successful named Linear import
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8qm7y8rw4sx4hca2yqcgpad
hold: null
hold_until: null
created_at: 2026-12-01T01:42:44.901Z
updated_at: 2026-12-01T01:42:45.468Z
started_at: 2026-12-01T01:42:45.467Z
---
PR #345 teaches agents to import a named Linear key or URL and then read the bead. The CLI must emit a stable bead ID for both new imports and already-linked issues, without provider writes or misleading output on dry-runs or failed/ambiguous matches. Completes issue #344 item 4. The wider derived URL and staleness UX in #343 is independent.
