---
type: is
id: is-01m8tr9er8kpg3ez1gj6171kfd
title: "Decision surfaces: tbd decide, --answer flags, show, list, stats, prime, doctor, web"
kind: task
status: closed
priority: 2
version: 4
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9qewexdevxc6vrqrq21n
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
hold: null
hold_until: null
review: null
created_at: 2026-12-02T06:50:20.808Z
updated_at: 2026-12-03T00:12:16.994Z
started_at: 2026-12-02T20:30:46.963Z
closed_at: 2026-12-03T00:12:16.994Z
close_reason: "Implemented and reviewed in GitHub stack #360; PRs #354, #355, #357, and #358 merged with passing exact-head checks."
resolution: null
duplicate_of: null
---
Stack layer 4. tbd decide <id> --answer ... [--propose|--tentative] as a thin wrapper over the shared transition; --answer on update, review request and close; one decisionState(issue) helper (unanswered, proposed, tentative, decided, moot, duplicate) used by show, list and stats; tbd list --type decision; decisions-awaiting-answer count in stats and prime; a doctor check for a released state whose approval does not match the answer; web shows the answer inline on decision rows. Deferred from this layer: web state badges, blocked-by-decision naming, the ready footer.
