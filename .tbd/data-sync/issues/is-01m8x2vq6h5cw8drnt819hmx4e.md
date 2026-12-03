---
type: is
id: is-01m8x2vq6h5cw8drnt819hmx4e
title: Keep changes and watch batches bounded with inline bead documents
kind: bug
status: in_progress
priority: 1
version: 2
spec_path: docs/project/specs/active/plan-2026-12-02-review-and-handoff-beads.md
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8wftv321rq6v3y3zqr0hade
hold: null
hold_until: null
created_at: 2026-12-03T04:33:33.904Z
updated_at: 2026-12-03T04:36:27.064Z
started_at: 2026-12-03T04:36:27.063Z
---
Partition committed issue reads by Git blob size as well as object count. The former 128-object batch can exceed git cat-file output limits with valid 1 MiB inline definitions and break changes or watch across a repository.
