---
type: is
id: is-01maqdmtvan156g9993xn6c4mg
title: "PR #390 A3: Keep executable helpers on a trusted source path"
kind: bug
status: in_progress
priority: 1
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:17:59.656Z
updated_at: 2026-12-25T20:18:20.864Z
started_at: 2026-12-25T20:18:20.864Z
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/rust-lint-format-rules.md:351

The new `.mjs` entry takes the same config overlays as Markdown (`packages/tbd/src/file/doc-sync.ts:809`), while the guideline treats the resulting cache file as the bundled helper and tells readers to run and commit it. A read-only probe returned a configured HTTPS URL in place of the internal helper.

Fix: Reserve the helper destination for its internal source, or copy from the pinned package itself. Test that a doc source override cannot supply the helper at the documented path.
