---
type: is
id: is-01maqdmvgznypnjv3086rajz9q
title: "PR #390 A4: Require containment across every path component"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:00.348Z
updated_at: 2026-12-25T21:17:11.088Z
started_at: 2026-12-25T20:18:20.875Z
closed_at: 2026-12-25T21:17:11.088Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
High, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/filesystem-rules.md:280

The new shorthand `openat` with `O_NOFOLLOW` only rejects a symlink in the final component. Intermediate components can still leave the intended root. [Linux open(2)](https://man7.org/linux/man-pages/man2/openat.2.html)

Fix: Specify a validated component-by-component walk using directory descriptors, or a kernel-enforced `openat2` policy.
