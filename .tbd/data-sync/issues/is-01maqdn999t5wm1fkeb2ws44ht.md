---
type: is
id: is-01maqdn999t5wm1fkeb2ws44ht
title: "PR #390 A26: Define a total order for mixed-type sort keys"
kind: bug
status: in_progress
priority: 2
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:18:14.439Z
updated_at: 2026-12-25T20:18:21.089Z
started_at: 2026-12-25T20:18:21.089Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-sorting-patterns.md:132

`K extends Comparable` accepts `string | number`. The typed example returned `0` for `(1, 'a')`, `0` for `('a', 2)` and `-1` for `(1, 2)`, so equality fails transitivity despite the guarantee at lines 120–121.

Fix: Require an explicit comparator for mixed domains, or define a type order before comparing values. Keep the null and NaN safeguards.
