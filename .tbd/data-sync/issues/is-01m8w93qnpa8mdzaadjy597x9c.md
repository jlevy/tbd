---
type: is
id: is-01m8w93qnpa8mdzaadjy597x9c
title: "PR #355 A12: board's copyable tbd list command does not quote the kind"
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
created_at: 2026-12-02T21:03:33.558Z
updated_at: 2026-12-02T21:03:33.558Z
---
Low. issue-query.ts ~210 and ~238 interpolate kind unquoted; kind 'needs review' yields tbd list --type needs review with exact: true. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6158476589 (PR #355).
