---
type: is
id: is-01m8yn5vde5xnkg4mfbh1pymn8
title: Activate f09 explicitly per repository in a single release
kind: feature
status: in_progress
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-12-03-f09-repository-activation.md
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9ycdzwz6gc12qpbb410z
hold: null
hold_until: null
created_at: 2026-12-03T19:12:54.701Z
updated_at: 2026-12-03T19:28:09.534Z
started_at: 2026-12-03T19:15:03.682Z
---
Retain f08 for ordinary setup and legacy repositories. Offer a deliberate per-repository f09 activation in the same release as reader support, with clear upgrade recovery for people, agents and CI, no rewrite of existing beads, and a plan for additive future kinds and capability-affecting changes.

## Notes

Implementation in draft PR #373, the eighth layer of release stack #368. Packed compatibility proof exercises published get-tbd v0.12.1 and the v0.13.0 candidate. Awaiting exact-head review and hosted checks.
