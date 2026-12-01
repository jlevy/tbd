---
type: is
id: is-01m7khcyvzmqkg2t38d052k5zx
title: "PR #332 D2: Decide whether to bump the integration format so an older same-format tbd cannot undo the hook hardening"
kind: task
status: closed
priority: 2
version: 5
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-11-17T01:19:32.735Z
updated_at: 2026-12-01T05:15:47.749Z
started_at: 2026-12-01T03:32:55.578Z
closed_at: 2026-12-01T05:15:47.749Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Review D (Medium), owner decision. AGENT_INTEGRATION_FORMAT stays f100 (packages/tbd/src/lib/integration-paths.ts:53); an older f100 tbd rewrites the four hook scripts to the old bodies and appends its legacy Codex commands beside the wrappers. Options: bump to f101 per docs/tbd-format-versioning.md (weigh with D3), or keep f100 and state the mixed-version loss in the changelog. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5930928560

## Notes

D2 (owner decision: bump to f101) on side branch claude/harden-hook-launchers-owner-decisions (local in scratchpad/tbd-332-side, on 09285a72; not yet pushed: the push was denied by the permission system) as 2fa5251f, with regenerated f101 surfaces in c18ffa93. Owning session closes this bead.

Current release candidate decision: advance the generated agent integration marker to f101 and retain f08 for repository data. This fences ordinary setup from older tbd after current managed markers are installed. A published 0.11.0 Codex-only setup path reads no format marker, can re-add legacy handlers, and is repaired by current setup. Tested with the real previous package. Preserve tracked f100 files in this source repository through publication, then regenerate them with the published package. This proposal awaits exact-head #332 review and release merge approval.
