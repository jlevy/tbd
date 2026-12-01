---
type: is
id: is-01m8s3r2p416wa2mw9de21zhsy
title: "PR #351 B1: Separate cache compatibility from writer trust"
kind: bug
status: closed
priority: 1
version: 5
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
review: null
created_at: 2026-12-01T15:32:05.439Z
updated_at: 2026-12-01T19:59:38.074Z
started_at: 2026-12-01T15:32:14.660Z
closed_at: 2026-12-01T19:59:38.074Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:247. Check every writer and its inputs independently from keys; keep dependency integrity verification enabled. Review B: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977

## Notes

Separated compatible keys from trust in every writer and its inputs. Required lockfile/dependency-integrity verification on cache hits. Checked against the official cache security reference.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
