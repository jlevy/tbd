---
type: is
id: is-01m8x79r992nf9pt6xph21hxg4
title: Validate and stack the v0.13.0 Release A candidate
kind: task
status: in_progress
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-12-02-release-a-stabilization.md
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-03T05:51:08.072Z
updated_at: 2026-12-03T18:58:22.826Z
started_at: 2026-12-03T05:52:14.449Z
---
Coordinate the untagged Release A stack, validate the exact candidate and first-party downstream, record independent reviews, and verify formal stack membership.

## Notes

GitHub stack #368, bottom-up #366 sync, #367 import, #369 decision consent and docs, #365 v0.13.0 candidate. Each exact head has an Astra technical review and ten passing Actions jobs. Import Windows timing test passed an isolated rerun. Final package proof https://github.com/jlevy/tbd/actions/runs/47052466537/job/144067665726 passed published f08 compatibility, repeated Tryscript and Flowmark upgrades, and Flowmark audits plus 556 Python and 145 transcript tests. PRs remain drafts. Follow-ups tbd-nqjh (Beads legacy dependency translation), tbd-q2ib (dev Tryscript runner), and tbd-m16t (later f09 activation).

Expanded stack #368 with reviewed and green dev dependency layers #370 Tryscript/esbuild, #371 Vitest/Vite, and #372 lint/coverage leaves. Production audit zero and all current eligible compatible patches applied. Remaining work tbd-0aul (cross-spawn release-age window) and tbd-s6c4 (major glob/minimatch consumer upgrades).
