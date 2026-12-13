---
type: is
id: is-01m9qxhq13278wbgrch6axm4fe
title: Record boot ID, PID namespace, and process start time in lockfile owner metadata
kind: task
status: open
priority: 2
version: 2
spec_path: docs/project/specs/active/plan-2026-08-28-sync-convergence-and-stability.md
labels: []
dependencies:
  - type: blocks
    target: is-01m017q7z7fq1p6b1zdqya2xd0
parent_id: is-01m14yzbwwg92e5k7z7d4kyn00
created_at: 2026-12-13T14:40:12.820Z
updated_at: 2026-12-13T14:41:33.607Z
---
Prerequisite safety gate for fast same-host dead-PID reclaim (`tbd-iiys`).

`packages/tbd/src/utils/lockfile.ts:287-299` (`ownerIsDefinitelyDead`) currently checks only `owner.host === hostname()` and `process.kill(owner.pid, 0) -> ESRCH`, while the owner record (`lockfile.ts:246-253`) stores only `{version, token, host, pid}`.

Reproduced in #386 review (https://github.com/jlevy/tbd/issues/386#issuecomment-7673842082 B1): two processes sharing a mount and hostname in separate PID namespaces (`unshare --pid`) both entered `withLockfile` concurrently once the holder stalled past `staleMs`. Moving `ownerIsDefinitelyDead` ahead of the `staleMs` age gate without strengthening owner identity removes the heartbeat/age shield and triggers immediate two-holder entry on first contention (containers with `--uts=host` or fixed hostname, WSL and Windows on one checkout, cloned VMs). Without process start time and boot identity, PID reuse after reboot or in low-PID containers can also wedge recovery indefinitely.

Required change:
- Record boot identity, process start time, and (on Linux) PID-namespace identity alongside `host` and `pid` in `LockOwnerRecord`.
- Treat an owner as dead only when every recorded scope field matches the waiter's view and the platform liveness probe confirms the process is absent; fail closed on any mismatch or missing field (including legacy v1 records).
- Add regression tests covering cross-PID-namespace contention and PID reuse before lifting the age gate in `tbd-iiys`.
