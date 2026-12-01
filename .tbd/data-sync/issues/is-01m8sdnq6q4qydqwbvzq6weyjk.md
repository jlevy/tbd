---
type: is
id: is-01m8sdnq6q4qydqwbvzq6weyjk
title: "PR #351 C6: Confirm architecture in the cache example key"
kind: bug
status: in_progress
priority: 3
version: 3
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T18:25:33.909Z
updated_at: 2026-12-01T18:56:19.424Z
started_at: 2026-12-01T18:25:42.900Z
---
PR #351 review C. ci-and-gates-rules.md:284. Already fixed at first-pass candidate 1b90d7fc by adding runner.arch. Confirm and record disposition. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843

## Notes

fixed earlier in `f40af270`. The dependency key includes `runner.arch`, confirmed by the final scratch key check. Tracked as tbd-qvzf.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
