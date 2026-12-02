---
type: is
id: is-01m8wefqdcvx09tq8k2365stqb
title: Investigate ~2 s list/show/search/stats on a 5K-issue repo
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T22:37:29.388Z
updated_at: 2026-12-02T22:37:29.388Z
---
The rewritten benchmark (claude/cli-startup) loads 5,000 real issues: list, show, search and stats each take ~2 s and doctor 2.4 s. The research doc's 80-93 ms figures came from the old benchmark, which wrote issues to .tbd/issues/ (no longer read) and measured an empty repo. Profile and fix; correct the research doc.
