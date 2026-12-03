---
type: is
id: is-01m8wpv513tgev61f85zbem12s
title: Honor or retire the advertised create --from-file option
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T01:03:32.386Z
updated_at: 2026-12-03T01:03:32.386Z
---
The established create help and CLI manual advertise --from-file, and the flag bypasses the title requirement, but CreateHandler never reads options.fromFile. A file-only invocation reaches the issue writer without a title, and a title plus a file silently ignores the file. Implement documented YAML+Markdown creation or retire the flag and update the help. Cover a file-only invocation and precedence with explicit flags. Found while reviewing PR #362. Definitions can be authored today with --definition, --definition-path, and update --from-file.
