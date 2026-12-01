---
type: is
id: is-01m8qbpk09y3hedbh3etsz2xsv
title: "PR #348 B1: `packages/tbd/src/file/doc-sync.ts:661` and `packages/tbd/src/file/config.ts:420`. Every applied refresh also publishes the sync timestamp. `writeLocalState` checks that "
kind: bug
status: closed
priority: 1
version: 3
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:36.361Z
updated_at: 2026-12-01T00:08:12.919Z
started_at: 2026-11-30T23:12:36.897Z
closed_at: 2026-12-01T00:08:12.919Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
B1 (High), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122163375

`packages/tbd/src/file/doc-sync.ts:661` and `packages/tbd/src/file/config.ts:420`. Every applied refresh also publishes the sync timestamp. `writeLocalState` checks that `.tbd` exists and passes the state path to `atomically`, whose writer resolves an existing final symlink before replacing its target. A linked state file can therefore overwrite an unrelated tracked file even with an ordinary cache configuration. This writer also exists on the base commit. A2's cache-destination validation alone cannot protect it. **Fix:** Validate the `.tbd` directory and state-file type at the state-writing boundary. Publish atomically without following a final symlink. Cover preservation of an independent sentinel in a temporary fixture and verify the normal timestamp update.
