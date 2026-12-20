---
title: File Locking and Filesystem Concurrency Guidelines
description: 'Language-neutral guidelines for coordinating concurrent writers across processes, hosts, and network filesystems: eliminating locks first, choosing a portable mkdir lock or an OS kernel lock (flock/fcntl/lockf/LockFileEx) by where the protected state lives and who can reach it, the properties a portable lock must have, proving death before reclaiming, recovery across restarts with instance IDs, sizing and handling lock timeouts, lease fencing, and concurrency testing. Load when code adds a lock, a shared ledger, a staging sweeper, or multi-process file state.'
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

**Choose a lock by where the state it protects lives and who can reach that state.**
When the state is at a user-chosen or possibly shared location (a repository, a
workspace, a home or data directory), do not use an OS advisory lock (`flock`, `fcntl`,
`lockf`, `LockFileEx`, `filelock.FileLock`, or `portalocker`): “local” tools run on NFS
home directories, cloud POSIX mounts (GCP Filestore, AWS EFS), SMB shares, and
object-store FUSE mounts, where some of these locks turn host-local without an error.
There, eliminate the lock or use a tested portable `mkdir` lock beside the state.
A kernel lock is sound only when every process that can reach the protected state runs
on this host and opens the same lock file, which the tool creates in a host-local
location it controls: in practice the state lives in that location too, or is a per-host
resource such as a daemon singleton.
The kernel then releases the lock once every process holding its descriptor has exited.

