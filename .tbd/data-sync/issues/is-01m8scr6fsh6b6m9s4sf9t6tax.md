---
type: is
id: is-01m8scr6fsh6b6m9s4sf9t6tax
title: "PR #351 B2: check effective cache permissions, not only the workflow-level key"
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
created_at: 2026-12-01T18:09:26.520Z
updated_at: 2026-12-01T18:10:11.977Z
started_at: 2026-12-01T18:10:11.977Z
---
Medium finding B2 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). packages/tbd/docs/guidelines/ci-and-gates-rules.md:266-277. Cover job-level overrides, write-only, and reusable-workflow inheritance and requests; cover implicit setup-action caching; cache-mode covers only GitHub Actions cache storage.
