---
type: is
id: is-01m8q7tjpqqg8gryk048jthttn
title: "PR #347 B3: A missing short-ID mapping can lose the result after the mutation commits"
kind: bug
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q7c0mvezxjpv910p1nwbre
hold: null
hold_until: null
review: null
created_at: 2026-11-30T22:04:52.817Z
updated_at: 2026-11-30T23:56:34.441Z
started_at: 2026-11-30T22:05:42.022Z
closed_at: 2026-11-30T23:56:34.441Z
close_reason: "Fixed on PR #347 at bb57534a. The GitHub dispositions record the individual fix commits and verification, and the closing Astra review cleared this head. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122628033"
resolution: null
duplicate_of: null
---
Medium. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6121357627. packages/tbd/src/cli/commands/review.ts, packages/tbd/src/lib/ids.ts
