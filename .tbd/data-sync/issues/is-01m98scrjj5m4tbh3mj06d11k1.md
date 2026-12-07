---
type: is
id: is-01m98scrjj5m4tbh3mj06d11k1
title: Use the Antigravity SessionStart payload when resolving orientation identity
kind: bug
status: in_progress
priority: 2
version: 5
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
review: pending
review_changed_at: 2026-12-07T18:46:50.480Z
created_at: 2026-12-07T17:38:59.784Z
updated_at: 2026-12-07T18:46:50.480Z
started_at: 2026-12-07T17:45:22.320Z
---
Release review at 24badcc7. With Google’s documented SessionStart conversationId and modelName in stdin and no harness environment override, the generated launcher injected Identity: unknown@host. The fallback ID returned by ensureSessionIdentity is discarded before collectPrimeOutput resolves identity independently. Use the payload for the hook orientation’s ephemeral identity, including the conversation name, and cover the no-env case and precedence over a cached identity. See hook.ts lines 189-211.
