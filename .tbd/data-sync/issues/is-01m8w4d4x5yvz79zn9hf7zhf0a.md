---
type: is
id: is-01m8w4d4x5yvz79zn9hf7zhf0a
title: "PR #355 B3: inbound as_kind can import an unknown kind into an f08 repository"
kind: bug
status: open
priority: 1
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
created_at: 2026-12-02T19:41:19.141Z
updated_at: 2026-12-02T19:41:19.141Z
---
High. Config accepts any select.kinds / inbound.as_kind (schemas.ts ~598, ~769) regardless of format; the inbound import writes kind: as_kind as given (sync-engine.ts ~2033, integration-runner.ts ~609); released 0.11.0 then fails with a Zod dump or skips the bead. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6157614529 (PR #355).
