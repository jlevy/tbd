---
type: is
id: is-01m8yjtwkfr4bkynwm7nv5wyjn
title: Patch mature lint and coverage transitive dependencies
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T18:31:58.318Z
updated_at: 2026-12-03T18:31:58.318Z
---
Use mature compatible patch releases for the locked brace-expansion 1.x, 2.x and 5.x lines, minimatch 9.x, and ESLint humanfs dependency. Keep production resolutions unchanged. Separate changes for minimatch 11 and glob 13 require upstream integration work; cross-spawn is tracked in tbd-0aul.
