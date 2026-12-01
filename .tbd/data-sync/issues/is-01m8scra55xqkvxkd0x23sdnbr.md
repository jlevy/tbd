---
type: is
id: is-01m8scra55xqkvxkd0x23sdnbr
title: "PR #351 C7: concurrency example cancels nothing for push runs on pull-request branches"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
created_at: 2026-12-01T18:09:30.276Z
updated_at: 2026-12-01T18:10:12.003Z
started_at: 2026-12-01T18:10:12.002Z
---
Low finding C7 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:437-445. With on: [push, pull_request], push runs fall to their own run_id group. Limit push to the default branch and release refs.
