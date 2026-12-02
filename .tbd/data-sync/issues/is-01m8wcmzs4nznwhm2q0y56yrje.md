---
type: is
id: is-01m8wcmzs4nznwhm2q0y56yrje
title: "PR #357 A3: tests do not prove several claims (misnamed tests, tracker Done keeps approval, close/update/reopen approval cases)"
kind: task
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wcmwzsbqdhc176892a578m
created_at: 2026-12-02T22:05:24.644Z
updated_at: 2026-12-02T22:05:24.644Z
---
Rename decision-state.test.ts:137 and cli-decision.test.ts:119 to match what they drive. Add: pulled Done on a tentatively approved decision keeps its approval; close as completed with an answer approves and releases; update --status closed approves; reopen clears and reblocks; answer change on a decided decision refused; update --answer --dry-run refuses as the real run does; multi-ID review request refuses before writing.
