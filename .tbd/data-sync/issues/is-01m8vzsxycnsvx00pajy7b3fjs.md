---
type: is
id: is-01m8vzsxycnsvx00pajy7b3fjs
title: "PR #354 A1: reopen and update fail when the advisory impact report cannot be computed"
kind: bug
status: closed
priority: 1
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
review: null
created_at: 2026-12-02T18:20:55.116Z
updated_at: 2026-12-02T19:05:37.135Z
closed_at: 2026-12-02T19:05:37.135Z
close_reason: "Fixed in 3d43ea3 on PR #354; dispositions: https://github.com/jlevy/tbd/pull/354#issuecomment-7355607336"
resolution: null
duplicate_of: null
---
High. reopen.ts:132-137, update.ts:204-224 and :528-549, review-impact.ts readImpactClosure. An unreadable record anywhere in the blocks closure (e.g. an orphaned dependency doctor reports as fixable) makes reopen, reopen --dry-run, and update --status fail with a review-impact error, though neither command read dependents before; the error names review impact on non-review commands and gives no doctor hint. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
