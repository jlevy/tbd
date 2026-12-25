---
type: is
id: is-01maqdmyqg9v3v416bvpyqkt7m
title: "PR #390 A9: Put dependent startup work in one ordered invocation"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:03.630Z
updated_at: 2026-12-25T21:17:11.114Z
started_at: 2026-12-25T20:18:20.921Z
closed_at: 2026-12-25T21:17:11.114Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/agent-session-bootstrap.md:119

Array position describes the configuration. Claude Code runs matching hooks in parallel, and Gemini CLI exposes sequencing within a group. A later entry can start while the bootstrap install is underway. [Claude Code hooks](https://code.claude.com/docs/en/hooks#hook-handler-fields), [Gemini CLI hook schema](https://geminicli.com/docs/hooks/reference/#hook-definition)

Fix: Keep the registration rule to one line and use one wrapper with explicit ordering when a hook depends on bootstrap (§7).
