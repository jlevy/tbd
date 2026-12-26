---
type: is
id: is-01mara9d9b001nn9e2xaesa1h0
title: "PR #391 B2: tbd import breaks all-or-nothing preflight on combined >8 MiB beads"
kind: bug
status: closed
priority: 1
version: 3
delegate: antigravity-70456be8@spud10.local
labels: []
dependencies: []
parent_id: is-01mara7ebqbh8r2rp1nv2c53cy
hold: null
hold_until: null
review: null
created_at: 2026-12-26T04:38:34.026Z
updated_at: 2026-12-26T05:29:34.411Z
started_at: 2026-12-26T04:44:25.499Z
closed_at: 2026-12-26T05:29:34.411Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: High. Review B: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512363677. Files: packages/tbd/src/cli/commands/import.ts:764-815
