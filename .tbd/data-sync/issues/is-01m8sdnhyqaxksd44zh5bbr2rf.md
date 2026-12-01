---
type: is
id: is-01m8sdnhyqaxksd44zh5bbr2rf
title: "PR #351 C1: Align shipped release and CI cache examples"
kind: bug
status: closed
priority: 2
version: 4
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:25:28.525Z
updated_at: 2026-12-01T19:59:38.103Z
started_at: 2026-12-01T18:25:39.570Z
closed_at: 2026-12-01T19:59:38.103Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
PR #351 review C. pnpm-monorepo-patterns.md:792,1255,1341; electron-app-development-patterns.md:2446; tauri-app-development-patterns.md:1114. Make release examples effectively cache-mode none and remove their restore/save steps. Remove automatic setup-node caching from minimal validation CI examples and point to the cache pattern. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843

## Notes

fixed in `f970295b` and reconciled in `b80633f5`, preserving `3410652e`. pnpm, Electron, Tauri, and Bun release examples now disable Actions caches. Automatic caching is removed from the pnpm validation samples, with a pointer to trusted validation-only caching. Release examples point to the authority separation rules. Scratch checks parsed nine changed YAML excerpts, including five complete release workflows and the Tauri excerpt. Tracked as tbd-x9w6.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
