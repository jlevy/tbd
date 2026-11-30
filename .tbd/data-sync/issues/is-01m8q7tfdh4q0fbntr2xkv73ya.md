---
type: is
id: is-01m8q7tfdh4q0fbntr2xkv73ya
title: "PR #347 B1: Concurrent acceptance and rejection can publish the wrong outcome or the losing approval reason"
kind: bug
status: closed
priority: 1
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q7c0mvezxjpv910p1nwbre
hold: null
hold_until: null
review: null
created_at: 2026-11-30T22:04:49.453Z
updated_at: 2026-11-30T23:56:34.429Z
started_at: 2026-11-30T22:05:41.879Z
closed_at: 2026-11-30T23:56:34.429Z
close_reason: "Fixed on PR #347 at bb57534a. The GitHub dispositions record the individual fix commits and verification, and the closing Astra review cleared this head. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122628033"
resolution: null
duplicate_of: null
---
High. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6121357627. packages/tbd/src/cli/commands/review.ts, packages/tbd/src/file/git.ts
