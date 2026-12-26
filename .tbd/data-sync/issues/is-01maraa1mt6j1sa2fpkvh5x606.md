---
type: is
id: is-01maraa1mt6j1sa2fpkvh5x606
title: "PR #391 B6: tbd attic restore writes reverse attic entry before validating serialized 8 MiB ceiling"
kind: bug
status: closed
priority: 2
version: 3
delegate: antigravity-70456be8@spud10.local
labels: []
dependencies: []
parent_id: is-01mara7ebqbh8r2rp1nv2c53cy
hold: null
hold_until: null
review: null
created_at: 2026-12-26T04:38:54.873Z
updated_at: 2026-12-26T05:29:34.431Z
started_at: 2026-12-26T04:44:25.938Z
closed_at: 2026-12-26T05:29:34.431Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: Medium. Review B: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512363677. Files: packages/tbd/src/cli/commands/attic.ts:311-346
