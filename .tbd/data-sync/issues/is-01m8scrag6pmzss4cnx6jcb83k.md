---
type: is
id: is-01m8scrag6pmzss4cnx6jcb83k
title: "PR #351 C8: skip the cache save after an exact hit"
kind: bug
status: closed
priority: 2
version: 3
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:09:30.629Z
updated_at: 2026-12-01T18:37:36.787Z
started_at: 2026-12-01T18:10:12.005Z
closed_at: 2026-12-01T18:37:36.787Z
close_reason: "PR #351 C8 fixed in f40af270 (another session's commit): the save step's if: requires steps.deps.outputs.cache-hit != 'true'. Verified at 3410652e against actions/cache save README."
resolution: null
duplicate_of: null
---
Low finding C8 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:286. Add steps.deps.outputs.cache-hit != 'true' to the save condition; entries are immutable, so the save cannot succeed and logs a warning.
