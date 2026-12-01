---
type: is
id: is-01m8scr7bx19xmv5hgntqzz23x
title: "PR #351 B4: keep sensitive contents out of cache paths"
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
created_at: 2026-12-01T18:09:27.421Z
updated_at: 2026-12-01T18:10:11.984Z
started_at: 2026-12-01T18:10:11.984Z
---
Low finding B4 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). Exclude credentials, tokens, auth config, and confidential data; anyone who can open a PR can read base-branch caches.
