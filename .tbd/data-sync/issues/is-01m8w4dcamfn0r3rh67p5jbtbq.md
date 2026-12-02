---
type: is
id: is-01m8w4dcamfn0r3rh67p5jbtbq
title: "PR #355 B8: kind counters break on prototype keys like constructor and __proto__"
kind: bug
status: closed
priority: 3
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
review: null
created_at: 2026-12-02T19:41:26.740Z
updated_at: 2026-12-02T21:02:50.959Z
closed_at: 2026-12-02T21:02:50.959Z
close_reason: Fixed in 5050469 on jlevy/tbd#355; CI green at 5050469; dispositions posted https://github.com/jlevy/tbd/pull/355#issuecomment-7358695547
resolution: null
duplicate_of: null
---
Low. issue-stats.ts ~79 keys counts on a plain object. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
