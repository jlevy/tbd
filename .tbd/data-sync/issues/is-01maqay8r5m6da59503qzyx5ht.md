---
type: is
id: is-01maqay8r5m6da59503qzyx5ht
title: Raise issue body limit to 256 KiB with configurable limits setting and read/write split
kind: feature
status: closed
priority: 2
version: 3
delegate: antigravity-bf0b9f08@spud10.local
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-25T19:30:43.075Z
updated_at: 2026-12-25T21:06:22.973Z
started_at: 2026-12-25T19:32:17.395Z
closed_at: 2026-12-25T21:06:22.973Z
close_reason: "Implemented configurable 256 KiB issue body limits (limits.max_body_bytes / limits.body_warn_bytes), decoupled read vs. write enforcement, updated docs/tests, and passed all 11 CI checks on PR #391 (commit b485a9f9)."
resolution: null
duplicate_of: null
---
Raise default description/notes limit from 50,000 chars to 256 KiB (262,144 UTF-8 bytes), expose configurable top-level limits.max_body_bytes and limits.body_warn_bytes in .tbd/config.yml backed by src/lib/settings.ts, decouple read vs. write enforcement (reads accept up to 8 MiB file bound), and emit a soft stderr warning above 64 KiB on write.
