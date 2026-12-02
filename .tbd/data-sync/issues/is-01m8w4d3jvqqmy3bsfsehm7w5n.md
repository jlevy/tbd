---
type: is
id: is-01m8w4d3jvqqmy3bsfsehm7w5n
title: "PR #355 B2: an older branch's f08 config fails against an f09 layout, and doctor --fix lowers the layout"
kind: bug
status: closed
priority: 1
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
review: null
created_at: 2026-12-02T19:41:17.787Z
updated_at: 2026-12-02T21:02:50.946Z
closed_at: 2026-12-02T21:02:50.946Z
close_reason: Fixed in 5050469 on jlevy/tbd#355; CI green at 5050469; dispositions posted https://github.com/jlevy/tbd/pull/355#issuecomment-7358695547
resolution: null
duplicate_of: null
---
High. One layout.yml per clone, one config per branch; Release A does not migrate f08 up in memory, so a branch predating the f09 stamp fails 'layout format f09 does not match config f08' (common-dir-layout.ts ~67-99, data-context.ts ~118-123); doctor --fix (doctor.ts ~2694-2712) rewrites the layout to f08, after which released 0.11.0 opens the clone. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
