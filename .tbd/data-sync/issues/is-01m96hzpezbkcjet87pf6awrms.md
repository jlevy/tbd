---
type: is
id: is-01m96hzpezbkcjet87pf6awrms
title: "PR #375 B1: Antigravity Stop handler has no command to parse"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96hv1eve3dfy7vv7w75db91
hold: null
hold_until: null
review: null
created_at: 2026-12-06T20:51:02.736Z
updated_at: 2026-12-06T21:22:32.601Z
started_at: 2026-12-06T20:57:51.458Z
closed_at: 2026-12-06T21:22:32.601Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: High. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). plan.md:281-289, 298-302. Specify passive PostToolUse observer on run_command returning {} that records per-conversation/turn pending reminder state, paired with Stop checking continuationActive and pending state.
