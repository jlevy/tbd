---
title: File Locking and Filesystem Concurrency Guidelines
description: 'Language-neutral guidelines for coordinating concurrent writers across processes, hosts, and network filesystems: when to avoid locks, when kernel locks (flock/LockFileEx) are safe versus opt-in, portable mkdir locks, lease fencing, and concurrency testing. Load when code adds a lock, a shared ledger, a staging sweeper, or multi-process file state.'
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
examples:
  - Add file locking or prevent concurrent writes
  - Is flock safe on NFS?
  - Design multi-process or multi-host shared file state
---
# File Locking and Filesystem Concurrency Guidelines

Single-file atomic publication, visibility versus crash durability, cross-device moves,
and commit-boundary failure injection belong to `filesystem-rules`. This document
governs coordination *between* concurrent writers across threads, processes, hosts, and
network filesystems.

The default is explicit: **do not use OS advisory locks (`flock`, `fcntl`, `lockf`,
`filelock`, or `portalocker`) unless you have confirmed that every contender runs on one
host and locks the same fixed host-local file path.** Shared network mounts—NFS (such as
GCP Filestore, AWS EFS, or cluster home directories) and SMB—are common enough that
designs should eliminate locks first, use kernel locks only on verified single-host
paths, and use portable `mkdir` locks or a transactional store whenever storage may be
shared.

