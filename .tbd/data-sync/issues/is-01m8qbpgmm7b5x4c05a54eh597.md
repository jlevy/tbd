---
type: is
id: is-01m8qbpgmm7b5x4c05a54eh597
title: "PR #348 A4: `packages/tbd/src/cli/commands/docs-fork.ts:94` and `packages/tbd/src/file/doc-cache.ts:190`. In a repo with an unavailable internal doc, running `docs fork` first refres"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:33.940Z
updated_at: 2026-11-30T23:12:34.498Z
started_at: 2026-11-30T23:12:34.498Z
---
A4 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122127179

`packages/tbd/src/cli/commands/docs-fork.ts:94` and `packages/tbd/src/file/doc-cache.ts:190`. In a repo with an unavailable internal doc, running `docs fork` first refreshed the stale cache and advanced the timestamp without a warning. The next ordinary `docs list` also produced no warning because the cache was fresh. **Fix:** Pass the command’s quiet setting through user-triggered cache loads, or deliver the warning at the owning command. Exercise a first non-quiet fork and the corresponding quiet case.
