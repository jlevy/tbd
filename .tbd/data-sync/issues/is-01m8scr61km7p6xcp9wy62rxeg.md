---
type: is
id: is-01m8scr61km7p6xcp9wy62rxeg
title: "PR #351 B1: separate cache compatibility from cache trust"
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
created_at: 2026-12-01T18:09:26.067Z
updated_at: 2026-12-01T18:37:34.981Z
started_at: 2026-12-01T18:10:11.971Z
closed_at: 2026-12-01T18:37:34.981Z
close_reason: "PR #351 B1 was addressed in parallel by another session (f40af270, 1b90d7fc) and dispositioned at 1b90d7fc in https://github.com/jlevy/tbd/pull/351#issuecomment-7320762771; that session's bead tbd-0b7f tracks it."
resolution: duplicate
duplicate_of: is-01m8s3r2p416wa2mw9de21zhsy
---
High finding B1 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). packages/tbd/docs/guidelines/ci-and-gates-rules.md:247-248. A key selects compatible content; trust must cover every writer to the shared scope and their inputs. Keep dependency integrity checks enabled on restore.
