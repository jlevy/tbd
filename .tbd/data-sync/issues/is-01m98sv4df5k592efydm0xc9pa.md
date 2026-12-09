---
type: is
id: is-01m98sv4df5k592efydm0xc9pa
title: Validate and prepare the tbd 0.14.0 release candidate
kind: task
status: in_progress
priority: 1
version: 7
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:38:22.330Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m9c1wzsc5gsqnfx085mqmgnh
hold: null
hold_until: null
created_at: 2026-12-07T17:46:50.666Z
updated_at: 2026-12-09T00:05:24.454Z
started_at: 2026-12-07T17:47:01.077Z
---
Review the complete v0.13.0..main range, resolve Antigravity and other compatibility findings, prepare the 0.14.0 metadata and notes, and validate the packed candidate, downstream upgrades, and harness contracts. Record release gating evidence and approval separately from publishing.

## Notes

Candidate 015a9fcbd35d5eb2cfe3affce54b83e3100dc6f3 on codex/release-v0.14.0. Reviewed the complete v0.13.0 through 24badcc7 range and fixed the findings as tracked by this bead's six implementation dependencies. Base CI https://github.com/jlevy/tbd/actions/runs/47773139397 passed.

The candidate passed format, lint, type checks, package build, publint, release metadata verification, 162 focused Vitest tests, and 45 CLI goldens. Native Claude Code 2.1.304 and Codex CLI 0.157.0 received startup and closing context with mock model endpoints. Native Gemini CLI 0.62.0 received the closing reminder after a successful local Git dry run and suppressed it after a failed one. The generated Antigravity hooks passed documented SessionStart, PostToolUse and Stop fixtures, including deferring Stop while background work is active.

The exact 0.14.0 package also passed upgrades from older f06 and f08 repositories, f08 coexistence, f09 opt-in and older-client refusal, mixed-version Linear, pinned Tryscript and Flowmark downstream setups, Flowmark quality, and the packed web check. Test execution moved from local pre-push to hosted CI because the broad local run hit time limits. The exact release PR https://github.com/jlevy/tbd/pull/383 passed its full Linux, macOS and Windows CI and downstream packaging run at https://github.com/jlevy/tbd/actions/runs/47892745092.

The remaining release gate is a live smoke test in the installed Antigravity 2.38.0 desktop app, tracked by tbd-msby. The worktree-symlink sandbox issue and missing shell accessibility prevented native desktop automation. No tag or package was published.
