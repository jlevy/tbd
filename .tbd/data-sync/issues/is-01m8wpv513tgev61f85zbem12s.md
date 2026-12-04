---
type: is
id: is-01m8wpv513tgev61f85zbem12s
title: Honor or retire the advertised create --from-file option
kind: bug
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-03T01:03:32.386Z
updated_at: 2026-12-04T03:13:55.783Z
started_at: 2026-12-03T05:51:00.681Z
closed_at: 2026-12-04T03:13:55.783Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
The established create help and CLI manual advertise --from-file, and the flag bypasses the title requirement, but CreateHandler never reads options.fromFile. A file-only invocation reaches the issue writer without a title, and a title plus a file silently ignores the file. Implement documented YAML+Markdown creation or retire the flag and update the help. Cover a file-only invocation and precedence with explicit flags. Found while reviewing PR #362. Definitions can be authored today with --definition, --definition-path, and update --from-file.
