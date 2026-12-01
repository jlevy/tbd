---
type: is
id: is-01m8scrag6pmzss4cnx6jcb83k
title: "PR #351 C8: skip the cache save after an exact hit"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
created_at: 2026-12-01T18:09:30.629Z
updated_at: 2026-12-01T18:10:12.005Z
started_at: 2026-12-01T18:10:12.005Z
---
Low finding C8 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:286. Add steps.deps.outputs.cache-hit != 'true' to the save condition; entries are immutable, so the save cannot succeed and logs a warning.
