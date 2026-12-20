---
type: is
id: is-01maagq7kxvs9p5ad95mx2hvtz
title: Update tbd#387 references to released strif v4.0.0 and strip 41 dangling feature-branch SHAs
kind: task
status: open
priority: 1
version: 2
labels: []
dependencies:
  - type: blocks
    target: is-01maagq8214q3vnn2rhvwrrsrf
parent_id: is-01maagq6stkr5p29w9fcjfqttp
created_at: 2026-12-20T20:01:36.380Z
updated_at: 2026-12-20T20:01:36.832Z
---
HOLD until strif v4.0.0 is published on PyPI. In research-2026-12-13-file-locking-and-concurrency.md, replace all 41 occurrences of unmerged strif#17/metaproc branch SHAs (which squash-merging strif#17 orphans) with a single released strif v4.0.0 baseline. Update stale src/strif/dir_lock.py -> src/strif/mkdir_locking.py refs (research:385,898 and PR description), reflect final v4.0.0 API (no STRIF_LOCK_INSTANCE_ID, fsync=False default, LockHolderState, 3f0d1898 operator-release token rule), and verify all github.com/jlevy/strif links and anchors return 200 OK.
