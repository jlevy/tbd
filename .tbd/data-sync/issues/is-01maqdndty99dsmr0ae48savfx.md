---
type: is
id: is-01maqdndty99dsmr0ae48savfx
title: "PR #390 A33: Normalize complete CRLF blank lines in one pass"
kind: bug
status: closed
priority: 3
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:19.100Z
updated_at: 2026-12-25T21:17:11.241Z
started_at: 2026-12-25T20:18:21.138Z
closed_at: 2026-12-25T21:17:11.241Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Low, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-yaml-handling-rules.md:250

The quantifier in `/^\r?\n+/` repeats only LF. A body starting with two CRLF sequences changes on the second round trip as well as the first.

Fix: Use `/^(?:\r?\n)+/` and test repeated CRLF round-tripping.
