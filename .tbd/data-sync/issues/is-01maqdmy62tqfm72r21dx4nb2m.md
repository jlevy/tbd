---
type: is
id: is-01maqdmy62tqfm72r21dx4nb2m
title: "PR #390 A8: Clean up surviving backend descendants before reaping the leader"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:03.071Z
updated_at: 2026-12-25T21:17:11.109Z
started_at: 2026-12-25T20:18:20.912Z
closed_at: 2026-12-25T21:17:11.109Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/macos-webview-shell-patterns.md:1142

An exited leader is reaped immediately and later `signalGroup` calls return. If the leader exits on TERM while a descendant remains, the later group KILL is skipped. `tauri-app-development-patterns.md:511` already states the required lifecycle invariant.

Fix: Track leader exit separately from tree cleanup. Keep the leader unreaped until the final group signal so PID reuse does not make signaling ambiguous.
