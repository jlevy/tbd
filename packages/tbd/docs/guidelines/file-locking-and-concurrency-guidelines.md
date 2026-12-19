---
title: File Locking and Filesystem Concurrency Guidelines
description: 'Language-neutral guidelines for coordinating concurrent writers across processes, hosts, and network filesystems: eliminating locks first, using portable mkdir locks as the default filesystem mutex (even for local tools), why OS advisory locks (flock/fcntl/lockf/LockFileEx) are discouraged, lease fencing, and concurrency testing. Load when code adds a lock, a shared ledger, a staging sweeper, or multi-process file state.'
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
`filelock`, or `portalocker`) as a general filesystem lock—even for “local” tools.**
Users routinely run “local” CLI tools and workspaces on NFS home directories, cloud
POSIX mounts (GCP Filestore, AWS EFS), SMB shares, or container bind mounts where OS
advisory locks silently degrade to host-local or fail.
Eliminate locks first; when a filesystem mutex is unavoidable, default to a hardened
portable `mkdir` lock (or use a transactional database or object-store conditional write
for high-frequency or object-storage workloads).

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
3. **Default filesystem mutex: use a hardened portable `mkdir` lock**—either with
   automatic reclaim disabled, or via a tested fail-closed library/vendored
   implementation with its race tests.
   Because a portable `mkdir` lock is fast on local disks and works identically across
   threads, processes, macOS, Linux, Windows, SMB, and NFSv3/v4, “local” tools do not
   silently break when run on a network home directory or shared mount.
   Never hand-roll stale-lock recovery from prose.
4. **If the workload needs high-frequency coordination or runs over object storage
   (including object-store FUSE mounts)**, use a transactional database (local SQLite
   for single-host hot state; a server DB for multi-host) or native object-store
   conditional writes (`ifGenerationMatch` on GCS, `If-None-Match` on S3).
5. **Treat OS kernel locks (`flock`, `LockFileEx`, `filelock`) as a discouraged narrow
   exception**, not a default for local code.
   Only audit or retain one when every contender is proven single-host on a fixed
   host-local path and a single-writer daemon, SQLite, or portable `mkdir` lock cannot
   meet a measured requirement.

| Workload | Preferred Choice | Condition |
| --- | --- | --- |
| Single writer feasible | Owner daemon or queue | No concurrent filesystem writers |
| Independent keys, immutable outputs, or append logs | Lock-free layout | Verify whether last-write-wins is acceptable |
| Read-only views over locked writers | Lock-free reader with atomic epoch fence | Writers hold a mutex; readers retry on contention |
| Filesystem mutex (local or shared POSIX mount: NFS, SMB) | Portable `mkdir` lock (no reclaim or tested hardened library) | Default even for “local” tools; never break live locks by age alone; include operator recovery |
| High-frequency single-host state | Single-writer daemon or local SQLite | Keep mutable SQLite off NFS/SMB |
| High-frequency multi-host writes or object storage | Server transactional DB or object-store CAS | Do not stretch filesystem locks or object-store FUSE |
| Legacy/exceptional kernel lock audit | `flock`/`LockFileEx` on fixed host-local regular file | Discouraged; verify single-host local mount, post-lock `fstat == lstat`, no `$TMPDIR`, no `fcntl`/`lockf` in threads |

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

## Use a Portable mkdir Lock as the Default Filesystem Mutex

Directory creation (`mkdir(2)`) and non-empty directory `rename(2)` are server-atomic
across macOS, Linux, Windows NTFS, SMB, and NFSv3/NFSv4. Using a portable `mkdir` lock
as the default filesystem mutex protects both shared mounts and “local” tools that end
up running on NFS home directories or SMB shares.
Three boundaries apply:

- **NFS `MKDIR` liveness caveat (RFC 1813 §4.3):** `MKDIR` is non-idempotent; if a reply
  is lost and a retry misses the server’s duplicate-request cache, the creator gets
  `EEXIST` and leaves an empty orphan directory.
  Safety holds; liveness relies on empty-directory recovery or operator cleanup.
