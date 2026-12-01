---
type: is
id: is-01m8s3r3dkjm8bh2sy0wsd2902
title: "PR #351 B2: Check effective cache permissions and backends"
kind: bug
status: closed
priority: 2
version: 5
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
review: null
created_at: 2026-12-01T15:32:06.194Z
updated_at: 2026-12-01T19:59:38.082Z
started_at: 2026-12-01T15:32:15.356Z
closed_at: 2026-12-01T19:59:38.082Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:266. Cover job overrides, write-only, implicit cache actions, and reusable inheritance; scope cache-mode to GitHub Actions storage. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Covered effective defaults/overrides, setup caching, GitHub-storage scope, read/write-only independence, and caller/requested capabilities. Required explicit read/none caps for low-trust reusable callers. Scratch checks passed all 16 mode pairs, uncapped/capped default cases, and 63 save-condition cases.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
