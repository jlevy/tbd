---
type: is
id: is-01m8qag6va7jbd3b8jrbxgknhq
title: "PR #347 G1: Keep a deliberate review resolution over observed legacy replay"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q7c0mvezxjpv910p1nwbre
hold: null
hold_until: null
created_at: 2026-11-30T22:51:38.712Z
updated_at: 2026-11-30T22:53:09.658Z
started_at: 2026-11-30T22:53:09.654Z
---
Astra review of ab5c0b13. An explicitly newer close or rerequest must survive replay from an unstamped legacy workspace record when even the entire legacy record predates the decision.
