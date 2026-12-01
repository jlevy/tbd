---
type: is
id: is-01m8scra55xqkvxkd0x23sdnbr
title: "PR #351 C7: concurrency example cancels nothing for push runs on pull-request branches"
kind: bug
status: closed
priority: 2
version: 3
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:09:30.276Z
updated_at: 2026-12-01T19:14:34.341Z
started_at: 2026-12-01T18:10:12.002Z
closed_at: 2026-12-01T19:14:34.340Z
close_reason: "PR #351 C7: my fix fe7b87f9 was merged into b80633f5, whose resolution states the rule in the concurrency example and its lead-in. Another session addressed the same finding in parallel; its bead tbd-xkw5 tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnr1bhwsb3vb4h7v9zq7z
---
Low finding C7 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:437-445. With on: [push, pull_request], push runs fall to their own run_id group. Limit push to the default branch and release refs.
