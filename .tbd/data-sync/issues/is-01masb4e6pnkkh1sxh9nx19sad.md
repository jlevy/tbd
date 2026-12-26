---
type: is
id: is-01masb4e6pnkkh1sxh9nx19sad
title: "PR #391 C4: integration link --take remote rejects unchanged grandfathered description when another field differs"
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
created_at: 2026-12-26T14:12:34.133Z
updated_at: 2026-12-26T14:56:45.575Z
started_at: 2026-12-26T14:12:55.621Z
closed_at: 2026-12-26T14:56:45.575Z
close_reason: Fixed in db4444ce8fabee4f2819729a5057908a7d8bfbf3, verified by local tests and green GitHub CI run 51962927934, disposition posted at https://github.com/jlevy/tbd/pull/391#issuecomment-8095914113
resolution: null
duplicate_of: null
---
PR #391 Review C (https://github.com/jlevy/tbd/pull/391#pullrequestreview-6514924202) C4 [Suggestion]: packages/tbd/src/cli/commands/integration.ts:773-779. Guard remote.description validation on descriptionHash(remote.description) !== descriptionHash(stored.description ?? null).
