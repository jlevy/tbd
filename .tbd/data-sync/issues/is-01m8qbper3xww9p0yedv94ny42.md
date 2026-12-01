---
type: is
id: is-01m8qbper3xww9p0yedv94ny42
title: "PR #348 A2: `packages/tbd/src/file/doc-sync.ts:347` and `:650`. Static review found that the existing cache writer accepts unrestricted destination strings from `docs_cache.files` an"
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
created_at: 2026-11-30T23:12:32.003Z
updated_at: 2026-12-01T00:08:12.917Z
started_at: 2026-11-30T23:12:32.724Z
closed_at: 2026-12-01T00:08:12.917Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
A2 (High), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122127179

`packages/tbd/src/file/doc-sync.ts:347` and `:650`. Static review found that the existing cache writer accepts unrestricted destination strings from `docs_cache.files` and joins them to the cache root. Parent components or a linked directory can take a write outside that root. Removing the explicit config write therefore leaves a path to tracked files during a refresh. **Fix:** Validate destinations before cache operations, enforce containment through existing path components, and make rejection visible. Add isolated tests that verify confined writes and preservation of tracked files.
