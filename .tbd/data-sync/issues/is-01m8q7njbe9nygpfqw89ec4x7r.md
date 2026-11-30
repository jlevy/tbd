---
type: is
id: is-01m8q7njbe9nygpfqw89ec4x7r
title: "PR #347 C4: A one-bead rejection reads unbounded unrelated files while holding the writer lock"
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
created_at: 2026-11-30T22:02:08.615Z
updated_at: 2026-11-30T23:56:34.421Z
started_at: 2026-11-30T22:05:41.833Z
closed_at: 2026-11-30T23:56:34.421Z
close_reason: "Fixed on PR #347 at bb57534a. The GitHub dispositions record the individual fix commits and verification, and the closing Astra review cleared this head. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122628033"
resolution: null
duplicate_of: null
---
Medium. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6121323371. packages/tbd/src/cli/commands/review.ts, packages/tbd/src/file/storage.ts
