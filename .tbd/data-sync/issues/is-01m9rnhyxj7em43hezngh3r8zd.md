---
type: is
id: is-01m9rnhyxj7em43hezngh3r8zd
title: Harden lockfile.ts symlink checks (lstat), .released-* sidecars, and timeout holder metadata
kind: task
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-13T21:39:46.728Z
updated_at: 2026-12-13T21:39:46.728Z
---
Follow-up from PR #387 Review A5 (https://github.com/jlevy/tbd/pull/387#pullrequestreview-6322248287): (1) switch stat() to lstat() in lockfile.ts (:70, :223, :499, :740) so symlinks at <lock> or <lock>/owner are refused rather than followed; (2) include .released-* in SIDECAR_KINDS (:379) so doctor/listLockSidecars track failed Windows release cleanups; (3) surface holder host, PID, token, and age in LockAcquisitionError (:111-120) with safe inspect-before-clearing guidance.
