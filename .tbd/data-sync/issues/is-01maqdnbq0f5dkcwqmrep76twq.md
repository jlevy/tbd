---
type: is
id: is-01maqdnbq0f5dkcwqmrep76twq
title: "PR #390 A30: Give reviewers one loading rule"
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
created_at: 2026-12-25T20:18:16.927Z
updated_at: 2026-12-25T20:18:21.120Z
started_at: 2026-12-25T20:18:21.120Z
---
Low, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/code-review-rules.md:47

The changed rule says to load the core and only topic-matched documents. `review-code.md:96` still mandates the general coding, comment, and error docs for every review.

Fix: Make the shortcut point to the core and the topic table, or name the mandatory general set in one place.
