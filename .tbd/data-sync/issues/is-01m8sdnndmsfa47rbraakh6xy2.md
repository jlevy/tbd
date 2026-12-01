---
type: is
id: is-01m8sdnndmsfa47rbraakh6xy2
title: "PR #351 C4: Preserve pending publication with bounded max queues"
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
created_at: 2026-12-01T18:25:32.076Z
updated_at: 2026-12-01T19:59:38.120Z
started_at: 2026-12-01T18:25:41.675Z
closed_at: 2026-12-01T19:59:38.120Z
close_reason: "Resolved in PR #351. Astra follow-up D verified every disposition at b80633f5, all seven hosted checks passed, and main b9be7abe has the exact reviewed tree."
resolution: null
duplicate_of: null
---
PR #351 review C. ci-and-gates-rules.md:453. Use non-cancelling queue max groups for publication and document capacity limits and durable alternatives. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843

## Notes

fixed in `b80633f5`. Non-cancelling publication groups use `queue: max`, document its 100-pending capacity and incompatible cancellation mode, and name durable alternatives when every attempt must survive. Cross-checked with GitHub’s concurrency reference. Tracked as tbd-6rjd.

Published corrected head b80633f5c0064e782de76890d7ebb0ce2711b218, tree cc34781284b18ce61777356d4cb46cfc8dc871dc. Normal merge preserves f970295bb997e139fe3e227690221ad78ee421de and independent 3410652e3eb53eb4a07bcb3706ae10a00f2ec264. Sequential build and ci:quality passed. All nine focused files passed together: 156 tests, 68.73 seconds, one worker, unchanged limits. Both scratch validators passed all changed examples and defensive cases. Normal commit hooks passed. Final push retained check/build; only test excluded under the coordinator-approved loaded-host exception. Historical stalled/full/serial logs are retained. Exact hosted CI run 46719358870 and coordinator Astra follow-up are pending. Durable evidence: /Volumes/spud-ext2/agent-evidence/tbd-pr351-01a22e6b/final-addressing-evidence.md. Coordinator owns C disposition publication, sync, and parent tbd-cze2. No sync run by addressing agent.
