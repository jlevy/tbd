---
type: is
id: is-01m98scrjj5m4tbh3mj06d11k1
title: Use the Antigravity SessionStart payload when resolving orientation identity
kind: bug
status: closed
priority: 2
version: 6
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/383
    at: 2026-12-07T18:46:48.693Z
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
review: null
review_changed_at: 2026-12-09T08:19:22.251Z
created_at: 2026-12-07T17:38:59.784Z
updated_at: 2026-12-09T08:19:22.251Z
started_at: 2026-12-07T17:45:22.320Z
closed_at: 2026-12-09T08:19:22.251Z
close_reason: "Landed on main via PR #383 merge commit 9991df4384c1881551c8f78ef0c2a135f2185d70 (reviewed by A/B/C, 11/11 CI green at run 48200338469)."
resolution: null
duplicate_of: null
---
Release review at 24badcc7. With Google’s documented SessionStart conversationId and modelName in stdin and no harness environment override, the generated launcher injected Identity: unknown@host. The fallback ID returned by ensureSessionIdentity is discarded before collectPrimeOutput resolves identity independently. Use the payload for the hook orientation’s ephemeral identity, including the conversation name, and cover the no-env case and precedence over a cached identity. See hook.ts lines 189-211.
