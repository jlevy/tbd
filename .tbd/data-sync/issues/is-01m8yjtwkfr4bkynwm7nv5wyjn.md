---
type: is
id: is-01m8yjtwkfr4bkynwm7nv5wyjn
title: Patch mature lint and coverage transitive dependencies
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-03T18:31:58.318Z
updated_at: 2026-12-03T18:33:13.702Z
started_at: 2026-12-03T18:33:13.701Z
---
Use mature compatible patch releases for the locked brace-expansion 1.x, 2.x and 5.x lines, minimatch 9.x, and ESLint humanfs dependency. Keep production resolutions unchanged. Separate changes for minimatch 11 and glob 13 require upstream integration work; cross-spawn is tracked in tbd-0aul.
