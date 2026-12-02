---
type: is
id: is-01m8w1wtv1g7fqa659nk9x581m
title: "PR #354 B2: impact walk stops at an open bead pending review"
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
created_at: 2026-12-02T18:57:27.393Z
updated_at: 2026-12-02T18:57:27.393Z
---
Medium, regression from the A11 fix. moved() counts only in_progress/closed; an open pending bead released its dependents. R blocks M (open, pending) blocks L: reject R lists nothing. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
