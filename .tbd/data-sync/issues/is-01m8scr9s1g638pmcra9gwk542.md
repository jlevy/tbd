---
type: is
id: is-01m8scr9s1g638pmcra9gwk542
title: "PR #351 C6: example cache key omits runner.arch"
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
created_at: 2026-12-01T18:09:29.889Z
updated_at: 2026-12-01T18:10:12.000Z
started_at: 2026-12-01T18:10:12.000Z
---
Low finding C6 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:284. Add ${{ runner.arch }} so x64 and arm64 legs of one OS do not share a key.
