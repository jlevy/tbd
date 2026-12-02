---
type: is
id: is-01m8wa9fr20c3d0vaxjx54h2nq
title: cli-sync-attic-conflicts tryscript writes to the shared parent of its temp dir
kind: bug
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T21:24:10.626Z
updated_at: 2026-12-02T21:24:10.626Z
---
tests/cli-sync-attic-conflicts.tryscript.md uses ../origin-attic.git, ../sessionB and ../bead.txt, which resolve to /tmp/ and collide between concurrent tryscript runs (two worktrees running the suite at once): 7 cascading failures (Issue not found; can't cd to ../sessionB). Passes alone. Fix: create those beside a per-run directory, e.g. under the test's own temp dir.
