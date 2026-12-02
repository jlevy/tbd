---
type: is
id: is-01m8w4daxb585ap1hkpc79ctg3
title: "PR #355 B7: ready --type rejects a kind the board prints as an exact tbd ready command"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
created_at: 2026-12-02T19:41:25.291Z
updated_at: 2026-12-02T19:41:25.291Z
---
Low. ready.ts ~48 validates against the registry while list and the board accept any kind (issue-query.ts ~206-226). Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
