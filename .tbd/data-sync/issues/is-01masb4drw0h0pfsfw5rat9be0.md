---
type: is
id: is-01masb4drw0h0pfsfw5rat9be0
title: "PR #391 C3: Deduplicate field-application logic between preflight candidate and persistence in update.ts"
kind: task
status: closed
priority: 3
version: 3
delegate: antigravity-7e4cf3cf@spud10.local
labels: []
dependencies: []
parent_id: is-01masb3zk2phww4hb77hwg5gk0
hold: null
hold_until: null
review: null
created_at: 2026-12-26T14:12:33.691Z
updated_at: 2026-12-26T14:56:45.569Z
started_at: 2026-12-26T14:12:54.099Z
closed_at: 2026-12-26T14:56:45.569Z
close_reason: Fixed in db4444ce8fabee4f2819729a5057908a7d8bfbf3, verified by local tests and green GitHub CI run 51962927934, disposition posted at https://github.com/jlevy/tbd/pull/391#issuecomment-8095914113
resolution: null
duplicate_of: null
---
PR #391 Review C (https://github.com/jlevy/tbd/pull/391#pullrequestreview-6514924202) C3 [Low]: packages/tbd/src/cli/commands/update.ts:416-475 vs 489-624. Extract single applySingleUpdates helper shared by preflight and persistence.
