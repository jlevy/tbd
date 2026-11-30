---
type: is
id: is-01m8qag6va7jbd3b8jrbxgknhq
title: "PR #347 G1: Keep a deliberate review resolution over observed legacy replay"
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
created_at: 2026-11-30T22:51:38.712Z
updated_at: 2026-11-30T23:56:34.490Z
started_at: 2026-11-30T22:53:09.654Z
closed_at: 2026-11-30T23:56:34.490Z
close_reason: "Fixed on PR #347 at bb57534a. The GitHub dispositions record the individual fix commits and verification, and the closing Astra review cleared this head. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122628033"
resolution: null
duplicate_of: null
---
Astra review of ab5c0b13. An explicitly newer close or rerequest must survive replay from an unstamped legacy workspace record when even the entire legacy record predates the decision.
