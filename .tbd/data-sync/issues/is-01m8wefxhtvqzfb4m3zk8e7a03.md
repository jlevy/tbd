---
type: is
id: is-01m8wefxhtvqzfb4m3zk8e7a03
title: Measure and reduce zod's startup cost (~183 KB in the startup bundle)
kind: task
status: open
priority: 4
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T22:37:35.674Z
updated_at: 2026-12-02T22:37:35.674Z
---
zod 4 (8a14f4cf) adds ~12 ms and 183 KB to the startup bundle. Evaluate lazy schema construction or zod/mini.
