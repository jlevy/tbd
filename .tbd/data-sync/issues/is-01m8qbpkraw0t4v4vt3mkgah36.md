---
type: is
id: is-01m8qbpkraw0t4v4vt3mkgah36
title: "PR #348 B2: `packages/tbd/src/file/doc-sync.ts:658`, `packages/tbd/src/cli/lib/doc-serve.ts:157` and `packages/tbd/src/cli/commands/docs-fork.ts:255`. Retention matches the destinati"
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
created_at: 2026-11-30T23:12:37.130Z
updated_at: 2026-12-01T00:08:12.929Z
started_at: 2026-11-30T23:12:37.837Z
closed_at: 2026-12-01T00:08:12.929Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
B2 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122163375

`packages/tbd/src/file/doc-sync.ts:658`, `packages/tbd/src/cli/lib/doc-serve.ts:157` and `packages/tbd/src/cli/commands/docs-fork.ts:255`. Retention matches the destination alone. If a project changes an existing source to an `internal:` source unavailable on this client, the old bytes remain available. Inventory identifies them as upstream from the newly configured source, and a fork can persist that attribution in the tracked manifest. The old sync removed this unavailable entry. This differs from A3, which concerns two valid aliases with known sources. **Fix:** Keep the cached copy available, as promised, and represent its provenance as last verified or unknown. Only record a source as the origin of forked bytes when the cache can substantiate it. Test switching sources at one destination as well as the normal same-source downgrade.
