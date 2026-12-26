---
type: is
id: is-01masb4dbc98qzbdn1s2gyh2g3
title: "PR #391 C2: Plain tbd import runs validateBeadsSerializedSizes twice and skips merge dry-run size interaction"
kind: bug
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
created_at: 2026-12-26T14:12:33.259Z
updated_at: 2026-12-26T14:56:45.565Z
started_at: 2026-12-26T14:12:52.638Z
closed_at: 2026-12-26T14:56:45.565Z
close_reason: Fixed in db4444ce8fabee4f2819729a5057908a7d8bfbf3, verified by local tests and green GitHub CI run 51962927934, disposition posted at https://github.com/jlevy/tbd/pull/391#issuecomment-8095914113
resolution: null
duplicate_of: null
---
PR #391 Review C (https://github.com/jlevy/tbd/pull/391#pullrequestreview-6514924202) C2 [Low]: packages/tbd/src/cli/commands/import.ts:169, 731-741, 835. Return collected warnings from readBeadsImportFile, skip duplicate validation when source === undefined, and preflight merge --dry-run against existing issues.
