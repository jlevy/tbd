---
type: is
id: is-01m8yjtwkfr4bkynwm7nv5wyjn
title: Patch mature lint and coverage transitive dependencies
kind: bug
status: in_progress
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-03T18:31:58.318Z
updated_at: 2026-12-03T18:58:22.232Z
started_at: 2026-12-03T18:33:13.701Z
---
Use mature compatible patch releases for the locked brace-expansion 1.x, 2.x and 5.x lines, minimatch 9.x, and ESLint humanfs dependency. Keep production resolutions unchanged. Separate changes for minimatch 11 and glob 13 require upstream integration work; cross-spawn is tracked in tbd-0aul.

## Notes

PR #372 in release stack #368. Independently reviewed compatible patch updates for brace-expansion, minimatch 9 and HumanFS, with exact-head CI and a separate strict frozen LCOV/update smoke. Production audit reports zero. Cross-spawn and the remaining major migrations are tracked separately. https://github.com/jlevy/tbd/actions/runs/47176042064
