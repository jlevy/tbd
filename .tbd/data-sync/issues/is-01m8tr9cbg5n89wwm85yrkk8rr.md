---
type: is
id: is-01m8tr9cbg5n89wwm85yrkk8rr
title: Add the decision kind with answer and approval fields
kind: task
status: closed
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9er8kpg3ez1gj6171kfd
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
child_order_hints:
  - is-01m8wa85pmcnj9jghfbbkgry8z
hold: null
hold_until: null
review: null
created_at: 2026-12-02T06:50:18.352Z
updated_at: 2026-12-03T00:12:16.915Z
started_at: 2026-12-02T18:47:48.355Z
closed_at: 2026-12-03T00:12:16.915Z
close_reason: "Implemented and reviewed in GitHub stack #360; PRs #354, #355, #357, and #358 merged with passing exact-head checks."
resolution: null
duplicate_of: null
---
Stack layer 3, with tbd-bk8k. Add decision to KNOWN_KINDS and the trait table beside it (two traits read by name, never kind: ready, answerable; unknown kinds take the default row). Add answer (optional, length-capped string, last-writer-wins) and approval ({answer, by, at}, written only by releasing transitions) with entries in ISSUE_FIELD_ORDER, FIELD_STRATEGIES and lib/issue-changes.ts. Refuse to create or retype a bead as a decision unless the repository's active format is f09, since an f08 repository is read by clients that silently drop the bead.