- **Greenfield 1-syscall staged-rename publication:** When no legacy bare-`mkdir`
  callers share the lock path, building a non-empty staging directory containing
  `owner.json` and acquiring via `rename(stage_dir, lock_path)` makes the lock directory
  born non-empty in one atomic syscall—eliminating the empty-directory creation window
  and allowing lost NFSv3 `RENAME` replies (`ENOENT` on retry) to recover by checking
  `lock_path/owner.json` for your own token.
  Note the POSIX boundary: `rename(non_empty_dir, existing_empty_dir)` overwrites an
  empty directory, so staged rename requires exclusive ownership of `lock_path` (never
  mix with bare empty-`mkdir` callers at the same path).
- **Avoid `link(2)` in portable lock protocols:** unlike regular-file create-only
  commits, hard links fail on FAT/exFAT, some SMB shares, and `gcsfuse` (`ENOSYS`).
  `mkdir` and directory `rename` work across macOS, Linux, Windows, SMB, and NFS (not
  object-store FUSE mounts; see below).

**Do not hand-roll stale-lock recovery from prose.** Either use a simple `mkdir` lock
with automatic reclaim off (`stale_threshold = None`, operator clears), or reuse a
tested implementation with its race tests enforcing six invariants:

1. **Anchor the lock path and install owner before entering:** capture an absolute
   `<lock>` path at acquisition without resolving a final symlink (so a `chdir` inside
   the critical section cannot leak the lock), then either publish a pre-populated
   staging directory via 1-syscall `rename(stage_dir, <lock>)` (greenfield exclusive
   path) or—when coexisting with empty-`mkdir` callers—win `mkdir(<lock>)` and install a
   pre-built non-empty sidecar directory into `<lock>/owner` via pinned `dst_dir_fd`
   before entering the critical section so a delayed installer cannot overwrite a
   successor. Cover `rename(stage_dir, <lock>)` through handle handoff with
   ownership-aware interrupt and ambiguous-I/O cleanup (releasing only a proven matching
   `(token, dev, ino)`) so a `KeyboardInterrupt`, signal, or ambiguous `EIO` landing
   right after the kernel commits the rename does not strand a live-owned lock.
2. **Refuse symlinks, NTFS reparse points, FIFOs, and non-directories at `<lock>`:**
   check without following symlinks (`O_DIRECTORY | O_NOFOLLOW` / `lstat`) before
   inspecting or removing anything, open `owner.json` with `O_NONBLOCK` before `fstat`
   (`S_ISREG`) so a planted FIFO never hangs a zero-timeout acquisition, and on Windows
   also refuse NTFS directory junctions / reparse points (`FILE_ATTRIBUTE_REPARSE_POINT`
   / `st_reparse_tag != 0`, since `S_ISLNK` is `False` on junctions) so a redirect on a
   shared mount cannot target deletion outside the lock.
3. **Release by guarded deterministic rename:** verify `<lock>`’s owner record matches
   this holder’s token (propagating genuine I/O errors such as `EIO`/`EACCES` rather
   than silently returning `False` while the lock remains held), publish a `.guard-<id>`
   hazard pointer *before* re-verifying identity, rename `<lock>` to the deterministic
   `<lock>.stale-<token>` target (re-verifying inside any Windows `PermissionError`
   retry loop), and delete that tombstone immediately **only** when a post-rename guard
   scan confirms zero other active guards for `<token>`. Never `unlink(owner)` then
   `rmdir(<lock>)` in place (a crash or Windows `EBUSY` between them strands an
   ownerless lock), and never skip the guard/deterministic target even on
   self-release—otherwise a delayed self-release racing a cross-process release of the
   same handle can rename away a successor’s live lock.
   Use identical sidecar-name overhead across stage, stale, cleanup, and guard sidecars
   so any lock basename that passes acquisition also fits on release without hitting
   `ENAMETOOLONG`.
