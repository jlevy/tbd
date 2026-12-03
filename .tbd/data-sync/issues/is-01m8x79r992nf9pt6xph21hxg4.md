---
type: is
id: is-01m8x79r992nf9pt6xph21hxg4
title: Release get-tbd v0.13.0
kind: task
status: in_progress
priority: 1
version: 6
spec_path: docs/project/specs/active/plan-2026-12-02-release-a-stabilization.md
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-03T05:51:08.072Z
updated_at: 2026-12-03T21:24:27.983Z
started_at: 2026-12-03T05:52:14.449Z
---
Land the reviewed eight-layer release stack, gate the exact merged SHA on main CI, publish the version tag, and verify npm and GitHub Release evidence.

## Notes

Release stack #368 (366, 367, 369, 365, 370, 371, 372, 373) verified green at frozen candidate c07e28f8fe099feb3b4f00a535a66109a27e221d. Packed proof covers v0.12.1 refusal after explicit f09 activation, preserved historical bytes, and repeated first-party Tryscript and Flowmark upgrades. Fresh production audit: zero advisories. All-package audit: four advisories across six development-only paths (five moderate, one critical). Glob and minimatch major upgrades are tracked in tbd-s6c4. Updated cross-spawn is tracked in tbd-0aul and clears the package-age rule 2026-12-12T18:48:48Z. Package-age check: 33 pins, zero violations. Existing follow-ups tbd-nqjh and tbd-rtn3 remain open.