Kernel, runtime, and filesystem source evidence lives in the
[file locking and concurrency research brief](https://github.com/jlevy/tbd/blob/main/docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md).

**Related**:

- `filesystem-rules` (five atomic write contracts, visibility versus durability,
  cross-device moves, and commit-boundary failure injection)
- `error-handling-rules` (fail-loud behavior, no silent catch-and-continue, and honest
  partial failure)
- `general-testing-rules` (fixture isolation and deterministic test design)
- `code-review-rules` (severity vocabulary and concurrency quick-scan checks)

## Decide Whether You Need a Lock

Choose by who contends and what invariants must hold, in order:

1. **Prefer one writer process.** Route writes through a single owner daemon or queue
   before introducing filesystem coordination.
2. **Prefer a lock-free storage layout.** Partition by key, write immutable or
   generation-numbered files, or give each writer its own append log.
3. **If all contenders are confirmed to run on one host**, use the OS kernel lock
   (`flock` or Windows `LockFileEx`, directly or via a wrapper) on a dedicated writable
   regular file at a fixed host-local path that every contender computes identically.
4. **If contenders may span hosts on a shared POSIX mount (NFS or SMB), or local-only
   storage cannot be confirmed**, use a portable `mkdir` lock—either with automatic
   reclaim disabled, or by vendoring a tested fail-closed implementation along with its
   race tests. Never hand-roll stale-lock recovery from prose.
5. **If the workload needs high-frequency multi-host coordination or runs over object
   storage (including object-store FUSE mounts)**, use a transactional database or
   native object-store conditional writes (`ifGenerationMatch` on GCS, `If-None-Match`
   on S3).

| Workload | Preferred Choice | Condition |
| --- | --- | --- |
| Single writer feasible | Owner daemon or queue | No concurrent filesystem writers |
| Independent keys, immutable outputs, or append logs | Lock-free layout | Verify whether last-write-wins is acceptable |
| Read-only views over locked writers | Lock-free reader with atomic epoch fence | Writers hold a mutex; readers retry on contention |
| Confirmed single-host exclusion | Kernel lock on a fixed host-local regular file | Do not use `$TMPDIR` or multi-threaded `fcntl`/`lockf` |
| Shared POSIX mount (NFS, SMB) or unverified path | Portable `mkdir` lock (no reclaim or vendored hardened protocol) | Never break live locks by age alone; include operator recovery |
| High-frequency multi-host writes or object storage | Transactional DB or object-store CAS | Do not stretch filesystem locks or object-store FUSE |

## Design the Lock Away Before Adding One

Before adding a mutex, check four lock-free layouts:

- **One file per key** (sharded directory, same-directory temp and replace): safe
  without a lock only when each key has one owner, writes are idempotent, or whole-value
  last-write-wins is valid.
  NFS readers on other clients can hit `ESTALE` or `ENOENT` on replacement and should
  retry; Windows writers hit `EPERM`, `EACCES`, or `EBUSY` while another handle lacks
  `FILE_SHARE_DELETE` (including Python’s default `open()`) and need bounded retries.
- **Write-once or content-addressed artifacts:** stage beside the destination and commit
  with an atomic no-replace primitive (`renameat2(RENAME_NOREPLACE)` on Linux /
  `renameatx_np(RENAME_EXCL)` on macOS where supported, or `link(2)` followed by
  `unlink(temp)` on POSIX and NFS, noting that a crash before `unlink` can leave a
  residual staging link).
- **Create-only generation files for lock-free read-modify-write:** commit `key/000123`
  with a no-replace primitive; the loser re-reads the winning generation and retries.
- **Per-writer append logs:** give each writer its own append file and merge on read.
  Do not rely on `O_APPEND` from multiple NFS clients to one shared file: NFS has no
  wire-level append RPC, so clients revalidate `i_size` and send `WRITE` at that
  explicit offset, letting concurrent clients overwrite each other’s bytes.

Whenever a read-modify-write path reads prior state before writing, treat **only**
`ENOENT` as absent state.
Catching broader exceptions turns transient I/O, permission, or parse failures into
silent overwrites with defaults.

## Keep Readers Lock-Free Over Locked Writers

Multi-file snapshot readers (web views, status commands) should never take the writer
mutex or fail on read-only mounts.
Pair the writer mutex with an atomically replaced persistent seqlock epoch file:

1. Inside the writer mutex, write `active:<unique-id>` before mutating shared files.
2. Still inside the writer mutex after mutations finish, write
   `quiescent:<same-unique-id>`, then release the mutex.
3. Readers verify that the writer lock is absent and observe the identical
   `quiescent:<id>` token before and after reading a private candidate snapshot.

On `active`, a held lock, or a changed epoch, keep the last accepted snapshot and retry
later with a bound. A crashed writer leaves `active` on disk until the next writer
completes; readers must tolerate that without tearing or spinning.

## Use Kernel Locks Only on Verified Single-Host Local Paths

When every contender shares one host, a kernel lock (`flock(2)`, Windows `LockFileEx`,
or `filelock`) is the simplest crash-safe primitive because the kernel releases it on
process exit or `SIGKILL`, avoiding stale-lock recovery.

Hold four preconditions:

- **Agree on one fixed host-local path.** Do not assume `$TMPDIR` is shared across users
  (macOS `/var/folders`), systemd `PrivateTmp` units, or containers; a mismatched path
  excludes nobody.
- **Lock a dedicated writable regular file**, never a directory descriptor and never a
  data file replaced via `rename(2)` (which creates a new inode).
- **Avoid `fcntl(F_SETLK)` and `lockf(3)` in multi-threaded processes.** POSIX locks are
  per-process on every filesystem: two threads or fds in one process do not exclude each
  other, and closing *any* fd to that inode drops all of the process’s locks.
  `flock(2)` belongs to the open file description, so each contender must open its own
  fd (shared fds, `dup`, and `fork` do not exclude).
  `F_OFD_SETLK` (POSIX.1-2024) fixes `fcntl`’s per-process and close-any-fd bugs on
  Linux and macOS (and illumos/NetBSD), but is unavailable on Windows and some BSDs (and
  still shares kernel locks’ network-mount caveats).
- **Never probe `flock` non-blockingly as a liveness check before recursive deletion.**
  Any fallback to host-local locking turns a staging sweeper into live-data destruction.

Do not use kernel locks on NFS, SMB, or unverified user paths: on Linux NFS, `flock` on
a directory fd never contacts the server (`nfs_dir_operations` has no `.flock` handler)
and succeeds silently as a host-local lock; on NFS regular files, `flock` is emulated
via server byte-range locks (`flock` and `fcntl` interact, and `LOCK_EX` needs a
writable fd—`EBADF` on NFSv4 regular files); `nolock` and `local_lock=flock`/`all`
silently degrade to host-local; and an NFSv3 client hard crash leaves NLM locks held
until the client reboots and notifies via `statd` or an admin clears them (the NLM grace
period is for *server* restart; NFSv4 frees locks on lease expiry).

## Use a Portable mkdir Lock for Shared POSIX Mounts

`mkdir(2)` is server-atomic (`EEXIST`) across macOS, Linux, Windows NTFS, SMB, and
NFSv3/NFSv4. Two boundaries apply:

- **NFS `MKDIR` liveness caveat (RFC 1813 §4.3):** `MKDIR` is non-idempotent; if a reply
  is lost and a retry misses the server’s duplicate-request cache, the creator gets
  `EEXIST` and leaves an empty orphan directory.
  Safety holds; liveness relies on empty-directory recovery or operator cleanup.
- **Avoid `link(2)` in portable lock protocols:** unlike regular-file create-only
  commits, hard links fail on FAT/exFAT, some SMB shares, and `gcsfuse` (`ENOSYS`).
  `mkdir` and directory `rename` work across macOS, Linux, Windows, SMB, and NFS (not
  object-store FUSE mounts; see below).

**Do not hand-roll stale-lock recovery from prose.** Either use a simple `mkdir` lock
with automatic reclaim off (`stale_threshold = None`, operator clears), or vendor a
tested implementation with its race tests enforcing six invariants:

1. **Install owner before entering:** build a non-empty sidecar directory containing
   `{version, token, host, pid, ...}`, win `mkdir(<lock>)`, and `rename` the sidecar to
   `<lock>/owner` before entering the critical section.
   Because `<lock>/owner` is a non-empty directory, a delayed installer cannot overwrite
   a successor.
2. **Refuse symlinks and non-directories at `<lock>`:** check without following symlinks
   (`lstat`) before inspecting or removing anything so a symlink on a shared mount
   cannot redirect deletion outside the lock.
3. **Release by rename:** verify `<lock>/owner` matches this holder’s token,
   `rename(<lock>, <lock>.released-<token>)`, then best-effort delete the sidecar.
   Never `unlink(owner)` then `rmdir(<lock>)` in place (a crash or Windows `EBUSY`
   between them strands an ownerless lock).
   Because verification and `rename` are separate syscalls, external removal or a
   false-death probe in between can still displace a successor; this release path
   depends on never automatically reclaiming a live holder.
4. **Quarantine dead locks by deterministic owner token:** reclaim via
   `rename(<lock>, <lock>.stale-<owner.token>)` and retain the non-empty tombstone so a
   delayed second waiter targets the occupied path and cannot displace a successor.
   Using separate `.released-<token>` and `.stale-<token>` targets prevents ABA **only
   when automatic reclaim is restricted to proven-dead owners**—under a timed lease, a
   live holder finishing normally to `.released-<token>` leaves `.stale-<token>`
   unoccupied for a delayed waiter to evict the successor.
   Name the pruning owner for sidecars (`.owner-*`, `.released-*`, `.stale-*`), prune
   `.stale-*` tombstones only when older than the longest acquisition timeout plus a
   wide safety margin, and document that pruned-tombstone ABA safety is time-bounded.
5. **Fail loud on timeout and non-`EEXIST` errors:** never proceed unlocked on timeout,
   and never spin on `EACCES`, `EPERM`, `ENOSPC`, or `EROFS` (except the bounded ~1s
   Windows NTFS delete-pending `EPERM` retry window).
6. **Keep in-process locks optional and fork-safe:** `mkdir` already excludes threads in
   one process. Any in-process mutex or token map added to cut polling must be keyed on
   the resolved canonical path, never held across `fork()`, and reset in child
   processes.

## Prove Death Before Reclaiming—Never Break a Lock by Age Alone

Age-only reclaim evicts live holders paused by laptop sleep, `SIGSTOP`, GC, or an NFS
stall.

- **Scope PID probes to one PID namespace and one boot.** Matching only
  `host == hostname()` and `kill(pid, 0) → ESRCH` is unsafe across containers sharing a
  mount and hostname (`--uts=host`, fixed Compose hostname), WSL alongside Windows on
  one checkout, or cloned VMs; without start time and boot ID, PID reuse also wedges
  recovery. Record `host`, `pid`, process start time, boot identity, and (on Linux)
  PID-namespace identity; reclaim only when all scope fields match and the probe proves
  absence. Any mismatch or missing field fails closed.
  Keep an age/heartbeat gate in front of any probe whose record lacks those fields.
- **Confirm the platform probe is non-destructive.** POSIX `kill(pid, 0)` and Node.js
  `process.kill(pid, 0)` (via `libuv`) probe liveness (`ESRCH` = absent, `EPERM` =
  alive). In Python on Windows, `0 == signal.CTRL_C_EVENT`, so `os.kill(pid, 0)` calls
  `GenerateConsoleCtrlEvent(CTRL_C_EVENT, pid)` and interrupts a console process group;
  use native process inspection (`OpenProcess`/`GetExitCodeProcess` or `psutil`).
- **Set timing bounds against hold and pause times:**
  - Without a heartbeat: `stale_threshold > worst_case_hold_time` (or `None`).
  - With a best-effort non-poisoning heartbeat:
    `stale_threshold >= 3 * heartbeat_interval + max_tolerated_pause`.
  - For crash recovery before timeout: `acquisition_timeout > stale_threshold`.
  - Avoid cross-host wall-clock subtraction (or trusting client wall clock against NFS
    server `mtime`) for safety; verify that an owner token or heartbeat counter stayed
    unchanged across a locally measured monotonic interval.
- **Name the operator recovery path.** Timeout errors must report the lock path, holder
  host, PID, token, and age, plus the inspect/clear command to run after confirming the
  holder is dead—never a bare instruction to delete the lock directory.

## Fence Timed Leases—Check-Then-Commit Is Still a Race

Any lock reclaimable on elapsed time is a **lease**, and a lease can have two concurrent
holders.
Calling `assert_owned()` immediately before a commit narrows the window and does
not close it.

Choose one guarantee:

- **Fail closed (no time-based reclaim):** restrict automatic reclaim to proven-dead
  owners and use the operator command for unreachable hosts.
- **Fence every protected commit:** make each commit conditional on a monotonic
  generation or fencing token (create-only generation-numbered file, or DB/object-store
  conditional write).

When a heartbeat or ownership check sees lease loss, abort or stop the displaced
holder—never skip heartbeats silently while the old owner keeps mutating state.
Do not pair time-based takeover with check-then-rename directory release using separate
`.released-`/`.stale-` targets (which lets a displaced live holder or delayed waiter
evict a successor); prefer fail-closed dead-only reclaim on POSIX mounts, or use a
transactional store or CAS for timed leases.

## Keep Ephemeral State, SQLite, and Active Mutable State Off Unsuitable Mounts

Place paths by the semantics they require: host-local storage for private ephemeral
state (rate limiters, scratch caches); the target’s own directory (same mount) for
atomic renames (`filesystem-rules`); and a fixed shared host-local path for single-host
kernel locks.

- **SQLite:** never place mutable SQLite databases or WAL files on NFS or SMB; stage
  derived indexes locally.
  Open a shared read-only snapshot on a network mount via a `file:` URI (`uri=True` in
  Python) with `?mode=ro&immutable=1` **only** if the file is strictly write-once and
  never modified in place; `immutable=1` disables locking and change detection and risks
  wrong results or `SQLITE_CORRUPT` if mutated.
- **Object-store FUSE mounts (`gcsfuse`, `s3fs`, `rclone mount`):** do not use for
  active mutable coordination.
  On `gcsfuse`, `flock` and `fcntl` are silently host-local, `rmdir` is non-atomic (list
  then delete), metadata caches default on, directory `mtime` is untracked, flat-bucket
  directory `rename` is off by default, hard links return `ENOSYS`, and cross-mount
  flush conflicts fail with `ESTALE`. Use a real POSIX shared filesystem (or database)
  for active state and explicit verified sync to object storage for archives.

## Test Lock Code Against Real Races

Every lock or coordination module needs five checks:

1. **Deterministic interleavings** via injected phase hooks or a mocked filesystem—one
   test per named race (delayed owner install, stale reclaim ABA, Windows `EPERM`,
   release retry, heartbeat failure).
2. **Multi-process stress test** with a non-atomic read-yield-write counter oracle
   asserting zero lost updates within a bounded timeout.
3. **Crash matrix** killing the holder at each lifecycle phase and checking the next
   acquirer’s outcome.
4. **Platform and mount coverage** running macOS and Windows in CI, plus a real NFS job
   (such as loopback `nfsd` on Linux) for any NFS claim—or labelling NFS behavior
   explicitly as source-inferred and untested.
5. **Red-first verification** running every new race test against unfixed code first.

## Reuse Verified Reference Implementations

| Language | Need | Reference | Verified Notes |
| --- | --- | --- | --- |
| TypeScript | Atomic file write | [`atomically`](https://github.com/fabiospampinato/atomically) (`writeFile`) | Retries rename via `stubborn-fs` and `fsync`s staged file by default; no parent-dir `fsync`. |
| TypeScript | Hardened `mkdir` lock | [`jlevy/tbd` `lockfile.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/utils/lockfile.ts) | 43 tests across 4 files; age-gated same-host PID check (shared PID namespace), release-by-rename, `.stale-<token>` quarantine, 1s Windows `EPERM` retry. Shipped limits: uses `stat` (not `lstat`), compares client clock against `mtime`, omits `.released-*` from sidecar enumeration, omits holder metadata from timeout errors, and callers must age-bound `.stale-*` pruning. |
| TypeScript | Lock-free readers over locked writers | [`data-sync-epoch.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/data-sync-epoch.ts) and [`snapshot-consistency.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/cli/web/snapshot-consistency.ts) | Persistent `active:<uuid>` / `quiescent:<uuid>` epoch written inside writer mutex; readers verify lock absence and matching quiescent epoch. |
| TypeScript | Bounded reads and create-only commit | [`bounded-file.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/bounded-file.ts) | Same-dir temp with `link(2)` no-replace commit and `onPhase` hooks. |
| Python | Atomic file write | [`strif`](https://github.com/jlevy/strif) (`atomic_write_text`, `atomic_output_file`) | Visibility only (single `Path.replace`, no Windows retry or `fsync`); avoid `backup_suffix` when readers need uninterrupted visibility. |
| Python | Portable `mkdir` lock | Simple `mkdir` with `stale_threshold = None`, or port the hardened protocol with its race suite | Avoid helpers that reclaim by in-place `rmdir` or release without checking ownership (see [jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136)). |
| Rust | Atomic file write (replace / no-replace) | [`tempfile`](https://docs.rs/tempfile/) (`NamedTempFile::new_in` → `persist` / `persist_noclobber`) | `persist` uses `MoveFileExW` on Windows (no retry while open); `persist_noclobber` uses `renameat2(RENAME_NOREPLACE)` on Linux / `renameatx_np(RENAME_EXCL)` on macOS and falls back to hard link plus unlink (residual link on crash). |

## Quick-Scan Review Checklist

- Could one writer process or a lock-free layout eliminate this lock?
- On any `flock`/`fcntl`/`lockf`/`filelock`/`portalocker` call: are all contenders
  verified single-host, locking a dedicated writable regular file at a fixed local path
  (not `$TMPDIR`, not a directory fd, not a renamed data file)?
- Does any code use `fcntl`/`lockf` in a multi-threaded process, probe `flock` before
  recursive delete, or use shared `O_APPEND` from multiple NFS clients?
- Does a `mkdir` lock reclaim by in-place `rmdir`, release without verifying ownership
  and renaming aside, follow a symlink at `<lock>`, or prune `.stale-*` tombstones
  without an age bound exceeding the maximum acquisition timeout?
- Does stale reclaim trust age alone, hostname-only PIDs across PID namespaces,
  cross-host wall clocks, or Python `os.kill(pid, 0)` on Windows?
- Does a timed lease fence commits or abort the displaced holder on loss?
- Does a read-modify-write treat anything broader than `ENOENT` as absent prior state?
- Is mutable SQLite, ephemeral hot state, or active locking placed on NFS, SMB, or
  object-store FUSE—or is `?mode=ro&immutable=1` used on a mutable file?

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
