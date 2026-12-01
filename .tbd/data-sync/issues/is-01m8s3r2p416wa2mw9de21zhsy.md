---
type: is
id: is-01m8s3r2p416wa2mw9de21zhsy
title: "PR #351 B1: Separate cache compatibility from writer trust"
kind: bug
status: in_progress
priority: 1
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:05.439Z
updated_at: 2026-12-01T15:32:14.662Z
started_at: 2026-12-01T15:32:14.660Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:247. Check every writer and its inputs independently from keys; keep dependency integrity verification enabled. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977
