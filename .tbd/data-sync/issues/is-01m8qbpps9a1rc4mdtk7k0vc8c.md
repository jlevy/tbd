---
type: is
id: is-01m8qbpps9a1rc4mdtk7k0vc8c
title: "PR #348 C2: `packages/tbd/src/file/doc-sync.ts:660` and `packages/tbd/src/cli/commands/docs.ts:623`. With a missing configured local source, `docs sync` printed a read error, exited "
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
created_at: 2026-11-30T23:12:40.232Z
updated_at: 2026-11-30T23:12:40.232Z
---
C2 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122207467

`packages/tbd/src/file/doc-sync.ts:660` and `packages/tbd/src/cli/commands/docs.ts:623`. With a missing configured local source, `docs sync` printed a read error, exited zero and advanced `last_doc_sync_at`, which the schema defines as the last successful sync. After restoring the source, the next ordinary `docs list` skipped refresh and still had no copy. Another explicit sync immediately recovered it. The failure handling also exists on the base commit. **Fix:** Advance the success timestamp only after the requested file operations succeed, propagate actual sync errors to the explicit command’s exit status, and leave an unavailable-only internal entry on the intended warning path. Exercise failure, source recovery and automatic retry.

Deferred outside this PR: awaits dedicated retry and explicit-sync error/exit contract work, with failure/recovery tests.
