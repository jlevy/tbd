---
type: is
id: is-01m8w93adsq6jp3rz4nx30g8q3
title: "PR #355 A8: docs and comments still describe kind as a closed enum"
kind: bug
status: closed
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8w4d0r5hd2dvrft980g8527
review: null
created_at: 2026-12-02T21:03:19.993Z
updated_at: 2026-12-02T22:23:58.246Z
closed_at: 2026-12-02T22:23:58.246Z
close_reason: Fixed in 58dd3ef (jlevy/tbd#355 review A dispositions); CI green
resolution: null
duplicate_of: null
---
Medium. tbd-design.md ~1540 shows z.enum, ~1624-1627 says the schema enum derives from KNOWN_KINDS; kinds.ts header claims the board validates against the registry and that it is the only place kinds are spelled (F08_KINDS in tbd-format.ts also is); kinds.ts:4 and schemas.ts:147 say open from f09 though reads accept any kind on every format and only writes are gated. Review: https://github.com/jlevy/tbd/pull/355#pullrequestreview-6158476589 (PR #355).
