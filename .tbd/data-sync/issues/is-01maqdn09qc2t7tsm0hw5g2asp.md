---
type: is
id: is-01maqdn09qc2t7tsm0hw5g2asp
title: "PR #390 A12: Scrub known volatile fields by schema path"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:05.237Z
updated_at: 2026-12-25T21:17:11.129Z
started_at: 2026-12-25T20:18:20.951Z
closed_at: 2026-12-25T21:17:11.129Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/golden-testing-guidelines.md:320

The recursive scrubber erases fields by name anywhere in an otherwise stable payload. Running the snippet yielded the same golden for product durations of 30 and 60, and converted a `Date` into `{}`.

Fix: Use a per-event example that normalizes known volatile fields and leaves the payload intact.
