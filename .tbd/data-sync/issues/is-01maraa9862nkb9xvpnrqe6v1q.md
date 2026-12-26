---
type: is
id: is-01maraa9862nkb9xvpnrqe6v1q
title: "PR #391 B9: config set limits.body_warn_bytes -0 serializes -0 and prints unnormalized values"
kind: bug
status: closed
priority: 3
version: 3
delegate: antigravity-70456be8@spud10.local
labels: []
dependencies: []
parent_id: is-01mara7ebqbh8r2rp1nv2c53cy
hold: null
hold_until: null
review: null
created_at: 2026-12-26T04:39:02.657Z
updated_at: 2026-12-26T05:29:34.447Z
started_at: 2026-12-26T04:44:26.132Z
closed_at: 2026-12-26T05:29:34.447Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: Low. Review B: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512363677. Files: packages/tbd/src/cli/commands/config.ts:84-133
