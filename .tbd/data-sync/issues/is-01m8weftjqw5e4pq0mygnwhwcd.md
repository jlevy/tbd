---
type: is
id: is-01m8weftjqw5e4pq0mygnwhwcd
title: Cache resolveGitCommonDir to cut git subprocesses on list
kind: task
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T22:37:32.631Z
updated_at: 2026-12-02T22:37:32.631Z
---
list spawns git subprocesses per invocation since 8d708db4; cache the common-dir resolution per process.
