---
type: is
id: is-01m8qx7bhhh1xch84gfhfbj4ve
title: "PR #332 E1: Avoid empty elements in generated hook PATH"
kind: task
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T04:18:51.568Z
updated_at: 2026-12-01T05:15:47.714Z
started_at: 2026-12-01T04:21:26.448Z
closed_at: 2026-12-01T05:15:47.714Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Retain the selected runtime order and avoid implicit current-directory search when PATH is empty. Cover generated hooks and the shared gh installer. Review E https://github.com/jlevy/tbd/pull/332#pullrequestreview-6124953929.
