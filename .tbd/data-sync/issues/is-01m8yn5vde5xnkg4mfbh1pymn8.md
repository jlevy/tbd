---
type: is
id: is-01m8yn5vde5xnkg4mfbh1pymn8
title: Activate f09 explicitly per repository in a single release
kind: feature
status: closed
priority: 1
version: 8
spec_path: docs/project/specs/active/plan-2026-12-03-f09-repository-activation.md
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9ycdzwz6gc12qpbb410z
hold: null
hold_until: null
review: null
created_at: 2026-12-03T19:12:54.701Z
updated_at: 2026-12-04T03:16:51.702Z
started_at: 2026-12-03T19:15:03.682Z
closed_at: 2026-12-04T03:16:51.702Z
close_reason: Shipped in v0.13.0 at 521fc3b. Verified the public npm release and the matching GitHub Release.
resolution: null
duplicate_of: null
---
Retain f08 for ordinary setup and legacy repositories. Offer a deliberate per-repository f09 activation in the same release as reader support, with clear upgrade recovery for people, agents and CI, no rewrite of existing beads, and a plan for additive future kinds and capability-affecting changes.

## Notes

Merged via PR #373 and shipped in v0.13.0. Astra’s exact-head reviews, main CI run 47255784652, and release run 47257017854 passed. The packed test confirmed v0.12.1 refusal after activation and byte preservation. Repository activation remains a separate opt-in.
