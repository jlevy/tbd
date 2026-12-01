---
type: is
id: is-01m8s3r216yzt1bqdbjgw0r70p
title: "PR #351 A5: Define healthy cold-path measurement populations"
kind: bug
status: in_progress
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T15:32:04.771Z
updated_at: 2026-12-01T15:44:54.234Z
started_at: 2026-12-01T15:32:13.904Z
---
packages/tbd/docs/guidelines/ci-and-gates-rules.md:431. Label numerical data illustrative; state count/window and comparable healthy cold-path measurements, exclusions, and provisional timeout bounds. Review A: https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296

## Notes

Made timing figures illustrative, specified healthy cold-path populations/count/window/configuration/exclusions, measured headroom, and provisional bounds. Clarified percentile uncertainty and that cache misses can exceed hit-fitted limits. Timeout YAML parsed and arithmetic is 3*14 rounded to next 5 = 45 minutes.

Committed at head 1b90d7fc54ee2f2ca662d55c303e8cda04272875 (fix commits f40af270b892206419cb82bf1f871953a5f03a80 and 1b90d7fc54ee2f2ca662d55c303e8cda04272875). Existing focused doc/skill drift/routing/review-policy suite: 9 files, 156 tests passed. Pinned formatting, build, ci:quality, publint, diff/skill equality and scratch YAML checks passed. Full normal pre-push suite is running; hosted CI and disposition publication pending. Coordinator owns sync and parent tbd-cze2.
