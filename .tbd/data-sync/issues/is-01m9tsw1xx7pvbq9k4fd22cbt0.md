---
type: is
id: is-01m9tsw1xx7pvbq9k4fd22cbt0
title: Deduplicate general file-locking research and cite strif v4.0.0 mkdir_lock
kind: task
status: open
priority: 3
version: 4
labels: []
dependencies: []
created_at: 2026-12-14T17:33:40.657Z
updated_at: 2026-12-19T16:30:48.584Z
---
Follow-up after jlevy/strif#17 merges and strif v4.0.0 ships with strif.mkdir_lock (LOCK_INFO_FILE_NAME = lock_info.json, mkdir_lock/v1.0) and docs/mkdir-lock-reference.md: (1) remove duplicated general cross-platform file-locking research from docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md (keeping only tbd-specific lockfile.ts, doctor.ts, data-sync-epoch.ts, and bounded-file.ts analysis) and link directly to https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md; (2) cite released strif >= 4.0.0 (strif.mkdir_lock) as the verified zero-dependency Python reference implementation in packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md.
