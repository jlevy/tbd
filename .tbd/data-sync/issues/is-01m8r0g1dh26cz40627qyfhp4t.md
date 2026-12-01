---
type: is
id: is-01m8r0g1dh26cz40627qyfhp4t
title: Regenerate this repository’s managed agent files after v0.12.0 publishes
kind: task
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T05:16:01.838Z
updated_at: 2026-12-01T07:54:34.640Z
started_at: 2026-12-01T06:52:19.844Z
closed_at: 2026-12-01T07:54:34.639Z
close_reason: "Published 0.12.0 setup reproduced the exact f101 result. PR #352 merged as 1f8f2a91 after Astra senior and correctness reviews and seven hosted checks at a093e90d. Verified origin/main has the reviewed tree, all 11 f101 markers, f08 data, fallback 0.11.0, preserved policy and GitHub CLI preference, and no extra source changes."
resolution: null
duplicate_of: null
---
Run the exact published v0.12.0 release source build in an isolated worktree after npm and GitHub publication. Verify generated f101 files, preserved f08 data and policy grants, fallback pin, repeat setup, and exact CI. User authorized a separate PR and merge after verification.
