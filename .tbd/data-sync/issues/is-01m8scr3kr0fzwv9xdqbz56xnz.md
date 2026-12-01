---
type: is
id: is-01m8scr3kr0fzwv9xdqbz56xnz
title: "PR #351 A1: use one event predicate for the concurrency group and cancellation"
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
created_at: 2026-12-01T18:09:23.575Z
updated_at: 2026-12-01T18:37:33.189Z
started_at: 2026-12-01T18:10:11.955Z
closed_at: 2026-12-01T18:37:33.189Z
close_reason: "PR #351 A1 was addressed in parallel by another session (f40af270, 1b90d7fc) and dispositioned at 1b90d7fc in https://github.com/jlevy/tbd/pull/351#issuecomment-7320761373; that session's bead tbd-qzrr tracks it."
resolution: duplicate
duplicate_of: is-01m8s3q98vrtvkf6cfebyxn31q
---
Medium finding A1 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405296). packages/tbd/docs/guidelines/ci-and-gates-rules.md:443. pull_request_target shares a pull_request run's group because both carry the PR number. Key the group on event_name == 'pull_request' and give PR and per-run namespaces distinct prefixes.
