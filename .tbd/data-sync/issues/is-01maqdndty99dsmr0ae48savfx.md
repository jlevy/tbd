---
type: is
id: is-01maqdndty99dsmr0ae48savfx
title: "PR #390 A33: Normalize complete CRLF blank lines in one pass"
kind: bug
status: in_progress
priority: 3
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:18:19.100Z
updated_at: 2026-12-25T20:18:21.139Z
started_at: 2026-12-25T20:18:21.138Z
---
Low, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/typescript-yaml-handling-rules.md:250

The quantifier in `/^\r?\n+/` repeats only LF. A body starting with two CRLF sequences changes on the second round trip as well as the first.

Fix: Use `/^(?:\r?\n)+/` and test repeated CRLF round-tripping.
