---
type: is
id: is-01m9tsw1xx7pvbq9k4fd22cbt0
title: Update file-locking-and-concurrency docs with 1-syscall rename(stage, lock) pattern and strif.file_lock reference
kind: task
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-14T17:33:40.657Z
updated_at: 2026-12-14T17:33:40.657Z
---
Follow-up after jlevy/tbd#387 merges and jlevy/strif ships file_lock (dir_lock, local_file_lock): document the greenfield 1-syscall os.rename(populated_stage_dir, lock_path) acquisition simplification (eliminating empty-dir creation windows and empty-dir quarantine wrappers where no legacy empty-mkdir coexistence exists) in docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md and packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md, and cite jlevy/strif file_lock as the verified Python reference implementation.
