---
type: is
id: is-01m8w1x2jndhav4pd9m2rjj37a
title: "PR #354 B8: loadDuplicateChains can loop forever on a mismatched file id"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
created_at: 2026-12-02T18:57:35.317Z
updated_at: 2026-12-02T18:57:35.317Z
---
Low. review-impact.ts checks known.has(next) but stores current.id; readIssue does not check the embedded id. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
