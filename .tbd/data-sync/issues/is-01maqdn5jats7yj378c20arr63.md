---
type: is
id: is-01maqdn5jats7yj378c20arr63
title: "PR #390 A20: Use the same uv vendor paths in Electron development and packaging"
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
created_at: 2026-12-25T20:18:10.633Z
updated_at: 2026-12-25T21:17:11.174Z
started_at: 2026-12-25T20:18:21.034Z
closed_at: 2026-12-25T21:17:11.174Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/electron-app-development-patterns.md:2488

The builder `${os}` macro uses `mac` and `win`. The lookup at line 2502 uses `process.platform`, which yields `darwin` and `win32`. [electron-builder file macros](https://www.electron.build/docs/file-patterns/#file-macros)

Fix: Use `${platform}` in the builder mapping.
