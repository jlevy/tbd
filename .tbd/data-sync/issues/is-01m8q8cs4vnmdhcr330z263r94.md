---
type: is
id: is-01m8q8cs4vnmdhcr330z263r94
title: Bind decision approval to the exact answer across writes and sync
kind: task
status: closed
priority: 1
version: 4
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9er8kpg3ez1gj6171kfd
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
hold: null
hold_until: null
review: null
created_at: 2026-11-30T22:14:49.240Z
updated_at: 2026-12-03T00:12:16.938Z
started_at: 2026-12-02T18:47:49.893Z
closed_at: 2026-12-03T00:12:16.938Z
close_reason: "Implemented and reviewed in GitHub stack #360; PRs #354, #355, #357, and #358 merged with passing exact-head checks."
resolution: null
duplicate_of: null
---
Phase 2 activation gate from PR #347 design review. Require a nonblank answer for provisional or completed release, persist who authorized the specific answer, and preserve that association in CLI and file edits, competing replicas, and tracker pulls. Unresolved competing answers or unverified external moves must keep dependent work blocked. Test duplicate redirect and retained approval provenance after claim release.
