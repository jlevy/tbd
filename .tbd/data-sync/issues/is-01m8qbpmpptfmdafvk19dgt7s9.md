---
type: is
id: is-01m8qbpmpptfmdafvk19dgt7s9
title: "PR #348 B3: `packages/tbd/src/file/doc-sync.ts:613`, `:588` and `:235`. The shared effective-document resolver treats filesystem accessibility as proof that an `internal:` source bel"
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
created_at: 2026-11-30T23:12:38.101Z
updated_at: 2026-12-01T00:08:12.931Z
started_at: 2026-11-30T23:12:38.968Z
closed_at: 2026-12-01T00:08:12.931Z
close_reason: "Fixed on PR #348. The round-one dispositions were verified on GitHub, and the focused follow-up rechecked the high-severity fixes."
resolution: null
duplicate_of: null
---
B3 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122163375

`packages/tbd/src/file/doc-sync.ts:613`, `:588` and `:235`. The shared effective-document resolver treats filesystem accessibility as proof that an `internal:` source belongs to the running bundle. Both its availability check and content reader join the configured location onto a bundle directory without checking the resolved file stays there. A readable local file outside the collection can consequently be cached and presented as bundled content. The read behavior predates this change. Doctor now uses the same membership decision. **Fix:** Share one resolver for membership and reading. Accept only a regular file contained within an authorized bundle root, including after link resolution. Cover a legitimate internal alias, an absent source and rejection outside the bundle.
