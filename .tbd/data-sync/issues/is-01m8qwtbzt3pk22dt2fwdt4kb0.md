---
type: is
id: is-01m8qwtbzt3pk22dt2fwdt4kb0
title: doctor-orphaned-dependencies write-failure test cannot fail as root
kind: bug
status: open
priority: 3
version: 1
labels:
  - tests
dependencies: []
created_at: 2026-12-01T04:11:46.041Z
updated_at: 2026-12-01T04:11:46.041Z
---
On main 03d3274, 'reports every write failure and leaves the store repairable' in packages/tbd/tests/doctor-orphaned-dependencies.test.ts chmods the issues directory 0o555 to force a write failure. Running as root (uid 0, e.g. a Claude Code cloud container) ignores the mode, the write succeeds, and expect(failed.status).not.toBe(0) fails. Detect a host that cannot induce EACCES and skip with a message, or induce the failure another way.
