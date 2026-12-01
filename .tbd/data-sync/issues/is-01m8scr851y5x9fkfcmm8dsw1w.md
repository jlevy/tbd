---
type: is
id: is-01m8scr851y5x9fkfcmm8dsw1w
title: "PR #351 C2: 'leave out executables' contradicts caching third-party build outputs"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
created_at: 2026-12-01T18:09:28.224Z
updated_at: 2026-12-01T18:10:11.990Z
started_at: 2026-12-01T18:10:11.990Z
---
Medium finding C2 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:250-255. Compiled third-party outputs (build scripts, proc macros, native addons) are code the build runs; the cache is as trustworthy as its writers.
