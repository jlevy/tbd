---
type: is
id: is-01m8qbpq8q0b7wzcz2gkz3bp01
title: "PR #348 C3: `packages/tbd/src/file/doc-sync.ts:661` and `packages/tbd/src/file/config.ts:383`. Applying a refresh after adding a valid unknown top-level field to `.tbd/state.yml` del"
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
created_at: 2026-11-30T23:12:40.726Z
updated_at: 2026-11-30T23:12:40.726Z
---
C3 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122207467

`packages/tbd/src/file/doc-sync.ts:661` and `packages/tbd/src/file/config.ts:383`. Applying a refresh after adding a valid unknown top-level field to `.tbd/state.yml` deleted the field. The timestamp writer reads through a schema that strips unknown keys, then serializes the reduced object. Alternating clients can therefore lose newer machine-local metadata during an ordinary docs read that refreshes the cache. This writer also exists on the base commit. **Fix:** Preserve unknown state fields across a timestamp update, validate the known fields, and cover the read-modify-write round trip with an additional field.

Deferred outside this PR: awaits dedicated local-state schema preservation contract work and forward-compatible round-trip tests.
