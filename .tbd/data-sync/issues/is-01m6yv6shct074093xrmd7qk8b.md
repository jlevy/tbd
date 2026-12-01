---
type: is
id: is-01m6yv6shct074093xrmd7qk8b
title: "PR #332 A5: push detector misses timeout/nice/xargs/bash -c git push"
kind: feature
status: closed
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m6yv6qega7ts908s41sm9pqm
hold: null
hold_until: null
review: null
created_at: 2026-11-09T00:26:53.355Z
updated_at: 2026-12-01T05:15:47.738Z
started_at: 2026-12-01T05:15:40.160Z
closed_at: 2026-12-01T05:15:47.738Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Suggestion, not a regression. src/cli/lib/git-push-detector.ts (a faithful port of fsqlite scripts/detect-git-push.mjs) does not recognize timeout 60 git push, nice git push, xargs git push, or bash -c 'git push'. Add per-decorator option handling (nice -n N, timeout with its duration operand and -s/-k values) in both copies together. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5820355604
