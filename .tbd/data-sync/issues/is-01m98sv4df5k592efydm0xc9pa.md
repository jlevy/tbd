---
type: is
id: is-01m98sv4df5k592efydm0xc9pa
title: Validate and prepare the tbd 0.14.0 release candidate
kind: task
status: in_progress
priority: 1
version: 4
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:38:22.330Z
delegate: claude-code@spud10.local
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-07T17:46:50.666Z
updated_at: 2026-12-07T18:38:22.335Z
started_at: 2026-12-07T17:47:01.077Z
---
Review the complete v0.13.0..main range, resolve Antigravity and other compatibility findings, prepare the 0.14.0 metadata and notes, and validate the packed candidate, downstream upgrades, and harness contracts. Record release gating evidence and approval separately from publishing.

## Notes

Candidate 015a9fcbd35d5eb2cfe3affce54b83e3100dc6f3 on codex/release-v0.14.0. Reviewed the full v0.13.0 through 24badcc7 range. GitHub CI passed on the reviewed base: https://github.com/jlevy/tbd/actions/runs/47773139397.

The candidate passed format, lint, type checks, package build, publint, release metadata verification, 162 focused Vitest tests, and 45 CLI goldens. Installed Claude Code 2.1.304 and Codex CLI 0.157.0 received startup and closing contexts from a local mock model. Installed Gemini CLI 0.62.0 received the closing reminder after a successful local Git dry run and suppressed it after a failed one. The generated Antigravity hooks passed documented SessionStart, PostToolUse and Stop fixtures, including deferred Stop while background work is active.

The first 0.14.0 rehearsal also passed packaged upgrades, legacy co-existence, mixed-version Linear, pinned Tryscript and Flowmark downstream setups, Flowmark quality and the packed web check. The exact final package proof and feature-branch pre-push gate are running. Live testing in the native Antigravity desktop app remains open. Its automation environment could not load the symlinked workspace's sandbox.
