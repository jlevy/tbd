---
type: is
id: is-01m8w93v35ehfpepkq6gphfbv8
title: "PR #355 A15: fallback pin rule never lowers, so an unreadable old pin is kept"
kind: bug
status: closed
priority: 3
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
review: null
created_at: 2026-12-02T21:03:37.061Z
updated_at: 2026-12-02T22:23:58.258Z
closed_at: 2026-12-02T22:23:58.258Z
close_reason: Fixed in 58dd3ef (jlevy/tbd#355 review A dispositions); CI green
resolution: null
duplicate_of: null
---
Low. config.ts ~133-141: an f09 repo pinned to 0.11.0 keeps 0.11.0 on Release A setup; doctor warns and suggests setup --auto, which changes nothing. Rule should keep a pin that can read the format, not merely never lower. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6158476589 (PR #355).
