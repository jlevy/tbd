---
type: is
id: is-01m8qese2129kwtms2xt5dgdhs
title: "PR #347: Fix Windows review sync path and keep review tests portable"
kind: bug
status: closed
priority: 1
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q6vm3hwy8jswzg363yrmgs
hold: null
hold_until: null
review: null
created_at: 2026-12-01T00:06:35.305Z
updated_at: 2026-12-01T00:28:24.432Z
started_at: 2026-12-01T00:06:41.418Z
closed_at: 2026-12-01T00:28:24.425Z
close_reason: "PR #347 is merge-ready at df4ccb4c. Astra approved the exact head and 28 review finding dispositions are published. All six GitHub Actions jobs and DeepSource Secrets passed, including the Windows sync and CLI tests and the help golden. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122870443 https://github.com/jlevy/tbd/actions/runs/46543372754"
resolution: null
duplicate_of: null
---
CI run 46540284947 found that structured review sync uses a native Windows separator in a Git object path. It also found two OS-sensitive fixtures covering partial failure and oversized notes. Use Git-relative paths and cover the same behavior on Windows.
