---
type: is
id: is-01maagq7kxvs9p5ad95mx2hvtz
title: Update tbd#387 references to released strif v4.0.0 and strip 41 dangling feature-branch SHAs
kind: task
status: open
priority: 1
version: 3
labels: []
dependencies:
  - type: blocks
    target: is-01maagq8214q3vnn2rhvwrrsrf
parent_id: is-01maagq6stkr5p29w9fcjfqttp
created_at: 2026-12-20T20:01:36.380Z
updated_at: 2026-12-20T20:53:25.986Z
---
HOLD until strif v4.0.0 publishes to PyPI. In research-2026-12-13-file-locking-and-concurrency.md, replace all 41 occurrences of unmerged strif#17/metaproc branch SHAs (orphaned by squash-merging strif#17) with a single released strif v4.0.0 baseline. Update stale src/strif/dir_lock.py -> src/strif/mkdir_locking.py refs, update protocol description from lock_info.json + stale-*/guard-* to <lock>/owner-<token>.json + .<lock>.locktmp/retire-<attempt_id>.json (shrinking Invariants 3 & 4 and Quick-Scan/Test checklists), reflect final v4.0.0 API (no STRIF_LOCK_INSTANCE_ID, fsync=False default, LockHolderState, 7 top-level exports, PID-namespace fork generation P1, token-bound operator release), and verify all github.com/jlevy/strif links return 200 OK.
