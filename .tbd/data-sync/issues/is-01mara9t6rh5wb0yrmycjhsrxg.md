---
type: is
id: is-01mara9t6rh5wb0yrmycjhsrxg
title: "PR #391 B4: readIssueFileWithinLimit omits lstat/O_NOFOLLOW/O_NONBLOCK before open"
kind: bug
status: closed
priority: 1
version: 3
delegate: antigravity-70456be8@spud10.local
labels: []
dependencies: []
parent_id: is-01mara7ebqbh8r2rp1nv2c53cy
hold: null
hold_until: null
review: null
created_at: 2026-12-26T04:38:47.255Z
updated_at: 2026-12-26T05:29:34.420Z
started_at: 2026-12-26T04:44:25.674Z
closed_at: 2026-12-26T05:29:34.420Z
close_reason: "Fixed in PR #391 commit f22cf1c7f58023278e3d2c32948ceb6eec0b8520; all 11/11 CI checks passed (run 51901993060) and disposition replies posted."
resolution: null
duplicate_of: null
---
Severity: High. Review B: https://github.com/jlevy/tbd/pull/391#pullrequestreview-6512363677. Files: packages/tbd/src/file/storage.ts:78-115
