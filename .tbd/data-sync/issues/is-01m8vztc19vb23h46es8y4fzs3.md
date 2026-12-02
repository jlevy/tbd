---
type: is
id: is-01m8vztc19vb23h46es8y4fzs3
title: "PR #354 A11: impact report over-reports through a still-blocking intermediate"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
created_at: 2026-12-02T18:21:09.544Z
updated_at: 2026-12-02T18:21:09.544Z
---
Low. issue-dependency-graph.ts:216-231 traverses through unstarted dependents; A closed blocks B open blocks C in progress; reopen A lists C. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
