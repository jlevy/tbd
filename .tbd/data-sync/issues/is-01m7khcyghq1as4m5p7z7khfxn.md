---
type: is
id: is-01m7khcyghq1as4m5p7z7khfxn
title: "PR #332 D10: Per-decorator option tables in the push detector (command -p, time -p)"
kind: bug
status: closed
priority: 3
version: 4
delegate: claude-code@vm
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-11-17T01:19:32.369Z
updated_at: 2026-12-01T05:15:47.766Z
started_at: 2026-11-17T01:19:51.135Z
closed_at: 2026-12-01T05:15:47.766Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Review D (suggestion). git-push-detector.ts:27-31 treats -p as taking a value for every decorator, right for sudo -p <prompt> and wrong for command -p and time -p, so command -p git push and time -p git push are missed. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5930928560

## Notes

Not carried over: the per-decorator option tables were part of the dropped C2 commit 422e68a2 on the superseded local branch, entangled with that commit's detector rewrite, so the side branch claude/harden-hook-launchers-owner-decisions does not include them. command -p git push and time -p git push remain undetected on #332.
