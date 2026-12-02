---
type: is
id: is-01m8wcn15yjtbh0kc55a2t9qf3
title: "PR #357 A4: refusal messages omit the bead ID and name flags missing in this layer"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wcmwzsbqdhc176892a578m
created_at: 2026-12-02T22:05:26.078Z
updated_at: 2026-12-02T22:05:26.078Z
---
review request and close refusals say 'set one with --answer' though neither has --answer at layer 3; bulk update refusal names no bead; refuseApprovedAnswerChange and the per-ID refusal omit the display ID. Prefix every refusal with the display ID and name a working command.
