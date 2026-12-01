---
type: is
id: is-01m8qmgzqpqfy0h1sxanr4ezv6
title: Verify sync lag when a concurrent fetch moves the tracking ref
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T01:46:49.971Z
updated_at: 2026-12-01T03:32:55.556Z
started_at: 2026-12-01T03:32:55.555Z
---
The original v0.12.0 release PR #341 reports that tbd sync can say Already in sync while staying one commit behind when a competing doctor/fetch moves the remote tracking ref. The linked tbd-7ehz is absent from synchronized data. Capture a reproducible interleaving with temporary Git clones on the current client, distinguish it from the tracker-fold summary bug tbd-f99c, and preserve evidence before changing the release caveat. The documented workaround is to run tbd sync again.
