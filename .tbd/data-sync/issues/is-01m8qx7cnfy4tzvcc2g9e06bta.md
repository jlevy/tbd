---
type: is
id: is-01m8qx7cnfy4tzvcc2g9e06bta
title: "PR #332 F1: Reject malformed package publication timestamps"
kind: task
status: closed
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T04:18:52.718Z
updated_at: 2026-12-01T05:15:47.683Z
started_at: 2026-12-01T04:21:26.470Z
closed_at: 2026-12-01T05:15:47.683Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
A malformed registry timestamp must fail the age check instead of being counted as verified. Cover exact fallback pin and malformed dates. Review F https://github.com/jlevy/tbd/pull/332#pullrequestreview-6125018275.
