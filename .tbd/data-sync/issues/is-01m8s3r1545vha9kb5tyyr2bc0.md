---
type: is
id: is-01m8s3r1545vha9kb5tyyr2bc0
title: "PR #351 A4: Apply timeouts to runner-executed jobs"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:03.869Z
updated_at: 2026-12-01T15:32:13.166Z
started_at: 2026-12-01T15:32:13.164Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:474. Check runner jobs inside reusable workflows; caller jobs do not accept timeout-minutes. Record unverifiable external definitions as evidence gaps. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296
