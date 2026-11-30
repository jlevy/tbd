---
type: is
id: is-01m8qbpdsq661qafmcysfzvgyg
title: "PR #348 A1: `packages/tbd/src/file/doc-sync.ts:315` and `:395`. The retained set holds raw config keys, while directory scanning produces canonical relative names. With the key `./gu"
kind: bug
status: in_progress
priority: 1
version: 2
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:31.031Z
updated_at: 2026-11-30T23:12:31.794Z
started_at: 2026-11-30T23:12:31.794Z
---
A1 (High), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122127179

`packages/tbd/src/file/doc-sync.ts:315` and `:395`. The retained set holds raw config keys, while directory scanning produces canonical relative names. With the key `./guidelines/from-another-version.md` and an existing cached copy, a non-quiet `docs list` warned that the source was unavailable and then deleted the copy. **Fix:** Compare validated cache-relative destinations in one normalized representation for both available and retained entries. Cover a dotted relative path in the preservation test and verify the file bytes after refresh.
