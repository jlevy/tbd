---
type: is
id: is-01m8w937npx53e9csejwzch051
title: "PR #355 A3: #354/#355 are an informal branch chain, not a linked GitHub stack"
kind: task
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@spud10.local
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
hold: null
hold_until: null
review: null
created_at: 2026-12-02T21:03:17.174Z
updated_at: 2026-12-02T23:00:10.692Z
started_at: 2026-12-02T22:58:09.688Z
closed_at: 2026-12-02T23:00:10.691Z
close_reason: "Registered and verified formal GitHub stack #360 with PRs #354, #355, #357, and #358."
resolution: null
duplicate_of: null
---
High. gh api repos/jlevy/tbd/stacks?pull_request=355 and =354 return []. gh stack link needs GraphQL, which this session's proxy blocks; the repository owner must run gh stack link 354 355 357 from a machine with GraphQL access. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6158476589 (PR #355).
