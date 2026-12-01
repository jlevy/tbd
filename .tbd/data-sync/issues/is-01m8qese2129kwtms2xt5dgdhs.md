---
type: is
id: is-01m8qese2129kwtms2xt5dgdhs
title: "PR #347: Fix Windows review sync path and keep review tests portable"
kind: bug
status: in_progress
priority: 1
version: 2
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q6vm3hwy8jswzg363yrmgs
hold: null
hold_until: null
created_at: 2026-12-01T00:06:35.305Z
updated_at: 2026-12-01T00:06:41.419Z
started_at: 2026-12-01T00:06:41.418Z
---
CI run 46540284947 found that structured review sync uses a native Windows separator in a Git object path. It also found two OS-sensitive fixtures covering partial failure and oversized notes. Use Git-relative paths and cover the same behavior on Windows.
