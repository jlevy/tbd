---
type: is
id: is-01m8sdnrv1n5we2b4ey136qyhj
title: "PR #351 C8: Confirm cache save runs only on exact misses"
kind: bug
status: closed
priority: 3
version: 4
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:25:35.582Z
updated_at: 2026-12-01T19:59:38.145Z
started_at: 2026-12-01T18:25:44.053Z
closed_at: 2026-12-01T19:59:38.145Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
PR #351 review C. ci-and-gates-rules.md:286. Already fixed at first-pass candidate 1b90d7fc by checking cache-hit != true. Confirm and record disposition. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843

## Notes

fixed earlier in `f40af270`. The save condition requires an exact miss, verified across 63 event/ref/hit cases. Tracked as tbd-pjar.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
