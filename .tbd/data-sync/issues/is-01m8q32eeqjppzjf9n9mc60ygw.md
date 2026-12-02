---
type: is
id: is-01m8q32eeqjppzjf9n9mc60ygw
title: "Decide: format coordination for open-valued kind (before f09 native comments, or with it)"
kind: task
status: closed
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32gv88t4vm3c2gskxbnrv
parent_id: is-01m8q32a0v47rvdxsdfb03sxzd
review: null
created_at: 2026-11-30T20:41:47.734Z
updated_at: 2026-12-02T06:48:49.064Z
closed_at: 2026-12-02T06:48:49.064Z
close_reason: Answered by the repo owner on 2026-12-02; the answer and its evidence are in each bead's notes.
resolution: null
duplicate_of: null
---
Spec Open Question 2. Blocks Phase 2.

## Notes

ANSWERED 2026-12-02 by repo owner: take f09 now for open-valued kind; renumber the native-comments candidate format to f10. Rationale: native comments are dormant with no activation path, so the reservation costs nothing to move; a universal format bump cannot sit behind an opt-in one (compatibility is index-ordered, tbd-format.ts:808-822). Sequencing is forced by tests/tbd-format.test.ts:34 (the published tbdFallbackVersion must read CURRENT_FORMAT): Release A ships f09 readable with the migration target still f08; a release at least 14 days later flips the target to f09 and re-pins the fallback to A. Evidence for needing a bump at all: a current f08 client silently SKIPS a bead with an unknown kind (one stderr line, exit 0), so the bead vanishes from list/ready, its blocks edges vanish, dependents look unblocked, and doctor misreports it as a sync problem; measured on 0.12.1 in a scratch repo.