Source evidence lives in the
[file locking and concurrency research brief](https://github.com/jlevy/tbd/blob/main/docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md).
The reference portable lock is `strif.mkdir_lock`
([strif](https://github.com/jlevy/strif) 4.0.0 or later).
Part 2 of its
[reference](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md) is
the normative `mkdir_lock/v1.0` specification: the format and the step order of every
operation. Part 1 gives strif’s own advice on choosing a kind of lock; for that choice,
follow this guideline.

**Related**:

- `filesystem-rules` (five atomic write contracts, visibility versus durability,
  cross-device moves, and commit-boundary failure injection)
- `error-handling-rules` (fail-loud behavior, no silent catch-and-continue, and honest
  partial failure)
- `general-testing-rules` (fixture isolation and deterministic test design)
- `code-review-rules` (severity vocabulary and concurrency quick-scan checks)

## Decide Whether You Need a Lock

Choose in order:

1. **Prefer one writer process.** Route writes through a single owner daemon or queue.
2. **Prefer a lock-free storage layout.** Partition by key, write immutable or
   generation-numbered files, or give each writer its own append log.
3. **For state at a user-chosen or possibly shared location, use a portable `mkdir` lock
   beside it:** a tested implementation with its race tests, or a simple `mkdir` lock
   without automatic reclaim and with a named operator procedure (see below).
4. **For state that only processes on this host can reach, a kernel lock is sound** on a
   lock file the tool creates in a host-local location it controls, under the
   preconditions below.
5. **For high-frequency coordination or object storage**, use a transactional database
   (local SQLite for single-host hot state; a server database for multi-host) or native
   object-store conditional writes (`ifGenerationMatch` on GCS, `If-None-Match` on S3).

| Workload | Preferred Choice | Condition |
| --- | --- | --- |
| Single writer feasible | Owner daemon or queue | No concurrent filesystem writers |
| Independent keys, immutable outputs, or append logs | Lock-free layout | Verify whether last-write-wins is acceptable |
| Read-only views over locked writers | Lock-free reader with atomic epoch fence | Writers hold a mutex; readers retry on contention |
| Mutex for state at a user-chosen or possibly shared location (local disk, NFS, SMB) | Portable `mkdir` lock beside the state (tested library, or no automatic reclaim) | Contenders run as one user; never break live locks by age; name operator recovery |
| Mutex for state that only this host’s processes reach (host-local data, a per-host daemon) | `flock`, OFD lock, or `LockFileEx` on a dedicated regular file the tool creates in a host-local location | Every contender opens that file with one lock call; nothing unlinks it; no `fcntl`/`lockf` in threads; no inherited descriptors |
| High-frequency single-host state | Single-writer daemon or local SQLite | Keep mutable SQLite off NFS and SMB |
| High-frequency multi-host writes or object storage | Server transactional DB or object-store CAS | Do not stretch filesystem locks or object-store FUSE |

## Weigh What Each Kind of Lock Costs

- **Crash recovery:** The kernel releases a kernel lock once every process holding its
  descriptor has exited, including on `SIGKILL` (an NFSv4 server, when a dead client’s
  lease expires). A portable lock infers death from its record, and automatically only
  for an owner on this machine and in the same PID namespace, or for an earlier run
  under the deployment’s own instance ID (see Prove Death Before Reclaiming); otherwise
  a holder that died on another host, in a restarted container, or in a container across
  a reboot keeps the lock until an operator releases it, whatever timeout waiters pass.
- **Mount independence:** A portable lock’s exclusion rests on atomic `mkdir` and
  `rename`, not on the mount’s lock support.
- **Users:** A portable lock needs contenders that run as one user, or share a group
  with umask `002` on a setgid, non-sticky directory; in a sticky directory such as
  `/tmp`, one user cannot rename another’s lock.
  A `flock` on a file every contender can read excludes all.
- **Speed and modes:** A portable lock polls, has no shared mode, and costs about a
  millisecond per uncontended acquire and release on a local disk, more where the disk
  honors the flush of the owner record (over a hundred system calls, many of them round
  trips on a network mount).
  `flock` takes microseconds, blocks without polling, and has a shared mode.

Two hazards apply to every lock path, whichever lock it holds:

- **Path isolation:** `$TMPDIR` differs across users (macOS `/var/folders`), systemd
  `PrivateTmp` units, and containers, and processes that compute different lock paths
  exclude nobody. Derive the lock path from the location of the data it protects.
- **Age-based cleaners:** `systemd-tmpfiles` and `tmpwatch` remove old entries from
  `/tmp` and `/var/tmp`, a lock directory as readily as a lock file (`systemd-tmpfiles`
  skips only entries with a BSD lock held).
  Keep locks out of swept directories or exclude them from the sweep.

## Design the Lock Away Before Adding One

Before adding a mutex, check four lock-free layouts:

- **One file per key** (sharded directory, same-directory temp and replace): safe
  without a lock only when each key has one owner, writes are idempotent, or whole-value
  last-write-wins is valid.
  NFS readers on other clients can hit `ESTALE` or `ENOENT` on replacement and should
  retry; Windows writers hit `EPERM`, `EACCES`, or `EBUSY` while another handle lacks
  `FILE_SHARE_DELETE` and need bounded retries.
- **Write-once or content-addressed artifacts:** commit with an atomic no-replace
  primitive (`renameat2(RENAME_NOREPLACE)` on Linux, `renameatx_np(RENAME_EXCL)` on
  macOS, or `link(2)` then `unlink(temp)`, which can leave a residual link on crash).
- **Create-only generation files for lock-free read-modify-write:** commit `key/000123`
  with a no-replace primitive; the loser re-reads the winning generation and retries.
- **Per-writer append logs:** give each writer its own append file and merge on read.
  Do not rely on `O_APPEND` from multiple NFS clients to one file: NFS has no append
  RPC, so each client writes at the `i_size` it last saw, and clients overwrite each
  other’s bytes.

Whenever a read-modify-write path reads prior state, treat **only** `ENOENT` as absent
state; catching broader errors turns transient I/O, permission, or parse failures into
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
with a bound. A crashed writer leaves `active` until the next writer completes; readers
must tolerate that without tearing or spinning.

## Use a Portable mkdir Lock on User-Chosen and Shared Paths

`mkdir(2)` fails when the directory exists, and renaming a non-empty directory onto an
existing non-empty one fails without replacing it, so a lock built on them does not
depend on the mount’s lock support.
tbd’s and strif’s lock tests exercise both on Linux, macOS, and Windows local
filesystems. On NFS and SMB, the behavior is source-inferred and untested: RFC 1813 says
a server “should” refuse a non-empty rename target, and the Linux SMB client retries a
refused rename by first removing an empty target.

Two protocol families exist.
**Staged rename** (`mkdir_lock/v1.0`, preferred for new code) renames a staging
directory that holds the owner record onto the lock path, so the lock is born non-empty
and a lost NFSv3 `RENAME` reply is recovered by finding your own token there; because
POSIX `rename` replaces an *empty* directory, it must own its path exclusively.
**`mkdir` election with owner install** (tbd `lockfile.ts`) wins `mkdir(<lock>)` and
installs a pre-built owner directory before entering; a lost NFSv3 `MKDIR` reply that
misses the duplicate request cache (RFC 1813 §4.5) leaves an empty orphan that needs
recovery or an operator.
Avoid `link(2)` in lock protocols: hard links fail on FAT, exFAT, and `gcsfuse`.

**Do not hand-roll stale-lock recovery from prose.** Reuse a tested implementation with
its race tests (`strif.mkdir_lock`, or a port of its specification and tests), or use a
simple `mkdir` lock without automatic reclaim.
Where the project’s language has no conforming implementation, use the simple lock.
A kernel lock is an option there only if the protected state can move to a host-local
location that only this host’s processes reach (see the kernel-lock section below).

A **simple `mkdir` lock without automatic reclaim** is safe to write because only its
holder ever removes it.
Acquire with `mkdir`, write a record naming the host, the PID, and a unique token before
entering, and release by checking that the record still holds your token (reporting a
mismatch as a lost lock), then removing the record and the directory.
Its operator procedure is to confirm from the record that the holder is dead, or stop
every process that uses the lock, and then remove the directory.
It needs properties 1, 3, 6, 7, and 8 below.
Properties 2, 4, and 5 apply to a lock that reclaims automatically or releases on
another process’s behalf.

When reviewing or porting an implementation, check these properties:

1. **Exclusive, non-empty publication:** The lock directory appears with its owner
   record inside, or receives it before the holder enters, so no acquirer can replace a
   held lock. Anchor the lock path at acquisition without resolving a final symlink.
   A protocol that publishes by rename flushes the staged record first, so an unclean
   shutdown leaves no lock or a complete record.
2. **A versioned record that fails closed:** The record names its format version, a
   unique token, and the owner’s host, machine identifier, PID, process start time, boot
   ID, (on Linux) PID and time namespaces, and any instance ID the deployment set.
   An unknown major format, a missing format, or any other unexpected content is never
   reclaimed, released, or pruned.
3. **Refusal of anything that is not the lock:** Without following links, refuse
   symlinks, reparse points such as NTFS junctions, and non-directories; open records
   non-blocking and require a regular file, so a FIFO cannot hang acquisition.
4. **Guarded rename to one tombstone:** In a lock that reclaims automatically or
   releases on another process’s behalf, release (self-release included) and dead-owner
   reclaim publish a hazard guard naming the token, re-verify token and inode, and
   rename the lock to a tombstone named by the token, so a delayed second actor collides
   with it instead of displacing a successor.
   Such a lock never deletes the record and then the directory in place.
5. **Protected pruning:** Prune a tombstone or abandoned staging directory only after
   detaching it, verifying its record, and finding no live, unknown, or unreadable guard
   for its token (`ESTALE` is unknown).
   Keep sidecars in one administration directory per lock; never scan the data
   directory.
6. **Errors classified by the protocol:** Only documented contention results count as
   contention, such as `EEXIST` from `mkdir`, `ENOTEMPTY` or `EEXIST` from a staged
   rename, and `EACCES` or `EPERM` from a staged rename once inspection shows another
   holder (SMB servers may report contention as access denied).
   Fail loud on everything else, timeouts included.
   If an interrupt or `EIO` may follow a committed rename, release exactly your own
   token and inode before re-raising.
7. **Ownership by the acquiring process:** A handle inherited across `fork()` never
   releases or cleans up the parent’s lock; any in-process mutex is keyed on the
   canonical path and reset in the child.
8. **One protocol per lock path:** Never let two protocols or major versions share a
   lock path; changing protocol needs a new path or a stop-everything cutover.

For example, `mkdir_lock/v1.0` keeps its record at `<name>/lock_info.json` and its
staging directories, tombstones, cleanup directories, and guards (`stage-<id>`,
`stale-<token>`, `clean-<id>`, `guard-<id>`) in one `.<name>.locktmp/` directory beside
the lock. Keep lock paths out of version control (if lock paths are named `*.lock`, as
the specification recommends, ignore `*.lock/` and `.*.locktmp/`).

## Use Kernel Locks Only for State That Only This Host Reaches

When the protected state is at a user-chosen or shared location, kernel locks fail in
distinct, often silent ways:

- **Host-local degradation:** On Linux, `flock` on an NFS directory fd never contacts
  the server and succeeds locally; `nolock` and `local_lock` NFSv2/v3 mounts make it
  host-local (Linux clears both on NFSv4); and `gcsfuse` services `flock` and `fcntl`
  locally. On NFS regular files, `flock` becomes a server byte-range lock that interacts
  with `fcntl`, and NFSv4 rejects `LOCK_EX` on a read-only fd (`EBADF`).
- **Orphaned locks:** A crashed NFSv3 client’s NLM locks stay held until it reboots or
  an administrator clears them; NFSv4 frees them on lease expiry.
- **Per-process `fcntl(F_SETLK)` and `lockf(3)`:** threads or fds in one process do not
  exclude each other, and closing *any* fd to the inode drops all of the process’s
  locks. Open file description locks (`F_OFD_SETLK`) fix this on Linux, macOS, and
  illumos, not on Windows or the BSDs (FreeBSD, NetBSD, OpenBSD, DragonFly BSD).
- **Liveness probes:** never probe a kernel lock to decide whether a worker is alive
  before recursive deletion; any host-local degradation turns that sweeper into
  live-data destruction.

Keep or add a kernel lock only when all six preconditions hold:

1. Every process that can reach the protected state runs on this host and opens the same
   lock file, which the tool creates in a host-local location it controls: not under
   `$TMPDIR`, not on a network or FUSE mount, and beside host-local state or for a
   per-host resource. A lock for state at a user-chosen or shared location lives beside
   that state, so it is a portable lock.
   On Linux, use `$XDG_RUNTIME_DIR` for one user’s login sessions (it is removed at the
   user’s final logout, and when it is unset, fail rather than fall back to another
   directory) or `/run/<name>` for a system service.
   On Windows, `%LOCALAPPDATA%\<tool>` holds one user’s state on one machine (roaming
   profiles leave it out).
   Where no such location is known, as on macOS, use the portable lock.
2. The target is a dedicated regular file, never a directory fd or a renamed data file.
3. Every contender opens its own fd and uses the same lock call on the file: `flock`, an
   OFD lock, or `LockFileEx`, never `fcntl(F_SETLK)` or `lockf` in a multi-threaded
   process. On local Linux, a `flock` lock and a byte-range lock (OFD or classic `fcntl`)
   on one file do not exclude each other.
4. Nothing unlinks or replaces the lock file while any contender may hold or wait: no
   unlink on release, no age-swept directory.
   Re-verifying `fstat(fd) == lstat(path)` after locking protects a waiter whose file
   was unlinked, but not the current holder, so it is no substitute.
5. No sweeper probes the lock before recursive deletion.
6. The lock’s descriptor stays out of child processes: open it close-on-exec, do not
   fork inside the critical section, and never unlock an inherited descriptor in a
   child. A child that inherits the descriptor shares the lock: its unlock releases the
   holder’s lock, and while it lives, the lock outlives a dead holder.

## Prove Death Before Reclaiming—Never Break a Lock by Age Alone

Age-only reclaim evicts live holders paused by laptop sleep, `SIGSTOP`, GC, or an NFS
stall. A lock that reclaims only proven-dead owners needs no stale threshold.

- **Scope PID probes to one machine, boot, PID namespace, and time namespace.** Host
  name plus `kill(pid, 0) → ESRCH` is unsafe across containers sharing a mount and host
  name, WSL beside Windows, or cloned VMs, and PID reuse wedges recovery without a start
  time. Record host, a machine identifier (a keyed hash, never the raw ID, which
  `machine-id(5)` asks to keep confidential), PID, process start (on Linux, kernel start
  ticks rather than wall-clock `btime` plus ticks), boot ID, and on Linux the PID and
  time namespaces (start ticks are relative to the reader’s time namespace).
  Probe only when every scope field matches and, on Linux, the reader’s `/proc` belongs
  to its own PID namespace; reclaim only when the probe proves absence or PID reuse.
  Otherwise a mismatch or a missing field fails closed (save the earlier-boot proof
  below), including a PID namespace unreadable on both sides.
  Under Linux `hidepid=2`, `/proc/<pid>/stat` gives `ENOENT` for other users’ live
  processes, so confirm with `kill(pid, 0)` (`EPERM` means alive).
- **Treat an earlier boot as proof of death only under narrow conditions.** A record
  with this machine’s host name and the same known machine identifier, but a different
  exact kernel boot ID, belongs to a process that died before a reboot, provided that
  host name and machine identifier together are unique among the machines that share the
  directory, the host name is non-empty and not generic (`localhost`, or `(none)`, the
  Linux default until one is set), and on Linux both sides run in the initial PID
  namespace. A boot ID is exact only in the form the kernel reports it (on Linux, a
  lower-case hyphenated UUID); the same boot written in another case or layout is
  unknown, never proof.
  A container reads its image’s machine ID and often has a fixed host name, so without
  an instance ID a container never reclaims across a reboot; an operator releases its
  locks. Regenerate a machine identifier baked into a cloned image, and disable automatic
  reclaim for snapshot-cloned VMs, which can share every scope field.
- **Let the deployment name an instance ID; never invent one.** An instance ID names the
  place or role a process runs as (such as a StatefulSet pod name) and stands in for
  host and machine identifier, so the next run under that ID reclaims its own dead
  holder from an earlier boot or PID namespace, on any host.
  Setting one asserts that something other than this lock guarantees at most one live
  run per ID at a time, each in one boot and PID namespace; if anything can start a
  second run, that run takes a live lock.
  A daily job named `pipeline-<date>` breaks this on a scheduler retry, a second cron
  host, or a manual rerun.
  Deployments that keep lock directories across restarts should set one from a source
  the runtime keeps unique; libraries and tools pass it through or expose a setting
  (strif: `instance_id=` or `STRIF_LOCK_INSTANCE_ID`), because only the deployment knows
  what enforces one run.
  Follow strif’s
  [instance ID contract](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md#instance-ids).
- **Confirm the probe is non-destructive.** POSIX `kill(pid, 0)` and Node.js
  `process.kill(pid, 0)` probe liveness.
  In Python on Windows, `os.kill(pid, 0)` sends `CTRL_C_EVENT` to a console process
  group; use `OpenProcess`/`GetExitCodeProcess` or `psutil`.
- **Bound any age or heartbeat gate**, needed only in front of a probe whose record
  lacks scope fields:
  - Without a heartbeat: `stale_threshold > worst_case_hold_time`.
  - With a best-effort non-poisoning heartbeat:
    `stale_threshold >= 3 * heartbeat_interval + max_tolerated_pause`.
  - For crash recovery before timeout: `acquisition_timeout > stale_threshold`.
  - Never subtract another host’s wall clock (or NFS server `mtime`) from your own;
    check that a token or heartbeat counter stayed unchanged over a local monotonic
    interval.
- **Name the operator recovery path.** Timeout errors report the lock path, holder host,
  PID, token, and age, what the waiter found (see the next section), and the step to
  take once the holder is confirmed dead.
  For a lock that reclaims automatically or has a release API, that step is a
  token-bound release (`release_mkdir_lock(path, token=...)` in strif), never a bare
  instruction to delete the lock directory.
  For a simple `mkdir` lock without automatic reclaim, it is removing the directory once
  the holder is confirmed dead or every process that uses the lock is stopped.

## Size Timeouts for Waiting, Never for Recovery

In a lock that never breaks by age, a timeout bounds one caller’s wait and never expires
the lock. A holder that is dead but cannot be proven dead keeps the lock until an
operator releases it (or the next run under its instance ID reclaims it), and a longer
timeout only delays the error.

- **Size the timeout to the longest legitimate critical section times the number of
  processes that may wait at once, plus a margin.** A polling lock has no queue, so one
  waiter can lose several rounds.
  Use zero for a try-lock, a few seconds for interactive tools, about 30 seconds
  (strif’s default) for short metadata updates, and minutes for batch steps; on NFS or
  SMB, poll every 0.25 to 1 second.
- **Act on what the timeout found; never retry silently in a loop.** Show the error, and
  branch on the holder state it reports (strif: `LockTimeoutError.holder_state`): for
  `running` or `contended`, retry later with backoff; for `unknown`, retry within the
  budget for a busy lock, then escalate to an operator or an alert; for `dead`, a retry
  with reclaim enabled takes the lock unless permission was denied, else escalate; for
  `invalid`, escalate.

## Fence Timed Leases—Check-Then-Commit Is Still a Race

Any lock reclaimable on elapsed time is a **lease**, and a lease can have two concurrent
holders. An ownership check just before a commit narrows the window and does not close
it. Choose one guarantee:

- **Fail closed:** reclaim only proven-dead owners, with operator release for the rest.
- **Fence every protected commit:** make each commit conditional on a monotonic
  generation or fencing token (create-only generation file, or DB/object-store
  conditional write).

On lease loss, abort the displaced holder; never skip heartbeats silently while it keeps
mutating state. Do not pair time-based takeover with a release that checks ownership,
then renames to a target separate from the quarantine target (as tbd `lockfile.ts`
does): a displaced holder or delayed waiter can evict a successor.

## Keep Ephemeral State, SQLite, and Active Mutable State Off Unsuitable Mounts

Put private ephemeral state (rate limiters, scratch caches, local SQLite indexes) on
host-local storage, and put atomic renames and portable `mkdir` locks in the target’s
own directory (same mount).

- **SQLite:** never place mutable SQLite databases or WAL files on NFS or SMB: SQLite
  coordinates through OS byte-range locks and needs host-local storage, as a kernel lock
  does. Open a shared read-only snapshot with a `file:` URI and `?mode=ro&immutable=1`
  **only** if the file is never modified in place; `immutable=1` disables locking and
  change detection and risks wrong results or `SQLITE_CORRUPT` if mutated.
- **Object-store FUSE mounts (`gcsfuse`, `s3fs`, `rclone mount`):** do not use for
  active mutable coordination.
  On `gcsfuse`, locks are host-local, `rmdir` is non-atomic, metadata caches default on,
  directory `rename` is off by default on flat buckets, and hard links fail.
  Keep active state on a POSIX shared filesystem or a database, with explicit verified
  sync to object storage.

## Test Lock Code Against Real Races

Every lock or coordination module needs six checks:

1. **Deterministic interleavings** via injected phase hooks or a mocked filesystem—one
   test per named race (delayed owner install, partially pruned staging directory,
   suspended reclaimer versus a short-timeout pruner, post-commit interrupt, FIFO at the
   owner record, `chdir` with a relative lock path, Windows access-denied retry, release
   retry, `fork()` inside the critical section, heartbeat failure).
2. **Multi-process stress test** with a non-atomic read-yield-write counter oracle
   asserting zero lost updates within a bounded timeout.
3. **Crash matrix** killing the holder at each lifecycle phase and checking the next
   acquirer’s outcome.
4. **Format compatibility:** records with an unknown major or missing format, and lock
   paths held under another protocol, are never reclaimed, released, or replaced.
5. **Platform and mount coverage:** macOS and Windows in CI, plus real NFS and SMB jobs
   (such as loopback `nfsd` and Samba) for any NFS or SMB claim, or that behavior
   labelled source-inferred and untested.
6. **Red-first verification** running every new race test against unfixed code first.

## Reuse Verified Reference Implementations

| Language | Need | Reference | Verified Notes |
| --- | --- | --- | --- |
| TypeScript | Atomic file write | [`atomically`](https://github.com/fabiospampinato/atomically) (`writeFile`) | Retries rename via `stubborn-fs` and `fsync`s staged file by default; no parent-dir `fsync`. |
| TypeScript | `mkdir` lock | [`jlevy/tbd` `lockfile.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/utils/lockfile.ts) | 43 tests across 4 files; `mkdir` election, age-gated same-host PID check (shared PID namespace), `.stale-<token>` quarantine, 1s Windows `EPERM` retry. Lacks the identity fields of property 2 and properties 3 to 5: its record has no process start time, boot ID, machine identifier, or PID namespace, so its reclaim is sound only when holder and waiter share a PID namespace; it releases to a separate unguarded `.released-<token>` path, prunes tombstones without guards, and has no FIFO or reparse-point refusal. Also uses `stat` (not `lstat`), compares client clock with `mtime`, omits `.released-*` from sidecar enumeration, and omits holder metadata from timeout errors. Not `mkdir_lock/v1.0`: never share a lock path with it. |
| TypeScript | Lock-free readers over locked writers | [`data-sync-epoch.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/data-sync-epoch.ts) and [`snapshot-consistency.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/cli/web/snapshot-consistency.ts) | Persistent `active:<uuid>` / `quiescent:<uuid>` epoch written inside writer mutex; readers verify lock absence and matching quiescent epoch. |
| TypeScript | Bounded reads and create-only commit | [`bounded-file.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/bounded-file.ts) | Same-dir temp with `link(2)` no-replace commit and `onPhase` hooks. |
| Python | Atomic file write | [`strif`](https://github.com/jlevy/strif) (`atomic_write_text`, `atomic_output_file`) | Visibility only (single `Path.replace`, no Windows retry or `fsync`); avoid `backup_suffix` when readers need uninterrupted visibility. |
| Python | Portable `mkdir` lock | [`strif`](https://github.com/jlevy/strif) 4.0.0 or later (`mkdir_lock`, `acquire_mkdir_lock`, `release_mkdir_lock`) | Implements [`mkdir_lock/v1.0`](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md); reclaims only owners proven dead on this machine and in the same PID namespace, or earlier runs under the deployment’s `instance_id` (`reclaim_dead=False` for operator-only); `LockTimeoutError.holder_state` says whether to retry or escalate; same-user contenders; tested on Linux, macOS, and Windows, not on live NFS or SMB. Avoid helpers that reclaim by in-place `rmdir` (see [jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136)). |
| Rust | Atomic file write (replace / no-replace) | [`tempfile`](https://docs.rs/tempfile/) (`NamedTempFile::new_in` → `persist` / `persist_noclobber`) | `persist` uses `MoveFileExW` on Windows (no retry while open); `persist_noclobber` uses `renameat2(RENAME_NOREPLACE)` on Linux / `renameatx_np(RENAME_EXCL)` on macOS and falls back to hard link plus unlink (residual link on crash). |

## Quick-Scan Review Checklist

- Could one writer process or a lock-free layout eliminate this lock?
- Does new code take a `flock`, `fcntl`, `lockf`, `filelock.FileLock`, or `portalocker`
  lock for state at a user-chosen or possibly shared location?
  For a kernel lock, does every process that can reach the state run on this host and
  open the same dedicated lock file with the same lock call?
  Is that file never unlinked or age-swept while contenders may hold or wait, free of
  `fcntl`/`lockf` in threads, and kept out of child processes?
- Does code probe a kernel lock before recursive delete, or share an `O_APPEND` file
  across NFS clients?
- Does a `mkdir` lock reclaim by in-place `rmdir` or by age, release without verifying
  its own token, follow a symlink or block on a FIFO at the lock path, or prune sidecars
  without verification and hazard guards?
  If it reclaims automatically or releases on another process’s behalf, does every
  release rename to a deterministic tombstone behind a hazard guard?
- Does the lock record carry a format version that fails closed on an unknown major
  version? Could two protocols share one lock path?
  Are lock paths kept out of version control?
- Does stale reclaim trust age alone, host-name-only PIDs across PID namespaces,
  cross-host wall clocks, an earlier boot on machines that may share a host name and
  machine identifier, or Python `os.kill(pid, 0)` on Windows?
  Can a forked child release its parent’s lock?
- Does library code invent an instance ID, or take one that replicas or overlapping runs
  share, instead of passing through the deployment’s?
- Is a lock timeout sized to the longest critical section and its waiters, and does an
  unproven or invalid holder escalate instead of retrying silently in a loop?
- Does a timed lease fence commits or abort the displaced holder on loss?
- Does a read-modify-write treat anything broader than `ENOENT` as absent prior state?
- Is mutable SQLite, hot ephemeral state, or active locking on NFS, SMB, or object-store
  FUSE, or is `?mode=ro&immutable=1` used on a mutable file?

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
