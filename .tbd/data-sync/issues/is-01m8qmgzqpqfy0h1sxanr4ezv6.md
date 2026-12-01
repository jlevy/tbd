---
type: is
id: is-01m8qmgzqpqfy0h1sxanr4ezv6
title: Report failed sync when a competing fetch leaves the tracking ref stale
kind: bug
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T01:46:49.971Z
updated_at: 2026-12-01T04:50:37.292Z
started_at: 2026-12-01T03:32:55.555Z
closed_at: 2026-12-01T04:50:37.291Z
close_reason: "Merged PR #350 as 24817cd2 after exact hosted CI run 46575938706 and senior, correctness, and follow-up reviews. Verified tracking-ref contention, unverified remote, explicit branch republish, and local-work preservation."
resolution: null
duplicate_of: null
---
The original v0.12.0 release PR #341 reports that tbd sync can say Already in sync while staying one commit behind when a competing doctor/fetch moves the remote tracking ref. The linked tbd-7ehz is absent from synchronized data. Capture a reproducible interleaving with temporary Git clones on the current client, distinguish it from the tracker-fold summary bug tbd-f99c, and preserve evidence before changing the release caveat. The documented workaround is to run tbd sync again.

## Notes

Reproduced on 03d32742 with two real Git fetches. While the second fetch held the remote-tracking transaction lock, the first returned a Git ref-lock error but tbd exited 0 and printed Already in sync one commit behind. Releasing the lock and retrying advanced to the advertised tip. Local candidate 6ec68a0a compares the newly observed remote commit with the local tracking ref after a failed fetch. It continues only when the expected commit is present. Regression red before the fix; 29 focused tests, 46 sync transcript cases, production audit, and repository quality checks passed after it.
