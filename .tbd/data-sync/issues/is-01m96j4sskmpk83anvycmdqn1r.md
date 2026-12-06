---
type: is
id: is-01m96j4sskmpk83anvycmdqn1r
title: "PR #375 B7: Workspace labels insufficient evidence of bead visibility"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96hv1eve3dfy7vv7w75db91
hold: null
hold_until: null
review: null
created_at: 2026-12-06T20:53:50.001Z
updated_at: 2026-12-06T21:22:32.767Z
started_at: 2026-12-06T20:57:52.049Z
closed_at: 2026-12-06T21:22:32.767Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: Medium. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). review.md:244-250, plan.md:212-216. Do not assert branch is always a separate clone without verifying git-common-dir; compare canonical git rev-parse --path-format=absolute --git-common-dir and follow coordinate-collaborators.md.
