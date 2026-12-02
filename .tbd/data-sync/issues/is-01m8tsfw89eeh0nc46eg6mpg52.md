---
type: is
id: is-01m8tsfw89eeh0nc46eg6mpg52
title: doctor write-failure test cannot fail its writes when run as root
kind: bug
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T07:11:19.817Z
updated_at: 2026-12-02T07:11:19.817Z
---
tests/doctor-orphaned-dependencies.test.ts 'reports every write failure and leaves the store repairable' induces write failures with chmod(issuesDir, 0o555) (line ~320). Under uid 0 the kernel skips directory permission checks, so every write succeeds and the test fails on its expected nonzero exit. Reproduced on unmodified main 5a5d742 in a root cloud container; CI runs unprivileged, where the precondition holds. Fix by injecting the failure through the storage write seam rather than file modes, or skip with a stated reason when process.getuid?.() === 0 (a visible skip, not a silent pass). This also blocks the lefthook pre-push test gate for anyone pushing as root.
