---
type: is
id: is-01m8qbphckfk3db62p4z21rmb1
title: "PR #348 A5: `packages/tbd/src/cli/lib/docs-sync-output.ts:130`. With an unavailable configured doc and zero file changes, `docs sync --dry-run --json` returns an action of `Docs up t"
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
created_at: 2026-11-30T23:12:34.706Z
updated_at: 2026-11-30T23:12:35.354Z
started_at: 2026-11-30T23:12:35.353Z
---
A5 (Low), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122127179

`packages/tbd/src/cli/lib/docs-sync-output.ts:130`. With an unavailable configured doc and zero file changes, `docs sync --dry-run --json` returns an action of `Docs up to date` alongside `unbundled: 1`. The applied sync already avoids this success claim. **Fix:** Preserve the zero pending-write count and use a neutral or incomplete-result message when the run skips a source or encounters an error. Assert both the action and counts.
