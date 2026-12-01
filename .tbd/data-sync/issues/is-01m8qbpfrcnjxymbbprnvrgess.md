---
type: is
id: is-01m8qbpfrcnjxymbbprnvrgess
title: "PR #348 A3: `packages/tbd/src/cli/lib/doc-serve.ts:157`, `packages/tbd/src/cli/commands/docs-fork.ts:106` and `packages/tbd/src/file/doc-sync.ts:479`. On a fresh repo, both the refer"
kind: bug
status: closed
priority: 2
version: 3
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:33.035Z
updated_at: 2026-12-01T00:08:12.921Z
started_at: 2026-11-30T23:12:33.709Z
closed_at: 2026-12-01T00:08:12.921Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
A3 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122127179

`packages/tbd/src/cli/lib/doc-serve.ts:157`, `packages/tbd/src/cli/commands/docs-fork.ts:106` and `packages/tbd/src/file/doc-sync.ts:479`. On a fresh repo, both the reference inventory and the tracked fork manifest identify the manual as `internal:references/tbd-docs.md`. The bundle source is `internal:tbd-docs.md`. The design reference has the same problem. These consumers used to obtain the correct aliases from the defaults that refresh persisted. **Fix:** Share a provenance lookup that overlays configured entries on the bundled source mapping in memory. Verify inventory and fork output for both aliases on a fresh config.
