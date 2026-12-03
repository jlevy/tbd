---
type: is
id: is-01m8x2vq6h5cw8drnt819hmx4e
title: Keep changes and watch batches bounded with inline bead documents
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-02-review-and-handoff-beads.md
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8wftv321rq6v3y3zqr0hade
hold: null
hold_until: null
review: null
created_at: 2026-12-03T04:33:33.904Z
updated_at: 2026-12-03T04:52:37.069Z
started_at: 2026-12-03T04:36:27.063Z
closed_at: 2026-12-03T04:52:37.068Z
close_reason: "Merged in GitHub stack #363 at 70fc819 after independent follow-up reviews and all ten hosted checks passed."
resolution: null
duplicate_of: null
---
Partition committed issue reads by Git blob size as well as object count. The former 128-object batch can exceed git cat-file output limits with valid 1 MiB inline definitions and break changes or watch across a repository.
