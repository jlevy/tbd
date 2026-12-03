---
type: is
id: is-01m8x4jhc2tqcsqtnjrbnzfbkp
title: Preserve bead definitions on identity-matched Beads reimport
kind: bug
status: open
priority: 1
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T05:03:30.177Z
updated_at: 2026-12-03T05:03:30.177Z
---
Release A blocker found on main 70fc819d. When tbd import matches an existing bead by extensions.beads.original_id, packages/tbd/src/cli/commands/import.ts:620–643 writes a fresh convertIssue result and carries over only the version. A newer Beads JSONL row or --merge drops native inline or linked definitions on ordinary f08 beads. Inline documents may have no standalone copy. Preserve opaque definitions on identity-matched updates, whether recognized or future values, without carrying incompatible lifecycle or approval evidence across a changed status or kind. Add built-CLI regression coverage for a newer source row and --merge. Reconcile the master design’s reimport description and remove its stale references to the fixed tbd-0oz8 occupied-ID collision.
