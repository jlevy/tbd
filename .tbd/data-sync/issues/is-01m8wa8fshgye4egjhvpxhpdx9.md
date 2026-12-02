---
type: is
id: is-01m8wa8fshgye4egjhvpxhpdx9
title: "PR #357 B4: import writes decision beads into an f08 repository"
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wa85pmcnj9jghfbbkgry8z
created_at: 2026-12-02T21:23:37.905Z
updated_at: 2026-12-02T21:23:37.905Z
---
Medium. import.ts mapKind ~113 maps issue_type decision to decision (was task); workspace import (workspace.ts ~430, 442) has no format check. Review: https://github.com/jlevy/tbd/pull/357#pullrequestreview-6159241411 (PR #357).
