---
type: is
id: is-01m96j7a1cjz84zkk4mw412cze
title: "PR #375 B10: Pending conflict flag is independent of fork state"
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
created_at: 2026-12-06T20:55:12.154Z
updated_at: 2026-12-06T21:22:32.852Z
started_at: 2026-12-06T20:57:52.277Z
closed_at: 2026-12-06T21:22:32.852Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: Medium. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). plan.md:158-165. Require existing readable file for conflictFlagPending, preserve computed state and stale modifier in JSON state, decorate text separately, and emit boolean cleanly.
