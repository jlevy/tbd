---
type: is
id: is-01maqdn5jats7yj378c20arr63
title: "PR #390 A20: Use the same uv vendor paths in Electron development and packaging"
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
created_at: 2026-12-25T20:18:10.633Z
updated_at: 2026-12-25T20:18:21.034Z
started_at: 2026-12-25T20:18:21.034Z
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/electron-app-development-patterns.md:2488

The builder `${os}` macro uses `mac` and `win`. The lookup at line 2502 uses `process.platform`, which yields `darwin` and `win32`. [electron-builder file macros](https://www.electron.build/docs/file-patterns/#file-macros)

Fix: Use `${platform}` in the builder mapping.
