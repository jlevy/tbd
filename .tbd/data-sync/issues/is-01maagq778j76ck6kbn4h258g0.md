---
type: is
id: is-01maagq778j76ck6kbn4h258g0
title: Align flock vs mkdir_lock policy across tbd#387 and strif docs (remove split-brain disclaimer)
kind: task
status: open
priority: 1
version: 3
labels: []
dependencies:
  - type: blocks
    target: is-01maagq8214q3vnn2rhvwrrsrf
parent_id: is-01maagq6stkr5p29w9fcjfqttp
created_at: 2026-12-20T20:01:35.975Z
updated_at: 2026-12-20T20:53:25.385Z
---
HOLD until strif v4.0.0 stabilizes. Resolve the split-brain cross-repo disclaimer (guideline:38-39, research:16-18) by aligning tbd#387 (guideline, research brief, python-rules.md) with strif v4.0.0's unified 4-way workload framing (atomic replace without lock; local flock/F_OFD_SETLK/LockFileEx for known host-local paths with 4 hygiene rules; strif.mkdir_lock for shared/user-chosen/cross-platform mounts; DB/single-writer/CAS for hot contention or object storage).
