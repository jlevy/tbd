---
type: is
id: is-01m9tsw1xx7pvbq9k4fd22cbt0
title: Cite released strif.mkdir_lock in file-locking-and-concurrency docs
kind: task
status: open
priority: 3
version: 2
labels: []
dependencies: []
created_at: 2026-12-14T17:33:40.657Z
updated_at: 2026-12-15T01:37:04.405Z
---
Follow-up after jlevy/tbd#387 merges and jlevy/strif#17 releases strif.mkdir_lock (mkdir_lock, acquire_mkdir_lock, release_mkdir_lock, MkdirLock, LockTimeoutError): cite the released jlevy/strif mkdir_lock module as the verified zero-dependency Python reference implementation in docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md and packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md. (The 1-syscall os.rename(populated_stage_dir, lock_path) acquisition pattern and pre-rename tombstone mtime refresh are already documented in jlevy/tbd#387 commit 2af9079c.)
