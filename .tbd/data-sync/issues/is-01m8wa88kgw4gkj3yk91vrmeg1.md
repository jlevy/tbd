---
type: is
id: is-01m8wa88kgw4gkj3yk91vrmeg1
title: "PR #357 B1: an approval outlives its release, so a tracker Done releases dependents"
kind: bug
status: open
priority: 1
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wa85pmcnj9jghfbbkgry8z
created_at: 2026-12-02T21:23:30.543Z
updated_at: 2026-12-02T21:23:30.543Z
---
High. Ambiguous review merge reblock (git.ts ~1312-1322) keeps approval (REVIEW_LIFECYCLE_FIELDS ~1036); a never-reviewed decision merges status and approval independently (~497-498); close --as duplicate keeps the old approval (issue-review.ts ~52, 78-85). A later tracker Done (sync-engine.ts ~344-351) then releases dependents. Review: https://github.com/jlevy/tbd/pull/357#pullrequestreview-6159241411 (PR #357).
