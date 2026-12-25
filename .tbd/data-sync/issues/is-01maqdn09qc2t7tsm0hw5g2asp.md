---
type: is
id: is-01maqdn09qc2t7tsm0hw5g2asp
title: "PR #390 A12: Scrub known volatile fields by schema path"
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
created_at: 2026-12-25T20:18:05.237Z
updated_at: 2026-12-25T20:18:20.951Z
started_at: 2026-12-25T20:18:20.951Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/golden-testing-guidelines.md:320

The recursive scrubber erases fields by name anywhere in an otherwise stable payload. Running the snippet yielded the same golden for product durations of 30 and 60, and converted a `Date` into `{}`.

Fix: Use a per-event example that normalizes known volatile fields and leaves the payload intact.
