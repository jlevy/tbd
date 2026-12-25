---
type: is
id: is-01maqdmt8j2wfcn4ccaemmhpm2
title: "PR #390 A2: Keep the old download until the replacement succeeds"
kind: bug
status: in_progress
priority: 0
version: 2
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T20:17:59.048Z
updated_at: 2026-12-25T20:18:20.844Z
started_at: 2026-12-25T20:18:20.844Z
---
Blocker, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/macos-webview-shell-patterns.md:584

The new WKDownload recipe deletes the destination as soon as the user chooses Replace. If the transfer then fails or is canceled, the previous file is gone.

Fix: Download into a unique nonexistent sibling staging path. Atomically replace the selected file in `downloadDidFinish`, and clean up staging on failure.
