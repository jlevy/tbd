---
type: is
id: is-01m8qm7y8rw4sx4hca2yqcgpad
title: Prepare and validate the get-tbd v0.12.0 release candidate
kind: task
status: in_progress
priority: 1
version: 5
delegate: codex@spud10
labels: []
dependencies: []
child_order_hints:
  - is-01m8qm9gd60zbxjjqgdmnke6ar
  - is-01m8qmm9c53r5yy4jy81wgqqfm
hold: null
hold_until: null
created_at: 2026-12-01T01:41:53.558Z
updated_at: 2026-12-01T02:06:04.345Z
started_at: 2026-12-01T01:41:54.158Z
---
Refresh release PR #341 on main after the reviewed Phase 1 implementation in PR #347 and the doc-cache fix in PR #348. Review and explicitly triage remaining PRs and real release-blocking regressions. Update release notes and prove the packed upgrade gates for the candidate. PR: https://github.com/jlevy/tbd/pull/341. Integrated main: db7c2f9359cd3dd5df8f1302f62452d830cd78be.

## Notes

Include #347, #348, and the reviewed fixes from #349 and #345. #349 addresses the reproducible lock recovery CI failure on main. #345 completes the named Linear issue read workflow in #344. Resolve both before freezing package and downstream evidence.

Defer #332 while mixed-version hook setup duplicates handlers and the fallback can be unavailable inside the cool-off window. Follow-ups tbd-s6ff and tbd-2i2b remain open. Treat #340 as a separate supply-chain policy decision in tbd-zo2l. Keep #21 in its design track. The broader Linear key/URL presentation in #343 remains a separate UX follow-up. The reported concurrent-fetch lag and workaround are tracked in tbd-h3ou.
