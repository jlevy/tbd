---
type: is
id: is-01m8wcmycmbv90zccvrad4cwap
title: "PR #357 A2: a pending decision with a mismatched approval cannot be re-approved, and the attempt reports success"
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wcmwzsbqdhc176892a578m
created_at: 2026-12-02T22:05:23.220Z
updated_at: 2026-12-02T22:05:23.220Z
---
review request skips a pending bead and update --review pending returns early in approveDecisionRelease, so a pending decision whose approval no longer matches its answer stays unreleased while both commands exit 0. Fix: treat pending-without-matching-approval as not released so both commands approve the current answer, or report that dependents stay blocked and name the command that approves.
