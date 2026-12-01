---
type: is
id: is-01m8scr7bx19xmv5hgntqzz23x
title: "PR #351 B4: keep sensitive contents out of cache paths"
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
created_at: 2026-12-01T18:09:27.421Z
updated_at: 2026-12-01T18:37:36.047Z
started_at: 2026-12-01T18:10:11.984Z
closed_at: 2026-12-01T18:37:36.046Z
close_reason: "PR #351 B4 was addressed in parallel by another session (f40af270, 1b90d7fc) and dispositioned at 1b90d7fc in https://github.com/jlevy/tbd/pull/351#issuecomment-7320762771; that session's bead tbd-da1z tracks it."
resolution: duplicate
duplicate_of: is-01m8s3r4tqpp74hax4mk9cv00r
---
Low finding B4 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). Exclude credentials, tokens, auth config, and confidential data; anyone who can open a PR can read base-branch caches.
