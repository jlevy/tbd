---
type: is
id: is-01m8qve6jcytpch4jsrs93qz19
title: "PR #21 D1: Share the journal lookup for unbound plans across linked worktrees"
kind: task
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T03:47:38.699Z
updated_at: 2026-12-01T04:13:55.036Z
started_at: 2026-12-01T04:13:46.926Z
closed_at: 2026-12-01T04:13:55.036Z
close_reason: "PR #21 merged as 6e291e3a after three review rounds, all A/B/C/D dispositions and exact CI run 46571474982. The design defines interruption recovery, annotation inventory reconciliation, and shared reservation lookup across linked worktrees. Verified as a design proposal with explicit implementation acceptance gates."
resolution: null
duplicate_of: null
---
The design must reserve the repository-relative source identity before allocating IDs and detect an early unbound import journal even from a second linked worktree. Preserve canonical-path write permission. Add the exact fault-injection and second-worktree recovery case. Review D https://github.com/jlevy/tbd/pull/21#pullrequestreview-6124782304.
