---
type: is
id: is-01m8x4mk2f3r9xqfwspprvdn9w
title: Fail Beads import when decision records make the store unreadable
kind: bug
status: closed
priority: 1
version: 4
delegate: codex@spud10
labels: []
dependencies:
  - type: blocks
    target: is-01m8x79r992nf9pt6xph21hxg4
hold: null
hold_until: null
review: null
created_at: 2026-12-03T05:04:37.452Z
updated_at: 2026-12-04T03:13:55.756Z
started_at: 2026-12-03T05:51:00.660Z
closed_at: 2026-12-04T03:13:55.756Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
Release-audit finding at main 70fc819d. listIssues throws InvalidDecisionDataError for malformed answer or approval so callers do not operate on an incomplete dependency graph. Beads import catches it in loadExistingIssues and treats the existing repository as empty, then allocates new internal IDs for matching imports. The prefix may already have been rewritten. Load existing issues and mappings before mutating prefix or files, propagate the invalid-decision diagnostic, and test that a healthy matched Beads import refuses without changing config, mappings, or records when another issue has invalid decision data. Coordinate with tbd-0avb and tbd-lgtd.
