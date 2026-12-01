---
type: is
id: is-01m8qm9gd60zbxjjqgdmnke6ar
title: Report the local bead for every successful named Linear import
kind: bug
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8qm7y8rw4sx4hca2yqcgpad
hold: null
hold_until: null
review: null
created_at: 2026-12-01T01:42:44.901Z
updated_at: 2026-12-01T02:25:08.998Z
started_at: 2026-12-01T01:42:45.467Z
closed_at: 2026-12-01T02:25:08.997Z
close_reason: "Merged PR #345 into main at 03d32742cffe20ee84b970912c216bd2126195f0 after exact-head senior, correctness, security and all seven CI checks passed on d30ffc79. The named import now prints its usable bead ID for new and existing links. https://github.com/jlevy/tbd/pull/345 https://github.com/jlevy/tbd/actions/runs/46558101632"
resolution: null
duplicate_of: null
---
PR #345 teaches agents to import a named Linear key or URL and then read the bead. The CLI must emit a stable bead ID for both new imports and already-linked issues, without provider writes or misleading output on dry-runs or failed/ambiguous matches. Completes issue #344 item 4. The wider derived URL and staleness UX in #343 is independent.

## Notes

Fix on PR #345 at d30ffc79. The report names the local bead after a new import and when a named issue is already linked. The 108 focused engine/CLI tests passed. Senior review published and dedicated reviews in progress. https://github.com/jlevy/tbd/pull/345
