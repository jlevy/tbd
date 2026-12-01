---
type: is
id: is-01m8sdnr1bhwsb3vb4h7v9zq7z
title: "PR #351 C7: Avoid duplicate branch push and PR validation runs"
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
created_at: 2026-12-01T18:25:34.761Z
updated_at: 2026-12-01T19:59:38.139Z
started_at: 2026-12-01T18:25:43.437Z
closed_at: 2026-12-01T19:59:38.139Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
PR #351 review C. ci-and-gates-rules.md:437. Restrict push validation to the default branch or explicitly required refs when pull_request validation is enabled. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843

## Notes

fixed in `f970295b`. The example pairs PR validation with default-branch pushes. Additional push refs are explicit opt-ins. Scratch trigger checks reject unrestricted duplicate push/PR validation while allowing push-only workflows. Tracked as tbd-xkw5.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
