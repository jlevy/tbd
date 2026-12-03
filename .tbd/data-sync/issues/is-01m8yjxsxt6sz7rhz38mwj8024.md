---
type: is
id: is-01m8yjxsxt6sz7rhz38mwj8024
title: Move coverage and lint consumers onto patched glob and minimatch majors
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T18:33:33.880Z
updated_at: 2026-12-03T18:33:33.880Z
---
The remaining dev-only minimatch advisories need 11.0.8 or later across existing 9.x and 10.x consumers, and the c8/test-exclude glob advisory needs glob 13.0.7 or later. Patch compatible lock leaves separately. Coordinate upgrades to parent tooling or a tested replacement before changing their major dependency contracts. Verify c8 include/exclude coverage semantics and eslint plus TypeScript lint on the Node and OS matrix. These packages are outside the shipped dependency graph.
