---
type: is
id: is-01m8yn5vde5xnkg4mfbh1pymn8
title: Activate f09 explicitly per repository in a single release
kind: feature
status: in_progress
priority: 1
version: 6
spec_path: docs/project/specs/active/plan-2026-12-03-f09-repository-activation.md
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9ycdzwz6gc12qpbb410z
hold: null
hold_until: null
created_at: 2026-12-03T19:12:54.701Z
updated_at: 2026-12-03T19:57:59.702Z
started_at: 2026-12-03T19:15:03.682Z
---
Retain f08 for ordinary setup and legacy repositories. Offer a deliberate per-repository f09 activation in the same release as reader support, with clear upgrade recovery for people, agents and CI, no rewrite of existing beads, and a plan for additive future kinds and capability-affecting changes.

## Notes

Draft PR #373 is layer 8 in stack #368. Astra approved exact head c07e28f8fe099feb3b4f00a535a66109a27e221d and all hosted release checks passed (run 47188535579). Packed v0.12.1 refused the committed activation; v0.13.0 created a decision and preserved the existing f08 bead bytes. Tracking stays open through landing.
