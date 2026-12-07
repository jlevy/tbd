---
type: is
id: is-01m98wgxyqsce9dxxhv7zs5kza
title: Enable default pull requests while keeping merge confirmation
kind: task
status: in_progress
priority: 2
version: 6
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/384
    at: 2026-12-07T18:39:13.646Z
delegate: codex@spud10.local
labels: []
dependencies: []
hold: null
hold_until: null
review: pending
review_changed_at: 2026-12-07T18:48:48.899Z
created_at: 2026-12-07T18:33:42.086Z
updated_at: 2026-12-07T18:48:48.899Z
started_at: 2026-12-07T18:33:52.010Z
---
Record autonomous PR delivery for the tbd repository and retain the existing session confirmation before merging.

## Notes

Policy PR https://github.com/jlevy/tbd/pull/384 adds pr-delivery: autonomous and preserves github-merge: confirm-session. Commit 35853e9fdf40b634561bcf83b952e3cfb70a2b95 changes only AGENTS.md.

All 237 policy-related tests in five files passed. An isolated clone treating the change as its default branch reported autonomous pull request delivery and session confirmation before merging. The actual default branch continues to report ask for PR delivery until this change merges.

Exact-head hosted CI passed: https://github.com/jlevy/tbd/actions/runs/47892997950.
