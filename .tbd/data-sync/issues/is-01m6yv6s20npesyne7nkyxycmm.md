---
type: is
id: is-01m6yv6s20npesyne7nkyxycmm
title: "PR #332 A4: return validate-upgrade-package expectManagedScriptChange to false after the next release"
kind: task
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
created_at: 2026-11-09T00:26:52.863Z
updated_at: 2026-12-01T05:15:47.614Z
started_at: 2026-12-01T05:15:39.927Z
closed_at: 2026-12-01T05:15:47.614Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Suggestion. packages/tbd/scripts/validate-upgrade-package.mjs latest-published scenario sets expectManagedScriptChange: true until the same-format baseline ships the hardened launcher (PR #332). Once a published release ships it, set it back to false so the byte-stability guard is on again. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5820355604
