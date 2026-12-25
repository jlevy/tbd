---
type: is
id: is-01maqdn6yek0bp68zfwamj4j83
title: "PR #390 A22: Correct the Convex hard limits and distinguish caller timeouts"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:12.045Z
updated_at: 2026-12-25T21:17:11.185Z
started_at: 2026-12-25T20:18:21.051Z
closed_at: 2026-12-25T21:17:11.185Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/convex-limits-best-practices.md:165

Official limits give Node actions 25 minutes, action logs 1,024 lines, and no specific HTTP action request-size cap. Some callers stop waiting after five minutes while the action continues, which matters before retrying side effects. [Convex limits](https://docs.convex.dev/production/state/limits)

Fix: Update lines 165, 172 and 203–204 and remove or align repeated summaries.
