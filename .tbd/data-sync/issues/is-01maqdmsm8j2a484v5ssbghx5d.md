---
type: is
id: is-01maqdmsm8j2a484v5ssbghx5d
title: "PR #390 A1: Keep the recovery copy before touching a damaged worktree"
kind: bug
status: closed
priority: 0
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:17:58.407Z
updated_at: 2026-12-25T21:17:11.069Z
started_at: 2026-12-25T20:18:20.812Z
closed_at: 2026-12-25T21:17:11.069Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Blocker, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/tbd-sync-troubleshooting.md:268

The fallback runs `rm -rf` if `doctor --fix` fails, including when it deliberately stops because it could not back up the only copy of unsynced bead writes. The save instruction follows the deletion. `packages/tbd/src/file/git.ts:3623` makes the backup a precondition.

Fix: Delete the manual removal recipe. Preserve the surviving worktree, resolve the backup failure, and rerun `tbd doctor --fix`.
