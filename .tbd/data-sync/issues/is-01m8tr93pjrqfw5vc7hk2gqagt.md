---
type: is
id: is-01m8tr93pjrqfw5vc7hk2gqagt
title: Make f09 readable and kind open-valued; renumber native comments to f10
kind: task
status: closed
priority: 1
version: 7
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels:
  - pr:355
dependencies:
  - type: blocks
    target: is-01m8tr9cbg5n89wwm85yrkk8rr
  - type: blocks
    target: is-01m8q8cs4vnmdhcr330z263r94
  - type: blocks
    target: is-01m8tr9rmkzfva13vdc0btw8gn
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
hold: null
hold_until: null
review: null
created_at: 2026-12-02T06:50:09.490Z
updated_at: 2026-12-03T00:12:16.875Z
started_at: 2026-12-02T07:16:00.348Z
closed_at: 2026-12-03T00:12:16.872Z
close_reason: "Implemented and reviewed in GitHub stack #360; PRs #354, #355, #357, and #358 merged with passing exact-head checks."
resolution: null
duplicate_of: null
---
Release A content (stack layer 2). Add f09 to FORMAT_HISTORY as readable while the migration target and fresh default stay f08; tests/tbd-format.test.ts:34 requires the published fallback pin to read CURRENT_FORMAT, so the target cannot move in the same release. Change kind from z.enum(KNOWN_KINDS) to an open string with known values (the pattern IssueDoc.role and IssueRef.kind already use). Make every kind consumer tolerant: issue-stats.ts:79 (unguarded kindCounts[issue.kind] += 1 yields NaN), board.ts:58 and web/client.ts:441 kind filters, config select.kinds and inbound as_kind (schemas.ts:589, 760). Keep --type validated against KNOWN_KINDS so a typo cannot mint a kind. Renumber the reserved native-comments format to f10 in docs/tbd-format-versioning.md, arch-native-comments.md, src/lib/native-comment.ts:1 and src/lib/integration-paths.ts:28.
