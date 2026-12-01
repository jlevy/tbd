---
type: is
id: is-01m8scr4qmcem08n3rfkr47hj3
title: "PR #351 A3: serialize publication by release identity"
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
created_at: 2026-12-01T18:09:24.723Z
updated_at: 2026-12-01T18:10:11.963Z
started_at: 2026-12-01T18:10:11.963Z
---
High finding A3 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296). packages/tbd/docs/guidelines/ci-and-gates-rules.md:442-457. The per-run group gives two publication attempts for one release separate groups. Scope the example to validation; serialize releases by immutable identity without cancelling; link release-engineering-rules.
