---
type: is
id: is-01m98sv4df5k592efydm0xc9pa
title: Validate and prepare the tbd 0.14.0 release candidate
kind: task
status: closed
priority: 1
version: 11
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:38:22.330Z
delegate: claude-code@spud10.local
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-07T17:46:50.666Z
updated_at: 2026-12-09T08:42:22.680Z
started_at: 2026-12-07T17:47:01.077Z
closed_at: 2026-12-09T08:42:22.680Z
close_reason: Published get-tbd@0.14.0 (tag v0.14.0 at 9991df438, release.yml run 48261471502, SLSA provenance logIndex=4305895228, GitHub Release verified), upgraded local global tbd to 0.14.0, and opened follow-up repo upgrade PR https://github.com/jlevy/tbd/pull/385.
resolution: null
duplicate_of: null
---
Review the complete v0.13.0..main range, resolve Antigravity and other compatibility findings, prepare the 0.14.0 metadata and notes, and validate the packed candidate, downstream upgrades, and harness contracts. Record release gating evidence and approval separately from publishing.

## Notes

Candidate 015a9fcbd35d5eb2cfe3affce54b83e3100dc6f3 on codex/release-v0.14.0. Reviewed the complete v0.13.0 through 24badcc7 range and fixed the findings as tracked by this bead's six implementation dependencies. Base CI https://github.com/jlevy/tbd/actions/runs/47773139397 passed.

The candidate passed format, lint, type checks, package build, publint, release metadata verification, 162 focused Vitest tests, and 45 CLI goldens. Native Claude Code 2.1.304 and Codex CLI 0.157.0 received startup and closing context with mock model endpoints. Native Gemini CLI 0.62.0 received the closing reminder after a successful local Git dry run and suppressed it after a failed one. The generated Antigravity hooks passed documented SessionStart, PostToolUse and Stop fixtures, including deferring Stop while background work is active.

The exact 0.14.0 package also passed upgrades from older f06 and f08 repositories, f08 coexistence, f09 opt-in and older-client refusal, mixed-version Linear, pinned Tryscript and Flowmark downstream setups, Flowmark quality, and the packed web check. Test execution moved from local pre-push to hosted CI because the broad local run hit time limits. The exact release PR https://github.com/jlevy/tbd/pull/383 passed its full Linux, macOS and Windows CI and downstream packaging run at https://github.com/jlevy/tbd/actions/runs/47892745092.

The remaining release gate is a live smoke test in the installed Antigravity 2.38.0 desktop app, tracked by tbd-msby. The worktree-symlink sandbox issue and missing shell accessibility prevented native desktop automation. No tag or package was published.

Update (2026-12-08): Completed formal PR #383 Round 1 Senior Review A (6227972662), Round 1 Security Review B (6227909950), and Round 2 Follow-up Review C (6252046217). Addressed all findings (A1-A5, B1-B4, C1-C2) in commits a56aeafb, 141482b5, and 954f74c2 (head 954f74c27baea4601eb885c23c4347635c146cc7). Verified 11/11 CI green at run https://github.com/jlevy/tbd/actions/runs/48200338469 (MERGEABLE/CLEAN) and posted marked disposition replies for Reviews A (7536653551), B (7536653954), and C (7536654383). Closed addressing bead tbd-lsst (and its 11 child beads). Remaining gate before merge and v0.14.0 tagging: live interactive Antigravity 2.38.0 desktop smoke test (tbd-msby).

Update (2026-12-09): PR #383 merged into main at 9991df4384c1881551c8f78ef0c2a135f2185d70 via --merge after passing full merge gate (Reviews A/B/C + dispositions, 11/11 CI green at run 48200338469). Closed the 6 landed implementation beads (tbd-qcyh, tbd-dki4, tbd-ndgi, tbd-9sa9, tbd-qt0h, tbd-4bg5). Sole remaining blocker before tagging/publishing v0.14.0 is live Antigravity desktop smoke test (tbd-msby) + verifying post-merge main CI.
