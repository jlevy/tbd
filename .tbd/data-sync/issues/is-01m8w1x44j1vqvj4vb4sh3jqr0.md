---
type: is
id: is-01m8w1x44j1vqvj4vb4sh3jqr0
title: "PR #354 B9: an unreadable canonical bead silently suppresses the advisory report"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
created_at: 2026-12-02T18:57:36.914Z
updated_at: 2026-12-02T18:57:36.914Z
---
Low. review-impact.ts swallows the read error in loadDuplicateChains; reopen D reports neither at_risk nor at_risk_unreadable. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
