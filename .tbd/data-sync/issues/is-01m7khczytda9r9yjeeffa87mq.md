---
type: is
id: is-01m7khczytda9r9yjeeffa87mq
title: "PR #332 D9: A node_modules/get-tbd at the pinned version bypasses the fallback's npx flags"
kind: bug
status: closed
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-11-17T01:19:33.850Z
updated_at: 2026-12-01T05:15:47.757Z
started_at: 2026-12-01T05:15:40.178Z
closed_at: 2026-12-01T05:15:47.757Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Review D (Low), deferred with B2 under tbd-cnki. npx checks the project's own tree before the registry, so a node_modules/get-tbd at the pinned version runs with none of --before, --ignore-scripts or the dedicated cache applying. Option to evaluate: pass --prefix=<empty tbd-owned dir>. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5930928560
