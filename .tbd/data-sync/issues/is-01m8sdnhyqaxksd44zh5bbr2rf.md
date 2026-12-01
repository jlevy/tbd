---
type: is
id: is-01m8sdnhyqaxksd44zh5bbr2rf
title: "PR #351 C1: Align shipped release and CI cache examples"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T18:25:28.525Z
updated_at: 2026-12-01T18:25:39.575Z
started_at: 2026-12-01T18:25:39.570Z
---
PR #351 review C. pnpm-monorepo-patterns.md:792,1255,1341; electron-app-development-patterns.md:2446; tauri-app-development-patterns.md:1114. Make release examples effectively cache-mode none and remove their restore/save steps. Remove automatic setup-node caching from minimal validation CI examples and point to the cache pattern. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843
