---
type: is
id: is-01mara8a6cwn0y9db43xdw10m4
title: "PR #391 A7: Whole-file 8 MiB ceiling disagrees with max_body_bytes and diverges on dry-run"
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
created_at: 2026-12-26T04:37:58.091Z
updated_at: 2026-12-26T05:29:34.381Z
started_at: 2026-12-26T04:44:24.992Z
closed_at: 2026-12-26T05:29:34.381Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: Medium. Review A: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512297922. Files: packages/tbd/src/lib/schemas.ts:1153-1158, create.ts, update.ts, storage.ts
