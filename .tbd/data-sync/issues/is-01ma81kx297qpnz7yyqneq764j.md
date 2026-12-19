---
type: is
id: is-01ma81kx297qpnz7yyqneq764j
title: "lockfile.ts does not meet the file-locking guideline invariants: unguarded .released-<token> release target, no hazard guards for tombstone pruning, no FIFO or reparse-point refusal (extends tbd-7253)"
kind: task
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-19T20:59:09.769Z
updated_at: 2026-12-19T20:59:09.769Z
---
From tbd PR #387 review B finding B2 (https://github.com/jlevy/tbd/pull/387#pullrequestreview-6426115386). packages/tbd/src/utils/lockfile.ts:560-565 releases by renaming to a separate ${lockPath}.released-<token> path with no hazard guard; tombstone pruning (doctor.ts clearableLockSidecars) has no hazard guards; no FIFO (O_NONBLOCK + S_ISREG) or NTFS reparse-point refusal. tbd-7253 covers only lstat, .released-* enumeration, and timeout holder metadata. Waits on: a tbd runtime PR (outside docs PR #387). Copied from strif-tracker bead strif-qpfi.
