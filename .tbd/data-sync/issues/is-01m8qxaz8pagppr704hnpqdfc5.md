---
type: is
id: is-01m8qxaz8pagppr704hnpqdfc5
title: "PR #350 B1: Surface a missing sync branch when no push occurs"
kind: task
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-01T04:20:50.069Z
updated_at: 2026-12-01T04:20:50.069Z
---
A confirmed deleted remote branch and stale tracking ref can suppress an otherwise empty push and report false success. Preserve first publish and deliberate deletion. Report the missing branch and how to explicitly publish again. Review B https://github.com/jlevy/tbd/pull/350#pullrequestreview-6125043357.
