---
type: is
id: is-01m8vzt7xs07zvgyrhvmpb6fwx
title: "PR #354 A8: partial-failure reporting of redirected and at_risk"
kind: bug
status: closed
priority: 3
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
review: null
created_at: 2026-12-02T18:21:05.337Z
updated_at: 2026-12-02T19:05:38.352Z
closed_at: 2026-12-02T19:05:38.352Z
close_reason: "Declined on PR #354 with reasons in the disposition reply: https://github.com/jlevy/tbd/pull/354#issuecomment-7355607336"
resolution: canceled
duplicate_of: null
---
Low. close.ts redirected lists dependents of duplicates whose close failed; retry reports none; update follow-on write failure (update.ts:373-383) loses at_risk after the re-blocking write landed. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
