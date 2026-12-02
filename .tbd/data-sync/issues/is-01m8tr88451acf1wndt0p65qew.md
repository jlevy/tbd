---
type: is
id: is-01m8tr88451acf1wndt0p65qew
title: Re-blocking paths other than review reject give no impact report
kind: bug
status: closed
priority: 2
version: 4
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels:
  - pr:354
dependencies: []
parent_id: is-01m8q32aemvqzc7z4kdbm5j6pd
hold: null
hold_until: null
review: null
created_at: 2026-12-02T06:49:41.253Z
updated_at: 2026-12-02T23:40:09.964Z
started_at: 2026-12-02T06:50:47.989Z
closed_at: 2026-12-02T23:40:09.964Z
close_reason: "Merged and verified on GitHub in PR #354 at 205f5380; reviewed head passed all seven checks."
resolution: null
duplicate_of: null
---
The at-risk dependents listing lives inline in review reject (cli/commands/review.ts:228-275, 302-306). tbd reopen (reopen.ts:138-150), tbd update --status open, and tbd update --review none all re-block dependents silently, so work that proceeded on a released outcome is never surfaced. The spec promises the report on reopen. Fix: extract the listing to a shared helper beside dependentsAtRisk and call it from every path that moves a bead from a released state back to blocking.
