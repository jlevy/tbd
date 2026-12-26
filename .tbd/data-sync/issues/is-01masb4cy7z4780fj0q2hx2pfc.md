---
type: is
id: is-01masb4cy7z4780fj0q2hx2pfc
title: "PR #391 C1: Bidirectional sync runs outbound provider writes before writeBead rejects oversized inbound description"
kind: bug
status: closed
priority: 2
version: 3
delegate: antigravity-7e4cf3cf@spud10.local
labels: []
dependencies: []
parent_id: is-01masb3zk2phww4hb77hwg5gk0
hold: null
hold_until: null
review: null
created_at: 2026-12-26T14:12:32.838Z
updated_at: 2026-12-26T14:56:45.557Z
started_at: 2026-12-26T14:12:51.128Z
closed_at: 2026-12-26T14:56:45.557Z
close_reason: Fixed in db4444ce8fabee4f2819729a5057908a7d8bfbf3, verified by local tests and green GitHub CI run 51962927934, disposition posted at https://github.com/jlevy/tbd/pull/391#issuecomment-8095914113
resolution: null
duplicate_of: null
---
PR #391 Review C (https://github.com/jlevy/tbd/pull/391#pullrequestreview-6514924202) C1 [Medium]: packages/tbd/src/integrations/core/sync-engine.ts:1615-1755 (with packages/tbd/src/cli/lib/integration-runner.ts:584-604). Add pre-write validation callback before conflict archiving, journaling, and provider writes.
