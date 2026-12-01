---
type: is
id: is-01m8qvm8j39nf2jpewptsydgnd
title: Add concurrency, build-cache, and job-timeout rules to ci-and-gates-rules
kind: task
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels:
  - docs
  - guidelines
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T03:50:57.347Z
updated_at: 2026-12-01T03:51:01.508Z
started_at: 2026-12-01T03:51:01.508Z
---
Extend packages/tbd/docs/guidelines/ci-and-gates-rules.md with rules from an anonymized downstream measurement: cancel superseded pull-request runs (never default-branch or release runs), save dependency-only build caches from the default branch only, and give every job a measured timeout. Integrate with the existing 'make caches performance-only' and 'raise timeouts only with a recorded measurement' rules rather than duplicating them. Branch claude/ci-guideline-concurrency-cache-timeouts; draft PR.
