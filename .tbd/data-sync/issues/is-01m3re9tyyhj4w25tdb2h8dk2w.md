---
type: is
id: is-01m3re9tyyhj4w25tdb2h8dk2w
title: Remediate audit advisories in the tbd development lockfile
kind: task
status: in_progress
priority: 1
version: 5
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-09-30T05:58:49.565Z
updated_at: 2026-12-01T05:21:23.827Z
started_at: 2026-12-01T05:20:44.566Z
---
Found during stack #309/#310 review September 30, 2026: pnpm audit reports 1 critical, 30 high, 14 moderate in unchanged lockfile. Critical Vitest UI RCE GHSA-5xrq-8626-4rwp; run-only trusted fixtures do not start that UI. Review advisory paths, select patched versions at least 14 days old, apply minimum coordinated updates, audit and run full gates. No dependency changes in this review stack.

## Notes

During v0.12.0 final candidate 1ab9eb29 verification, unchanged lockfile full audit reported 57 findings including 2 critical. The new advisory is GHSA-ghv9-86vm-4v8m / CVE-2026-137170 if confirmed by advisory, affecting dev-only cross-spawn 7.0.6 via ESLint. The release production audit passed with zero findings in 69 dependencies. The actual release workflow runs on Ubuntu and does not run ESLint. Verify upstream release age and patch selection before changing the development lockfile. Advisory: https://github.com/advisories/GHSA-ghv9-86vm-4v8m.
