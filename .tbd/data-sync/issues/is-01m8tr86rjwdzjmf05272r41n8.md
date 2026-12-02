---
type: is
id: is-01m8tr86rjwdzjmf05272r41n8
title: Closing as duplicate or canceled releases dependents with no outcome
kind: bug
status: closed
priority: 1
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
created_at: 2026-12-02T06:49:39.858Z
updated_at: 2026-12-02T23:40:09.956Z
started_at: 2026-12-02T06:50:46.708Z
closed_at: 2026-12-02T23:40:09.956Z
close_reason: "Merged and verified on GitHub in PR #354 at 205f5380; reviewed head passed all seven checks."
resolution: null
duplicate_of: null
---
blockerReleases returns true for any closed blocker regardless of resolution (lib/issue-selection.ts:63-65), and close.ts:176-181 redirects no dependency edges. So closing a bead as duplicate releases every bead it blocked, even though the question it tracked was never answered; the spec's stated test expectation that a duplicate's former consumers stay blocked by the canonical bead has no mechanism behind it. Fix: tbd close --as duplicate copies the closed bead's outgoing blocks edges onto the --duplicate-of target before closing. dependencies is union-merged (file/git.ts:501), so the redirect survives concurrent replicas. Canceled is left releasing deliberately, but print the released dependents so the operator sees the consequence.
