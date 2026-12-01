---
type: is
id: is-01m8scrx9bj7sac170scqrbxeb
title: "review-and-merge-prs: re-run git merge-tree at current heads before merging PRs that overlap"
kind: task
status: open
priority: 3
version: 1
labels:
  - review
dependencies: []
created_at: 2026-12-01T18:09:49.867Z
updated_at: 2026-12-01T18:09:49.867Z
---
From PR #351 review C, suggestion C9 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). The 'Overlapping files' bullet in packages/tbd/docs/shortcuts/standard/review-and-merge-prs.md:474 says PRs touching the same files merge in dependency order, with the later one re-addressed after the earlier merges. It does not say how to detect a conflict before merging, and nothing in packages/tbd/docs mentions git merge-tree. Add: before each merge, run 'git merge-tree --write-tree <base> <head>' at the current heads of the overlapping PRs, because a clean result at an earlier head is not evidence. Observed on a downstream project: one review found no conflicts between two open PRs, and one round later another review found a textual conflict at the new heads. Kept out of PR #351, whose scope is ci-and-gates-rules; PR #351's 'Considered and Dropped' section records the lesson as not CI-specific. Run the review-lifecycle contract tests (tests/review-lifecycle-contract.test.ts, tests/policy-grants-docs.test.ts) after the edit.
