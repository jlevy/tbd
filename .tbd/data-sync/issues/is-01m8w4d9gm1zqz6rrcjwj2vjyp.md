---
type: is
id: is-01m8w4d9gm1zqz6rrcjwj2vjyp
title: "PR #355 B6: f09 introduced version 0.13.0 is a guess nothing checks"
kind: bug
status: closed
priority: 3
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
review: null
created_at: 2026-12-02T19:41:23.860Z
updated_at: 2026-12-02T19:46:54.424Z
closed_at: 2026-12-02T19:46:54.423Z
close_reason: Deferred to Release B (tbd-m16t), which sets the real version and flips the target; recorded in its notes.
resolution: duplicate
duplicate_of: is-01m8tr9rmkzfva13vdc0btw8gn
---
Low. tbd-format.ts ~206; if Release A ships as 0.12.2, supportedFormatForVersion('0.12.2') returns f08. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
