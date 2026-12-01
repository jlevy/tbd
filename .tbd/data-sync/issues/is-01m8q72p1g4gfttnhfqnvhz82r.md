---
type: is
id: is-01m8q72p1g4gfttnhfqnvhz82r
title: "PR #347: Update the top-level CLI help transcript for tbd review"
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
created_at: 2026-11-30T21:51:49.807Z
updated_at: 2026-12-01T00:28:24.470Z
started_at: 2026-11-30T21:52:18.902Z
closed_at: 2026-12-01T00:28:24.470Z
close_reason: "PR #347 is merge-ready at df4ccb4c. Astra approved the exact head and 28 review finding dispositions are published. All six GitHub Actions jobs and DeepSource Secrets passed, including the Windows sync and CLI tests and the help golden. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122870443 https://github.com/jlevy/tbd/actions/runs/46543372754"
resolution: null
duplicate_of: null
---
CI run 46519128684 Coverage & Lint fails in packages/tbd/tests/cli-setup.tryscript.md at the top-level --help golden. The new review command contributes two output lines. Confirm the transcript passes with the built CLI.
