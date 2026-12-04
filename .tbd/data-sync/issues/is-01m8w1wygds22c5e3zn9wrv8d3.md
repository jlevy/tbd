---
type: is
id: is-01m8w1wygds22c5e3zn9wrv8d3
title: "PR #354 B5: a merge can build a schema-invalid bead and the next sync drops the other replica's write"
kind: bug
status: closed
priority: 1
version: 5
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8w1x1579m3wqbvj7mz7err3
  - type: blocks
    target: is-01m8x79r992nf9pt6xph21hxg4
parent_id: is-01m8w1wqg7qyhypbhm43cmxxt5
hold: null
hold_until: null
review: null
created_at: 2026-12-02T18:57:31.149Z
updated_at: 2026-12-04T03:13:55.729Z
started_at: 2026-12-03T05:51:00.635Z
closed_at: 2026-12-04T03:13:55.728Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
High, pre-existing, outside the diff. Closure fields of never-reviewed beads merge field by field (git.ts ~1288-1302, ~1379-1400): replica A reopens a closed duplicate, replica B re-closes it as duplicate of C2; merge yields open + duplicate_of, which IssueSchema rejects. First sync fails leaving MERGE_HEAD and UU; second sync exits 0, commits A's side (sync.ts ~903-921), and B's write is lost with an empty attic. Review: https://github.com/jlevy/tbd/pull/354#pullrequestreview-6156905183 (PR #354).
