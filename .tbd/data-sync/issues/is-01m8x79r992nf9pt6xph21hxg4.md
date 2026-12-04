---
type: is
id: is-01m8x79r992nf9pt6xph21hxg4
title: Release get-tbd v0.13.0
kind: task
status: closed
priority: 1
version: 8
spec_path: docs/project/specs/active/plan-2026-12-02-release-a-stabilization.md
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-03T05:51:08.072Z
updated_at: 2026-12-04T03:16:51.696Z
started_at: 2026-12-03T05:52:14.449Z
closed_at: 2026-12-04T03:16:51.695Z
close_reason: Shipped in v0.13.0 at 521fc3b. Verified the public npm release and the matching GitHub Release.
resolution: null
duplicate_of: null
---
Land the reviewed eight-layer release stack, gate the exact merged SHA on main CI, publish the version tag, and verify npm and GitHub Release evidence.

## Notes

Release stack #368 (366, 367, 369, 365, 370, 371, 372, 373) verified green at frozen candidate c07e28f8fe099feb3b4f00a535a66109a27e221d. Packed proof covers v0.12.1 refusal after explicit f09 activation, preserved historical bytes, and repeated first-party Tryscript and Flowmark upgrades. Fresh production audit: zero advisories. All-package audit: four advisories across six development-only paths (five moderate, one critical). Glob and minimatch major upgrades are tracked in tbd-s6c4. Updated cross-spawn is tracked in tbd-0aul and clears the package-age rule 2026-12-12T18:48:48Z. Package-age check: 33 pins, zero violations. Existing follow-ups tbd-nqjh and tbd-rtn3 remain open.

Published v0.13.0 from main 521fc3b7548e51f4896e4cc1c75913b1ff68133c. All 10 main CI jobs passed (47255784652), and release workflow 47257017854 published to npm and GitHub. Verified GitHub release notes match the tagged changelog, npm latest is 0.13.0, the archive matches its registry digest/signature and provenance, and the bundled CLI reports 0.13.0.
