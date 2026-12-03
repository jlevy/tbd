---
type: is
id: is-01m8x4jj4qp6v8swfnfchfj0nf
title: Prove bead definitions survive the packed f08 upgrade round trip
kind: task
status: in_progress
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8x79r992nf9pt6xph21hxg4
hold: null
hold_until: null
created_at: 2026-12-03T05:03:30.966Z
updated_at: 2026-12-03T05:51:08.072Z
started_at: 2026-12-03T05:51:00.687Z
---
The packed upgrade gate at packages/tbd/scripts/validate-upgrade-package.mjs:1527–1610 compares old and candidate parser round trips for descriptions and holds, but the three fixtures have no definition. Release A allows included documents on existing f08 kinds, so verify exact inline Markdown with BOM, CRLF or trailing blank lines through a real published f08 writer and back to the candidate. Cover the linked definition path and branch as metadata. Preserve the existing 0.7.0 and latest f08 baseline checks.
