---
type: is
id: is-01m8x8ca16x1k4ggpsknv1k92d
title: Translate canonical Beads dependency records during migration
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T06:10:00.357Z
updated_at: 2026-12-03T06:10:00.357Z
---
The bundled beads-sample export has 81 relationships using depends_on_id (70 blocks and 11 parent-child). The released importer and Release A still handle the legacy target form and explicit parent field. Track canonical edge direction, inverse blocked_by, parent-child translation, and preservation of preexisting native relationships on a repeated import. Add a real-export fixture assertion for readiness and hierarchy.
