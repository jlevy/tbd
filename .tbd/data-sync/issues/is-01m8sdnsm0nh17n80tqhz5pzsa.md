---
type: is
id: is-01m8sdnsm0nh17n80tqhz5pzsa
title: "PR #351 C9: Refresh merge-tree checks before overlapping PR merges"
kind: bug
status: in_progress
priority: 3
version: 2
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T18:25:36.376Z
updated_at: 2026-12-01T18:25:44.580Z
started_at: 2026-12-01T18:25:44.579Z
---
PR #351 review C. review-and-merge-prs.md:474. Add fresh git merge-tree --write-tree validation against current pinned heads before each merge. Test the command against scoped heads. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843
