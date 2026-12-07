---
type: is
id: is-01m98wgxyqsce9dxxhv7zs5kza
title: Enable default pull requests while keeping merge confirmation
kind: task
status: closed
priority: 2
version: 8
refs:
  - kind: pr
    url: https://github.com/jlevy/tbd/pull/384
    at: 2026-12-07T18:39:13.646Z
delegate: codex@spud10.local
labels: []
dependencies: []
hold: null
hold_until: null
review: null
review_changed_at: 2026-12-07T18:54:14.304Z
created_at: 2026-12-07T18:33:42.086Z
updated_at: 2026-12-07T18:54:14.304Z
started_at: 2026-12-07T18:33:52.010Z
closed_at: 2026-12-07T18:54:14.303Z
close_reason: null
resolution: null
duplicate_of: null
---
Record autonomous PR delivery for the tbd repository and retain the existing session confirmation before merging.

## Notes

Policy PR https://github.com/jlevy/tbd/pull/384 adds pr-delivery: autonomous and preserves github-merge: confirm-session. Commit 35853e9fdf40b634561bcf83b952e3cfb70a2b95 changes only AGENTS.md.

All 237 policy-related tests in five files passed. An isolated clone treating the change as its default branch reported autonomous pull request delivery and session confirmation before merging. The actual default branch continues to report ask for PR delivery until this change merges.

Exact-head hosted CI passed: https://github.com/jlevy/tbd/actions/runs/47892997950.

The user confirmed merging policy PR #384. Independent senior and authorization reviews cleared the pinned head. Merged to main as 5d38134163762893cdfecb2fb063abed7ef1f937. Fetched main and verified autonomous PR delivery and confirm-session merge policy.
