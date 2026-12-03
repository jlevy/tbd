---
type: is
id: is-01m8yj2e6zyn0kbpbdb3ry7a8a
title: Patch mature Vitest and development build-tool advisories
kind: bug
status: in_progress
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-03T18:18:37.149Z
updated_at: 2026-12-03T18:56:05.432Z
started_at: 2026-12-03T18:19:21.979Z
---
Upgrade Vitest and its exact coverage peer together within 4.x, keep the existing Vite major on a mature patched release, and refresh the narrowly related aged transitive fixes where compatible. Full CLI/tooling CI at Node 22.12, macOS, Windows and coverage is required. The separate ESLint cross-spawn 7.1.0 patch published Nov 28 and cannot be installed before its age window.

## Notes

PR #371 in release stack #368. Vitest and coverage 4.1.12, Vite 7.3.8, and scoped dev patches passed the strict hosted lock resolver, production and scoped audit, independent Astra review, and exact-head cross-platform CI. https://github.com/jlevy/tbd/actions/runs/47175532449
