---
type: is
id: is-01m8ywn157fyybr6tdm7pptfmq
title: Preserve allowed short IDs that overlap object property names
kind: bug
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T21:23:32.134Z
updated_at: 2026-12-03T21:23:32.134Z
---
The shared short-ID YAML serializer assigns IDs to a plain object. A key that overlaps a special object property can be lost when the mapping is saved, although the short-ID schema accepts it. Serialize arbitrary allowed keys without object property semantics and add a read/write round-trip regression. The serializer predates v0.13.0.
