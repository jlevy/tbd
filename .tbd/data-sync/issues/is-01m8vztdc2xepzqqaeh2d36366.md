---
type: is
id: is-01m8vztdc2xepzqqaeh2d36366
title: "PR #354 A12: impact report header and rows go to different streams"
kind: bug
status: closed
priority: 3
version: 2
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8vzsee7sykbxdy93ktmjye9
review: null
created_at: 2026-12-02T18:21:10.914Z
updated_at: 2026-12-02T19:05:37.158Z
closed_at: 2026-12-02T19:05:37.158Z
close_reason: "Fixed in 3d43ea3 on PR #354; dispositions: https://github.com/jlevy/tbd/pull/354#issuecomment-7355607336"
resolution: null
duplicate_of: null
---
Low suggestion. renderAtRisk writes the header with output.warn (stderr) and rows with console.log (stdout). Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6146363160 (PR #354).