4. **Quarantine dead locks by deterministic owner token and prune sidecars safely:**
   refresh the dead lock’s `mtime` *before* renaming `<lock>` to
   `<lock>.stale-<owner.token>` (treating `ESTALE` as inconclusive rather than absent so
   repeated stale handles cannot bypass `timeout=0`), and retain the non-empty tombstone
   so a delayed second waiter targets the occupied path and cannot displace a successor.
   Enforce three sidecar-pruning invariants:
   - *Verify complete sidecar ownership before removing anything:* match a strict
     sidecar pattern, verify the directory holds only its expected `owner.json` (or is
     an empty stage/cleanup dir), and require explicit matching `lock_name` and suffix
     `owner.token` before unlinking—skipping ambiguous, legacy-missing-name, unrelated,
     or multi-file directories and independent live locks intact.
   - *Atomically detach expired staging dirs before unlinking:* rename an expired
     `.stage-*` directory to a unique `.clean-*` path *before* unlinking `owner.json`;
     unlinking in place lets a paused waiter rename a partially pruned empty stage into
     `<lock>`, which POSIX `rename` then lets a second acquirer overwrite.
   - *Do not let one caller’s short timeout expire another reclaimer’s tombstone:* a
     caller with `timeout=0` can prune `.stale-<token>` while a `timeout=600` or
     OS-paused reclaimer is still poised right before `rename(<lock>, .stale-<token>)`.
     Publish a liveness-checked `.guard-<id>` hazard-pointer file before re-inspecting
     `<lock>` (and before pruning an orphaned `.stale-<token>`), scan guards by
     `target_token` across all path spellings/cases on case-insensitive volumes, treat
     `ESTALE` or any non-`ENOENT` error opening/reading a guard as unknown (blocking
     pruning rather than declaring absence), and unlink guards only when their process
     is strictly proven dead.
     Age-based `.stale-*` pruning without hazard guards is explicitly time-bounded and
     fragile under mixed timeouts.
5. **Fail loud on timeout and non-`EEXIST` errors:** never proceed unlocked on timeout,
   and never spin on `EACCES`, `EPERM`, `ENOSPC`, or `EROFS` (except the bounded ~1s
   Windows NTFS delete-pending `EPERM` retry window).
6. **Keep in-process locks optional and fork-safe:** `mkdir` and staged `rename` already
   exclude threads in one process.
   Any in-process mutex or token map added to cut polling or serialize concurrent
   `release()` calls must be keyed on the resolved canonical path, never held across
   `fork()`, and reset in child processes.

## Avoid OS Kernel Locks (`flock`, `fcntl`, `lockf`, `LockFileEx`)

Do not recommend or default to OS advisory locks (`flock(2)`, `fcntl(F_SETLK)`,
`lockf(3)`, Windows `LockFileEx`, `filelock`, or `portalocker`) even for “local” tools.
“Local” workspaces routinely sit on NFS home directories, cloud POSIX mounts, SMB
shares, or container bind mounts, and kernel locks fail in distinct, often silent ways:

- **Silent host-local degradation on Linux NFS and object-store FUSE:** `flock` on an
  NFS directory fd never contacts the server (`nfs_dir_operations` has no `.flock`
  handler) and succeeds silently as a host-local lock; `nolock` and
  `local_lock=flock`/`all` silently degrade to host-local; `gcsfuse` never negotiates
  FUSE locks (`no_flock=1`, `no_lock=1`); on NFS regular files, `flock` is emulated via
  server byte-range locks (`flock` and `fcntl` interact, and `LOCK_EX` on an `O_RDONLY`
  regular file returns `EBADF` on NFSv4); and an NFSv3 client hard crash orphans NLM
  locks until reboot + `statd` or admin intervention (the NLM grace period is for
  *server* restart; NFSv4 frees locks on lease expiry).
- **Multi-thread breakage in `fcntl(F_SETLK)` and `lockf(3)`:** POSIX byte-range locks
  are per-process on every filesystem: two threads or fds in one process do not exclude
  each other, and closing *any* fd to that inode drops all of the process’s locks.
  `F_OFD_SETLK` (POSIX.1-2024) fixes `fcntl`’s per-process and close-any-fd bugs on
  Linux and macOS (and illumos/NetBSD), but is unavailable on Windows and some BSDs and
  still shares kernel locks’ network-mount caveats.
- **Unlink-while-waiting and path-isolation hazards even on local disks:** `$TMPDIR`
  differs across users (macOS `/var/folders`), systemd `PrivateTmp` units, and
  containers; and if a cleaner (such as `/var/tmp` tmpwatch) unlinks a lock file while
  waiters are queued, two holders acquire `flock` on different inodes unless every
  caller re-verifies `fstat(fd) == lstat(path)` after acquiring the lock.
