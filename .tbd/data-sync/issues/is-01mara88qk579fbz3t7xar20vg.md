---
type: is
id: is-01mara88qk579fbz3t7xar20vg
title: "PR #391 A5: update --from-file reads unbounded and wraps ValidationError into CLIError"
kind: bug
status: closed
priority: 2
version: 3
delegate: antigravity-70456be8@spud10.local
labels: []
dependencies: []
parent_id: is-01mara7ebqbh8r2rp1nv2c53cy
hold: null
hold_until: null
review: null
created_at: 2026-12-26T04:37:56.594Z
updated_at: 2026-12-26T05:29:34.372Z
started_at: 2026-12-26T04:44:24.828Z
closed_at: 2026-12-26T05:29:34.372Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: Medium. Review A: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512297922. Files: packages/tbd/src/cli/commands/update.ts:993-1088, reopen.ts:65-73
