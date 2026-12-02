---
type: is
id: is-01m8w4d247a3kmvhwnpxp8e6pa
title: "PR #355 B1: Release A setup lowers the fallback pin in an f09 repository"
kind: bug
status: open
priority: 1
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
created_at: 2026-12-02T19:41:16.295Z
updated_at: 2026-12-02T19:41:16.295Z
---
High. setup.ts ~2374-2378 and config.ts ~127-148 always write PINNED_NPM_VERSION (0.11.0, which cannot read f09); doctor then suggests setup, which writes it again. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