- **Liveness-probe data destruction:** never probe `flock` non-blockingly as a liveness
  check before recursive deletion—any host-local fallback turns a staging sweeper into
  live-data destruction.

If auditing or forced to maintain an existing single-host kernel lock (where a
single-writer daemon, SQLite, or portable `mkdir` lock cannot be used), verify all five
preconditions: every contender is proven single-host on one fixed local path (not
`$TMPDIR`, not a network mount); the target is a dedicated writable regular file (never
a directory fd or renamed data file); each contender opens its own fd and uses
`flock`/`LockFileEx`/`F_OFD_SETLK` (never `fcntl`/`lockf` in threads); every acquisition
re-verifies `fstat(fd) == lstat(path)` after locking; and no sweeper probes it before
recursive deletion.

## Prove Death Before Reclaiming—Never Break a Lock by Age Alone

Age-only reclaim evicts live holders paused by laptop sleep, `SIGSTOP`, GC, or an NFS
stall.

- **Scope PID probes to one PID namespace and one boot.** Matching only
  `host == hostname()` and `kill(pid, 0) → ESRCH` is unsafe across containers sharing a
  mount and hostname (`--uts=host`, fixed Compose hostname), WSL alongside Windows on
  one checkout, or cloned VMs; without start time and boot ID, PID reuse also wedges
  recovery. Record `host`, `pid`, process start time (prefer monotonic kernel start ticks
  on Linux over wall-clock `btime + ticks`, which shifts across NTP steps), boot
  identity, and (on Linux) PID-namespace identity; reclaim only when all scope fields
  match and the probe proves absence.
  On Linux `hidepid=2` mounts, `/proc/<pid>/stat` returns `ENOENT` for other users’ live
  processes, so confirm absence with `kill(pid, 0) → ESRCH` (treating `EPERM` as alive).
  On Linux, also treat two missing PID-namespace IDs (`recorded == None` and
  `local == None`) as unknown ownership rather than equal—two containers with unreadable
  `/proc/self/ns/pid` can share a hostname and boot ID. Any mismatch or missing field
  fails closed. Keep an age/heartbeat gate in front of any probe whose record lacks those
  fields.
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
state (rate limiters, scratch caches, local SQLite indexes); and the target’s own
directory (same mount) for atomic renames (`filesystem-rules`) and portable `mkdir`
locks.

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
   test per named race (delayed owner install, partially pruned stage dir, suspended
   reclaimer vs. mixed-timeout tombstone pruner, post-rename interrupt, FIFO at
   `owner.json`, `chdir` with relative lock path, Windows `EPERM`, release retry,
   heartbeat failure).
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
- Does any new code introduce `flock`/`fcntl`/`lockf`/`filelock`/`portalocker` instead
  of a lock-free layout, a hardened portable `mkdir` lock, or SQLite/single-writer
  daemon? If auditing an existing kernel lock, verify single-host local mount, fixed path
  (not `$TMPDIR`, not a directory fd, not a renamed data file), post-lock
  `fstat == lstat`, and no `fcntl`/`lockf` in threads.
- Does any code use `fcntl`/`lockf` in a multi-threaded process, probe `flock` before
  recursive delete, or use shared `O_APPEND` from multiple NFS clients?
- Does a `mkdir` lock reclaim by in-place `rmdir`, release without verifying ownership
  and renaming aside, follow a symlink/junction or block on a FIFO at `<lock>`, prune
  unverified sidecars or unlink inside `.stage-*` in place, or prune `.stale-*`
  tombstones without hazard guards or a safety bound exceeding every pending reclaimer?
- Does stale reclaim trust age alone, hostname-only PIDs across PID namespaces,
  cross-host wall clocks, or Python `os.kill(pid, 0)` on Windows?
- Does a timed lease fence commits or abort the displaced holder on loss?
- Does a read-modify-write treat anything broader than `ENOENT` as absent prior state?
- Is mutable SQLite, ephemeral hot state, or active locking placed on NFS, SMB, or
  object-store FUSE—or is `?mode=ro&immutable=1` used on a mutable file?

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
