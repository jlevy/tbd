# Research: Cross-Platform File Locking and Filesystem Concurrency

**Date:** 2026-12-13 (last updated 2026-12-20)

**Author:** Joshua Levy (github.com/jlevy) with LLM assistance

**Status:** Complete as backing research for
[`file-locking-and-concurrency-guidelines`](../../../../packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md).
Follow-up runtime hardening (`tbd-s20n`, `tbd-iiys`, `tbd-7gvg`, `tbd-7253`, `tbd-msof`,
and [jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136)) is tracked
separately from the documentation landing.
The portable-lock protocol itself is specified in Part 2 of strif’s
[`mkdir_lock/v1.0` reference](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md);
this brief keeps the line-cited kernel and FUSE evidence, the case studies, and the
library audit that back the guideline.
Part 1 of that reference gives strif’s own advice on choosing a kind of lock, and it
treats a kernel lock as a discouraged exception even where the guideline’s preconditions
hold; for that choice the guideline governs.

**Pending strif 4.0.0:** as of 2026-12-20, strif 4.0.0 is not released (the latest
release on PyPI is 3.2.0), and the specification URL above resolves only once strif PR
#17 merges. Everything here about strif’s `mkdir_lock` describes PR #17 at `1e8555e` and
must be checked again against the `v4.0.0` tag before the guideline merges.
From `987fb7c`, `1e8555e` changes only documentation (the `dead` advice at `5cf6ea9`, a
warning that children inherit `STRIF_LOCK_INSTANCE_ID` at `9ba82a6`, and releasing with
the token of the holder you checked at `3f0d189`) and the module’s name
(`strif.dir_lock` became `strif.mkdir_locking` at `1e8555e`), so runs at `987fb7c`,
`5cf6ea9`, and `9ba82a6` still hold.

**Source baseline:** `jlevy/tbd` at `87b5521`, `jlevy/metaproc` at `b115dc2` (plus
branch commit `90e0bb6`), `jlevy/strif` `v3.2.0` (atomic writes) and PR #17 at `1e8555e`
(`mkdir_lock/v1.0`, to ship in strif 4.0.0), `fabiospampinato/atomically` (`2.1.1`),
`Stebalien/tempfile`, `GoogleCloudPlatform/gcsfuse`, `jacobsa/fuse`, `git/git`
`v2.56.0`, `torvalds/linux` `v7.3` (every kernel line number below is at this tag),
`python/cpython` master, and `libuv/libuv` master.

## Overview

Engineers and coding agents routinely reach for `fcntl.flock`, `fcntl.lockf`,
`filelock`, or ad hoc lockfiles whenever two processes share a directory.
On a single workstation those choices appear to work, then fail silently or admit two
concurrent holders when the same workload runs across threads, containers, Windows, or
network mounts such as NFSv3, NFSv4, and SMB.

This brief collects kernel-verified locking semantics, filesystem concurrency
primitives, FUSE object-store limits, and case studies from
[tbd](https://github.com/jlevy/tbd) and [metaproc](https://github.com/jlevy/metaproc).
It backs the bundled guideline
[`file-locking-and-concurrency-guidelines`](../../../../packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md),
which pairs with
[`filesystem-rules`](../../../../packages/tbd/docs/guidelines/filesystem-rules.md):
`filesystem-rules` governs single-file publication, durability, traversal, and path
boundaries, while `file-locking-and-concurrency-guidelines` governs coordination between
concurrent writers.

## Questions to Answer

1. When can a system avoid filesystem locks entirely, and which layouts eliminate
   contention?
2. How do OS advisory locks (`flock`, `fcntl`/`lockf`, `F_OFD_SETLK`, `LockFileEx`,
   `filelock`, `portalocker`) behave on local POSIX, Windows, NFSv3, and NFSv4—and when
   are they the right choice versus a hazard?
3. When mutual exclusion on a shared POSIX mount is unavoidable, what invariants must a
   `mkdir`-based lock protocol hold to prevent two-holder races, stale-recovery ABA
   bugs, and cross-namespace false evictions?
4. What are the hard limits of FUSE mounts over object storage (specifically `gcsfuse`)
   and SQLite on shared mounts?
5. Which existing reference implementations and atomic-write libraries are safe to reuse
   today, and which need fixes first?

## Scope

**Included:** Local POSIX filesystems (macOS APFS, Linux ext4/xfs), Windows NTFS, shared
network filesystems (NFSv3, NFSv4, including cloud NFS services such as GCP Filestore
and AWS EFS, and SMB), lock-free storage layouts, persistent seqlock snapshots, portable
`mkdir` locks, timed leases and fencing, SQLite on network mounts, and `gcsfuse`
semantics.

**Excluded:** Distributed consensus protocols (Raft, Paxos) and using object-store FUSE
mounts for live mutable coordination.
A sound cloud-pipeline topology uses a POSIX shared filesystem (or a database) for
active mutable state and explicit verified upload/download tooling for archival object
storage (GCS, S3).

### Environment Verification Boundary

Every finding below is labelled by how it was established:

- **Executed on Linux 6.18 ext4** (prior review of #386): `tbd` `withLockfile`
  cross-PID-namespace two-holder reproduction under `unshare --pid`; `metaproc`
  `mkdir_lock.py` two-holder and age-eviction reproductions; local `lockf` versus
  `flock` intra-process and close-any-fd tests.
- **Executed on macOS APFS** (first pass): full `tbd` lockfile test suite (43 tests
  across 4 files, all passing); `flock` versus `lockf` on `O_RDONLY` directory fds,
  separate opens, `dup`, and close-any-fd; `F_OFD_SETLK` separate-fd exclusion and
  close-any-fd preservation; 4-thread `mkdir` exclusion without `threading.Lock`;
  `metaproc` `mkdir_lock.py` two-holder ABA race, age-only live eviction, and displaced
  `release()` deleting the successor’s lock.
- **Executed on Linux 6.18 ext4 with Python 3.13** (review B of #387): directory
  `rename` semantics; `flock` with `fstat == lstat` re-verification and an unlink during
  the hold; `flock` across a PID namespace and a bind mount; and strif `mkdir_lock` (PR
  #17 at `43fa7b4` and `df4b92e`) across the same boundary, uncontended cost, `fork()`
  inside the critical section, and two users in a sticky directory.
- **Executed on Linux 6.18 with Python 3.13** (review C of #387 and the runs that
  addressed it, ext4 and tmpfs): `flock` on a per-mount-namespace `/run` guarding shared
  state; strif `mkdir_lock` at `4c49134` and `45d9e49` with a record from an earlier
  boot, from another PID namespace, and from another time namespace; mixed `flock`, OFD,
  and `lockf` calls on one file; `fork()` with a held `flock`; a `mkdir` lock without
  automatic reclaim under the counter oracle; and two users sharing a strif lock through
  a setgid directory.
- **Executed on Linux 6.18 ext4 with Python 3.13** (re-pin to strif `987fb7c`, in the
  initial PID namespace): a record from another PID namespace or boot under an equal, a
  different, and no instance ID; a live holder under a shared instance ID; records whose
  boot ID names this boot in upper case or without hyphens, and an earlier-boot record
  under the node name `(none)` (private UTS namespace), each also at `45d9e49`; the
  `holder_state` of a live, a dead (`reclaim_dead=False`), and an invalid holder; and
  blank and unexpanded instance IDs.
- **Executed on Linux 6.18 ext4 with Python 3.13** (review D of #387, run again at strif
  `5cf6ea9`): two containers of one pod under one instance ID and under one ID each; a
  crashed daily run retried under its dated ID; a live holder reported `dead`, then
  retried with reclaim switched on; a nested acquire; machine IDs unreadable on one or
  both sides; and earlier-boot records under generic host names.
  Also, at `9ba82a6`, a child launched into a new PID namespace with an inherited
  `STRIF_LOCK_INSTANCE_ID`.
- **Verified from primary source or official documentation only (not live-executed):**
  NFSv3, NFSv4, SMB (RFC text and the Linux SMB client source), Windows NTFS, and
  `gcsfuse`.

## Findings

### OS Advisory Locks (`flock`, `fcntl`/`lockf`, `F_OFD_SETLK`, `LockFileEx`)

Kernel advisory locks have distinct ownership, fd-mode, and network semantics that
frequently surprise callers who treat them as interchangeable.

#### Local POSIX semantics (executed on Linux ext4 and macOS APFS)

- **`fcntl(F_SETLK)` and `lockf(3)` are per-process on every POSIX filesystem.** Two
  threads or two separate `open()` calls in the same process do not exclude each other,
  and calling `close()` on *any* file descriptor referring to that inode releases all
  `fcntl`/`lockf` locks held by that process.
  Requiring `F_WRLCK` on an `O_RDONLY` descriptor returns `EBADF` on every filesystem
  (`torvalds/linux` `fs/locks.c:2548-2560`, `check_fmode_for_setlk`; confirmed on macOS
  APFS, where `fcntl.lockf(dir_fd, LOCK_EX | LOCK_NB)` fails with `EBADF`).
- **`flock(2)` is per open file description (`struct file`).** Two separate `open()`
  calls in the same process exclude each other (`EAGAIN`/`EWOULDBLOCK`), and closing a
  second independently opened fd leaves the first lock intact (confirmed on Linux ext4
  and macOS APFS). Threads sharing one fd, a `dup()`ed fd, or an fd inherited across
  `fork()` share the same open file description and do not exclude each other.
  Calling `flock(LOCK_EX)` on an `O_RDONLY` directory fd succeeds on macOS APFS and
  local Linux ext4.
- **`F_OFD_SETLK` (open file description locks)** entered POSIX.1-2024 and fixes
  `fcntl`’s per-process and close-any-fd defects on Linux (`fs/locks.c:2589-2606`,
  setting `flc_owner = filp`), macOS (XNU `bsd/sys/fcntl.h:354-358`; verified live on
  macOS APFS, where separate fds in one process exclude with `EAGAIN` and closing an
  unlocked fd preserves the lock), and illumos (`sys/fcntl.h`). It is unavailable on
  Windows and on the BSDs: NetBSD’s `sys/sys/fcntl.h` (revision 1.59) defines no
  `F_OFD_*` command, and neither do FreeBSD, OpenBSD, or DragonFly BSD. It shares kernel
  locks’ network-mount caveats.
- **Windows** has no `fcntl.flock`; it provides mandatory byte-range locking
  (`LockFileEx` / `msvcrt.locking`) with different file-sharing and rename rules.
  Python’s `filelock.FileLock` wraps `fcntl.flock` on Unix (`UnixFileLock`) and `msvcrt`
  on Windows (`WindowsFileLock`); its `SoftFileLock` is an `O_CREAT | O_EXCL` existence
  lock, not a kernel lock.

#### Linux NFSv3 and NFSv4 semantics (source-verified against `torvalds/linux`)

- **`flock(LOCK_EX)` on an NFS directory fd succeeds silently and is host-local (not
  `EBADF`).** `nfs_dir_operations` (`fs/nfs/dir.c:61-68`) defines neither `.flock` nor
  `.lock`. In `SYSCALL_DEFINE2(flock)` (`fs/locks.c:2306-2324`), an `O_RDONLY` directory
  fd has `FMODE_READ` set, passes the VFS check, finds `f_op->flock == NULL`, and falls
  back to generic local VFS `locks_lock_file_wait()`. No RPC reaches the NFS server on
  either NFSv3 or NFSv4. For cross-host coordination, silent host-local success is worse
  than a crash because two hosts enter the critical section without error.
- **Regular files on Linux NFS (since 2.6.12):** `nfs_file_operations`
  (`fs/nfs/file.c:998-1013`) wires `.flock = nfs_flock`, which simulates `flock` using
  whole-file byte-range locks on the server (`fs/nfs/file.c:977-995`). Consequences:
  - `flock` and `fcntl` locks interact on the NFS server (unlike local Linux, where they
    are independent).
  - On **NFSv4**, `nfs4_proc_lock` (`fs/nfs/nfs4proc.c:7789-7801`, added by commit
    `55725513b5ef9d462aa3e18527658a0362aaae83`) explicitly checks `FMODE_READ` for
    `F_RDLCK` and `FMODE_WRITE` for `F_WRLCK`, returning `-EBADF` for `flock(LOCK_EX)`
    on an `O_RDONLY` regular file.
  - On **NFSv3**, `nfs3_proc_lock` (`fs/nfs/nfs3proc.c:1008`) delegates directly to
    `nlmclnt_proc` (`:1023`, `fs/lockd/clntproc.c:162`) with no client-side
    `FMODE_WRITE` check; because NFSv3 is stateless (no open RPC), a Linux `nfsd`
    server’s `nlm_fopen` (`fs/nfsd/lockd.c:29-82`, opening with the mode from
    `fs/lockd/svcsubs.c:76`) checks server-side write permission (`NFSD_MAY_WRITE` with
    `NFSD_MAY_OWNER_OVERRIDE`, `:51-52`) rather than the client fd’s `O_RDONLY` mode and
    maps open errors to `-ESTALE` (`:76`) or `-ENOLCK` (`:78`), not `-EBADF`.
  - **Close-any-fd does not apply to `flock` on Linux NFS:** `flock_make_lock`
    (`fs/locks.c:484-491`) sets `flc_owner = filp` and `FL_FLOCK`. Both NFSv3
    (`fs/lockd/clntproc.c:491-492, :501`) and NFSv4 (`fs/nfs/nfs4state.c:945`;
    `fs/nfs/nfs4proc.c:7633` sends the lock and `:7639` records it, after the
    `FL_ACCESS` pre-check at `:7616-7617`) key the remote lock owner on `flc_owner`
    (`filp`) and insert VFS tracking into `ctx->flc_flock`. `locks_remove_posix`
    (`fs/locks.c:2768-2782`), called on every `close()`, checks only `ctx->flc_posix`
    and leaves `FL_FLOCK` locks on other fds intact.
- **Mount-option degradation and crash recovery:** On NFSv2 and NFSv3 mounts, `nolock`
  sets `NFS_MOUNT_LOCAL_FLOCK` and `NFS_MOUNT_LOCAL_FCNTL`
  (`fs/nfs/fs_context.c:665-674`) and `local_lock=flock` or `all` sets
  `NFS_MOUNT_LOCAL_FLOCK` (`:995-1004`); `nfs_flock` reads the flag
  (`fs/nfs/file.c:988`) and silently takes a host-local lock.
  For an NFSv4 mount the client clears these flags (`fs/nfs/fs_context.c:1552-1554`), so
  neither option degrades NFSv4 locking.
  Under NFSv3 NLM, the server’s **grace period** (`fs/lockd/svclock.c:505-512`) applies
  to *server* restart so clients can reclaim locks; if an **NFSv3 client** hard-crashes
  without rebooting and sending an NSM (`statd`) notification, its NLM locks persist
  until that client reboots or an administrator clears them.
  NFSv4 replaces sideband NLM with server-managed leases that expire automatically after
  a dead client stops renewing.
- **Liveness-probe hazard:** Using non-blocking `flock(LOCK_EX | LOCK_NB)` to decide
  whether another worker is alive before deleting staging directories turns any
  host-local degradation (`nolock`, `local_lock`, directory fd, or FUSE mount) into
  active deletion of live data.

#### When kernel locks are the right choice, and what a portable lock costs

A kernel lock is the right choice when every process that can reach the protected state
runs on this host and opens one lock file that the tool creates in a host-local location
it controls: in practice the state lives there too (`/run/<name>` for a system service,
`$XDG_RUNTIME_DIR` for one user’s login sessions), or is a per-host resource such as a
daemon singleton. The kernel then releases the lock once every process holding its
descriptor has exited, `SIGKILL` included, and a `flock` cycle takes microseconds.
Where the lock file lives does not say who can reach the state: in review C, two
processes in separate mount namespaces, each with its own tmpfs at `/run` as two
containers have, both held `flock` on `/run/demo-tool/data.lock` while updating one
shared data directory, and a counter incremented twice under the lock ended at 1. A
kernel lock is a hazard when the state is at a user-chosen or shared location (a
repository, a workspace, a home directory), because the cases above degrade silently (an
NFS directory fd, a `nolock` or `local_lock` NFSv2/v3 mount, an object-store FUSE mount)
and a crashed NFSv3 client orphans its NLM locks.
Not every network case fails: `flock` on an NFS regular file reaches the server, and
NFSv4 frees a dead client’s locks when its lease expires.
Git takes the same position for repository paths: its lockfile API creates
`<target>.lock` with `O_CREAT | O_EXCL` (`tempfile.c:141-146` at `v2.56.0`), uses no
kernel lock, and never breaks a stale lock automatically (`lockfile.c:254-300` reads an
optional PID file only to word the error).

A portable lock buys independence from the mount’s lock support at a price.
Review B of #387 measured it on Linux 6.18 ext4 with Python 3.13 against strif PR #17
(`43fa7b4` and `df4b92e`; numbers below are at `df4b92e`, and later changes are noted):

- **Recovery is local.** A portable lock infers death from its record, automatically
  only for an owner on this machine and in the same PID namespace.
  strif also takes a record with this machine’s host name and machine ID but another
  exact boot ID as proof that its owner died before a reboot, on Linux only in the
  initial PID namespace, so a container never reclaims across a reboot unless its
  deployment sets an instance ID (see the reference protocol below).
  That rule relies on host name and machine ID being unique among the machines that
  share the directory: with a live holder’s record rewritten to another boot ID, a
  contender in the initial PID namespace acquired at once, as it would against a
  same-named clone. With the machine ID rewritten too, or with the contender in a new PID
  namespace, it timed out, and so did a contender in a new time namespace facing an
  unchanged record. With the holder in the host PID namespace and a contender in a new
  PID namespace reaching the lock through a bind mount, a `SIGKILL`ed holder’s lock
  could not be reclaimed (`LockTimeoutError` after the full 3 s timeout), as the scoping
  rule requires; a contender in the original namespace reclaimed it in 1 ms.
  `flock` in the same setup excluded the contender while the holder lived and passed to
  it at once after the kill, since a bind mount shares one kernel.
  VM-backed file sharing (such as Docker Desktop), where two kernels are involved, was
  not tested. The runs above predate `987fb7c`, where a boot ID counts as exact only in
  the form the kernel reports it, and the host must be non-empty and not generic (now
  including `(none)`, the Linux node name until one is set).
  With a live holder’s record rewritten to this boot’s ID in upper case or without
  hyphens, a contender in the initial PID namespace acquired at once at `45d9e49` (6 ms
  and 12 ms), evicting a live holder, and timed out with `holder_state` `unknown` at
  `987fb7c`. Under the node name `(none)`, a dead holder’s record rewritten to another
  exact boot ID was reclaimed at `45d9e49` (11 ms) and timed out at `987fb7c`; under
  `vm2` it was reclaimed (3 ms).
  At `5cf6ea9` (review D), the same case timed out with `unknown` under
  `localhost.localdomain` and `LOCALHOST` and was reclaimed under `vm2` (4 ms).
  With the machine ID unreadable on both sides, a dead holder was reclaimed (3 ms),
  since two absent machine IDs compare equal (rule 6.1); with only the contender’s
  unreadable, it timed out with `unknown`.
- **Contenders must run as one user,** or share a group with umask `002` on a setgid,
  non-sticky directory.
  In a mode-`1777` directory, with user A holding the strif lock and user B waiting, A’s
  release raised `PermissionError`, the lock stayed on disk after A exited, and B timed
  out (at `43fa7b4`, B failed at once with `EPERM` instead).
  Review C ran the same case at `4c49134`: B raised `PermissionError` at once, naming
  the rule, and A released normally, which strif’s reference at `1e8555e` specifies.
  In review C’s mode-`2775` setgid directory, B took over and reclaimed a dead holder’s
  lock with umask `002`, and failed at once with umask `022`. A `flock` on a mode-`0644`
  file in the same directory excluded both users and passed to B when A exited.
- **Cost.** An uncontended acquire and release took 1.09 ms at the median on ext4 (p99
  1.73 ms; 0.55 ms on tmpfs) and 135 system calls, against 1.8 µs for `open`, `flock`,
  unlock, and `close`. Later commits flush the staged record before publishing it;
  strif’s reference at `1e8555e` counts 136 system calls per cycle and about 0.3 ms more
  per cycle on a disk mounted `nobarrier`, and more on a disk that honors flushes.
  A portable lock also polls and has no shared mode.

Two hazards often attributed to kernel locks apply to every lock path:

- **`$TMPDIR` isolation** (macOS `/var/folders` per user, systemd `PrivateTmp`,
  containers): processes that compute different paths exclude nobody, whatever the lock.
- **Age-based cleaners** (`systemd-tmpfiles`, `tmpwatch`) remove an old lock directory
  as readily as a lock file.
  `systemd-tmpfiles` skips any entry with a BSD lock held on it (`tmpfiles.d(5)`,
  “Age”), which protects a held `flock` file and never a lock directory.

The unlink-while-waiting race needs a stronger precondition than re-verification.
With every contender re-verifying `fstat(fd) == lstat(path)` after `flock`, holder A
acquired and verified, a cleaner unlinked the file, and C opened the path (a new inode),
acquired, and verified while A still held its lock (review B, Linux ext4).
Re-verification protects a waiter that opened the file before the unlink, not the
current holder, so a kernel lock needs a file that nothing unlinks or replaces while any
contender may hold or wait for it.

Two more kernel-lock conditions came from review C, and both were run again on Linux
6.18 ext4 while addressing it:

- **One lock call per file.** A `flock` lock and a byte-range lock on one local file do
  not exclude each other: with `flock(LOCK_EX)` held, another process acquired an OFD
  write lock and a `lockf` lock on the same file, and both reverse orders succeeded too.
  OFD and classic `fcntl` locks did conflict with each other.
- **Inherited descriptors.** A child forked while the lock is held shares the open file
  description. A child that called `flock(fd, LOCK_UN)` released the parent’s lock while
  the parent was still inside (closing the inherited descriptor did not), and with the
  holder killed by `SIGKILL` and reaped, a forked worker that never touched the lock
  kept it for 3 s, until it exited.

SQLite coordinates through the same OS byte-range locks (see the SQLite section below),
so its rule of keeping mutable databases on host-local storage is the same precondition.

### Network Filesystem Primitives: `mkdir(2)`, `rename(2)`, `link(2)`, and `O_APPEND`

- **`mkdir(2)` atomicity and the RFC 1813 §4.5 liveness caveat:** `mkdir(2)` fails with
  `EEXIST` when the directory exists on local macOS, Linux, and Windows NTFS, and
  excludes threads within one process without a separate `threading.Lock` (verified on
  macOS APFS: a 4-thread stress test yielded `max_concurrent_holders = 1`). NFSv3 and
  NFSv4 servers refuse an existing name (`NFS3ERR_EXIST`) by specification; NFS and SMB
  were not executed. NFSv3 `MKDIR` is non-idempotent: if the server creates the
  directory, the reply is lost, and the client retransmission misses the server’s
  duplicate request cache (RFC 1813 §4.5; for example after a server reboot or cache
  eviction), the creator itself receives `NFS3ERR_EXIST` (`EEXIST`). Safety holds (no
  second holder enters), but liveness requires empty-directory stale recovery or
  operator cleanup.
- **Directory `rename(2)` onto an existing directory (executed on Linux 6.18 ext4; NFS
  and SMB source-inferred):** renaming a non-empty directory onto a non-empty directory
  fails with `ENOTEMPTY`, onto an *empty* directory silently replaces it, and onto a
  regular file or a symlink fails with `ENOTDIR`, so a lock published by rename must own
  its path exclusively.
  - **NFS:** RFC 1813 §3.3.14 says an NFSv3 server “should” return `NFS3ERR_EXIST` for a
    non-empty directory target, and RFC 7530 §16.27 gives `NFS4ERR_EXIST` for NFSv4. The
    Linux NFS client rejects all rename flags (`fs/nfs/dir.c:2786-2787`), so there is no
    `RENAME_NOREPLACE` to fall back on; exclusion rests on server behavior that no test
    here exercises.
  - **SMB:** when a rename fails with `EACCES` or `EEXIST` and the target exists, the
    Linux SMB client removes the target (`cifs_rmdir` for a directory) and renames again
    (`cifs_rename2`, `fs/smb/client/inode.c:2683-2710`). For a non-empty target the
    removal fails and the caller gets `ENOTEMPTY` or `EEXIST`, so exclusion holds; an
    empty target is replaced in two steps, and any other removal failure returns the
    first error, which can be `EACCES`. A protocol must therefore classify `EACCES` or
    `EPERM` from its commit rename by inspecting the lock path.
  - **Windows:** `MoveFileExW` without `MOVEFILE_REPLACE_EXISTING` refuses an existing
    destination; strif’s Windows CI exercises this for directories.
- **`rename(2)` replacement across NFS and Windows (source-verified):**
  - On NFS, replacing a file via `rename(2)` can cause readers on other clients holding
    the replaced file handle to receive `ESTALE` (and concurrent lookups can see
    `ENOENT`); readers should retry on `ESTALE`/`ENOENT`.
  - On Windows, replacing an open file fails with `EPERM`, `EACCES`, or `EBUSY` whenever
    any open handle lacks `FILE_SHARE_DELETE` (including Python’s default `open()`);
    writers targeting Windows need bounded retries on those errors.
- **`link(2)` for create-only files versus lock protocols (source-verified):**
  `link(temp, final)` followed by `unlink(temp)` is a standard POSIX/NFS atomic
  no-replace commit for regular files (used in `tbd`’s
  `packages/tbd/src/file/bounded-file.ts:339` and as a fallback in Rust
  `tempfile::NamedTempFile::persist_noclobber` when `renameat2(RENAME_NOREPLACE)` on
  Linux or `renameatx_np(RENAME_EXCL)` on macOS is unavailable), with the known caveat
  that a crash before `unlink(temp)` leaves a residual staging hard link.
  Lock protocols avoid `link(2)` because hard links are unsupported on FAT/exFAT and
  `gcsfuse` (`ENOSYS`, below).
  tbd’s lock keeps acquiring when `link` fails
  (`packages/tbd/tests/lockfile-acquisition-race.test.ts:268`, which mocks the failure
  on a local disk).
- **`O_APPEND` across NFS clients (source-verified):** NFS has no wire-level append RPC;
  every `WRITE` RPC carries an explicit byte offset.
  In Linux `nfs_file_write` (`fs/nfs/file.c:769-783`), `IOCB_APPEND` revalidates the
  cached file size (`nfs_revalidate_file_size`), and the generic write path then writes
  at `i_size`. Two NFS clients appending concurrently to one file can read the same
  `i_size` and **overwrite** each other’s bytes rather than merely interleaving lines.
  Use one append file per writer (merged on read) or serialize writers under a mutex.

### Reference Protocol: strif `mkdir_lock/v1.0`

strif PR #17 (`src/strif/mkdir_locking.py` at `1e8555e`, to ship in strif 4.0.0)
implements the staged-rename family and specifies it in Part 2 of
[`docs/mkdir-lock-reference.md`](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md),
which defines the layout, record schemas, and step order this brief does not repeat.

- **Layout and record:** the lock directory `<name>/` holds only `lock_info.json`
  (`format`, `lock_name`, `token`, and a nested `owner` with `pid`, `host`,
  `machine_id`, `boot_id`, `pidns`, `timens`, `instance_id`, `create_time`, and
  `start_ticks`). `machine_id` is a keyed hash of `/etc/machine-id`, the macOS hardware
  UUID, or the Windows `MachineGuid`, never the raw identifier.
  The record carries no acquisition time; the lock directory’s `mtime` shows it.
  The staged record is flushed before the rename that publishes it.
  Staging directories, tombstones, cleanup directories, and hazard guards
  (`stage-<id>/`, `stale-<token>/`, `clean-<id>`, `guard-<id>`) live in one
  `.<name>.locktmp/` directory beside it, which is removed whenever empty.
  An unknown major format or a missing `format` fails closed.
- **The case-study defects it closes:** tbd `lockfile.ts` releases to a separate
  unguarded `.released-<token>` path and prunes tombstones without guards; strif
  releases and reclaims through one deterministic `stale-<token>` tombstone behind
  `guard-<id>` hazard guards.
  tbd compares host and PID only; strif scopes liveness to host and machine ID (or an
  instance ID), boot ID, PID and time namespaces, and start ticks (probing a same-boot
  owner only when both namespaces match and the reader’s `/proc` belongs to its own PID
  namespace), proves an earlier boot only under the conditions above, treats a PID
  namespace unreadable on both sides as unknown, and falls back to `kill(pid, 0)` when
  `/proc/<pid>/stat` returns `ENOENT`, which Linux returns for other users’ live
  processes under `hidepid=2` (`fs/proc/base.c:759-768`). metaproc `mkdir_lock.py`
  reclaims by in-place `rmdir`, evicts by age, and releases without an ownership check;
  strif reclaims only proven-dead owners, by rename, and releases only a matching token
  and inode.
- **Process ownership:** a handle is released only by the process that acquired it, so a
  forked child that leaves the critical section does not release the parent’s lock.
  At `43fa7b4` it did, and a second acquisition then succeeded while the parent was
  still inside (review B); `df4b92e` fixed this.
  Git has the same rule for its exit cleanup, which removes lockfiles only when
  `owner == getpid()` (`tempfile.c:66-75`).
- **Preconditions and boundary:** every contender runs as the same user, or shares a
  group with umask `002` on a setgid, non-sticky directory.
  strif’s CI runs its multi-process and fault-injection tests on Linux, macOS, and
  Windows local filesystems; NFS and SMB are designed for but not live-tested.
- **Instance IDs (opt-in):** `instance_id=` or the `STRIF_LOCK_INSTANCE_ID` environment
  variable names the place or role a process runs as, and is recorded as given.
  An ID equal on both sides stands in for host and machine ID in the scope rule (6.1),
  and a holder under the reader’s own ID in another exact boot or another PID namespace
  is dead (rule 6.2), on any host, because the contract (Part 1, “Instance IDs”) asserts
  that at most one live run uses an ID at a time, each in one boot and PID namespace.
  Something other than the lock must guarantee that: safe sources are those the runtime
  keeps unique (a StatefulSet pod name, a UUID kept in a container’s own storage, a
  unique host name in the initial PID namespace; one ID per container when a pod’s
  containers do not share a PID namespace), and unsafe ones are shared or copied (a
  Deployment name, anything baked into an image, an ID that old and new pods share
  during a rolling update).
  A daily pipeline’s `name-<date>` ID is safe only when the scheduler forbids overlap
  (for example a CronJob with `concurrencyPolicy: Forbid` and
  `podReplacementPolicy: Failed`) and nobody reruns it by hand.
  A blank ID, or one with an unexpanded `$(NAME)` or `${NAME}` reference (a Kubernetes
  variable defined later in the `env` list is left literal, so every replica would share
  it), raises `ValueError` before anything is written.
  A new random ID per start is safe but recovers nothing; the ID is not a lease.
  Child processes inherit the variable, so a child launched into another PID namespace
  (a sandbox, a nested container, `unshare`) that keeps it takes its parent’s live lock;
  unset it, or give that child its own ID, before launching it.
  Run at `9ba82a6`: with the parent holding under an inherited `worker-01`, a child in a
  new PID namespace that kept the variable acquired in 4 ms (the parent’s release
  returned `False`); with the variable unset, it timed out with `unknown`. Run at
  `5cf6ea9` (review D): two processes in separate PID namespaces, as two containers of a
  pod are by default, both held a lock under `web-0` (the second acquired in 4 ms during
  the first’s hold, whose release returned `False`); under `web-0/app` and
  `web-0/sidecar` the second timed out with `unknown`. A daily run under
  `nightly-pipeline-2026-12-20` killed while holding was reclaimed by a retry under the
  same ID in a new PID namespace in 4 ms; with no ID the retry timed out with `unknown`.
  Run at `987fb7c`: a dead holder under `worker-01` whose record names another PID
  namespace, or another host, machine ID, and boot, was reclaimed by a `worker-01`
  contender in 4 ms, and a contender with no ID or with `worker-02` timed out with
  `holder_state` `unknown`. A live holder under `worker-01` whose record names another
  PID namespace, which is what a second overlapping run looks like, was taken over in 5
  ms: the contract, not the lock, prevents that.
  A whitespace-only ID, `$(POD_NAME)`, and `STRIF_LOCK_INSTANCE_ID='${POD_NAME}'` raised
  `ValueError`; an empty variable recorded no ID.
- **Timeouts and `holder_state`:** `timeout` bounds one caller’s wait and never expires
  a lock (there is no age-based expiry, and no infinite wait).
  The reference sizes it to the longest legitimate critical section times the number of
  processes that may wait at once, plus a margin, since waiters poll with jitter and are
  not queued: `0` for a try-lock, seconds for interactive tools, the 30 s default for
  short metadata updates, minutes for batch steps, and a `poll_interval` of 0.25 to 1 s
  on NFS or SMB. `LockTimeoutError.holder_state` is `running` (a live process with the
  holder’s PID and start time, possibly the caller, since the lock is not reentrant),
  `contended`, `unknown` (not proven dead), `dead` (proven dead, not reclaimed), or
  `invalid`; callers retry the first two later (never `running` held by the caller
  itself), retry `unknown` within the budget for a busy lock and then escalate, retry
  `dead` only if they already passed `reclaim_dead=True` and the timeout came first, and
  otherwise escalate, as for `invalid`. Never switch `reclaim_dead` on to get past
  `dead`: a deployment turns reclaim off where the proof is not trustworthy (for
  example, machines cloned with one machine ID), and the proof would then take a live
  lock. Run at `987fb7c`: an unchanged live holder gave `running`, a dead holder with
  `reclaim_dead=False` gave `dead` with the token-bound release call in the message, and
  a lock directory holding a non-JSON record gave `invalid`. Run at `5cf6ea9` (review
  D): a live holder whose record named an absent PID, as a snapshot clone sees a holder
  alive on another clone, gave `dead` under `reclaim_dead=False`, and a retry with
  reclaim switched on took the live lock in 3 ms (the holder’s release returned
  `False`); a nested acquire in the holding process gave `running` on each of three
  retries.
- **Not interoperable with `lockfile.ts`:** the layouts differ, so the two must never
  share a lock path, and moving a path from one protocol to the other needs a
  stop-everything cutover.

### FUSE Mounts Over Object Storage (`gcsfuse` Source Audit)

Verified against `GoogleCloudPlatform/gcsfuse`, `jacobsa/fuse`, and Linux `fs/fuse/`
(not live-executed):

- **`flock` and `fcntl` are silently host-local:** `gcsfuse` `cmd/mount.go:183-206`
  mounts via `jacobsa/fuse.MountConfig`. `jacobsa/fuse/connection.go:187-247` sets
  `initOp.Flags` and never sets `FUSE_FLOCK_LOCKS` or `FUSE_POSIX_LOCKS`. Linux
  `fs/fuse/inode.c:1298-1306` therefore sets `fc->no_lock = 1` and `fc->no_flock = 1`,
  and `fs/fuse/file.c:2552-2592` services both `fcntl` and `flock` purely in the local
  kernel VFS with no calls to GCS.
- **Hard links fail with `ENOSYS`:** `internal/fs/fs.go:470` embeds
  `fuseutil.NotImplementedFileSystem` without defining `CreateLink`, and
  `jacobsa/fuse/fuseutil/not_implemented_file_system.go:93-97` returns `fuse.ENOSYS`.
- **`mkdir` is preconditioned, but directory locks still break:** `MkDir`
  (`internal/fs/fs.go:2010-2029`) maps `*gcs.PreconditionError` to `EEXIST`. However:
  - `rmdir` is non-atomic: `gcsfuse` lists objects with the directory prefix and then
    deletes the placeholder object if empty (`docs/semantics.md:458-466, :506-511`).
  - Stat and type caches are enabled by default (60s TTL; 5s negative cache; infinite on
    high-performance machines) and invalidate consistency guarantees unless disabled
    (`docs/semantics.md:172-177, :207-224`).
  - Directory `mtime` is not tracked (`docs/semantics.md:453, :558`).
  - Directory `rename` is disabled by default on flat-namespace buckets.
    On hierarchical namespace (HNS) buckets, `RenameFolder` is atomic when the
    destination does not exist (`docs/semantics.md:555-556`). Because the underlying GCS
    `RenameFolder` API does not allow renaming onto an empty existing directory,
    `gcsfuse`’s FUSE handler (`renameHierarchicalDir`, `internal/fs/fs.go:2658-2691`)
    works around it with a non-atomic two-step `DeleteChildDir` (`:2662-2676`, returning
    `ENOTEMPTY` if non-empty) followed by `RenameFolder` (`:2688`).
  - Implicit directories and `foo` versus `foo/` name conflicts further diverge from
    POSIX (`docs/semantics.md:360-370, :518-526`).
- **Concurrent writes and appends:** Modifying an existing object re-uploads the entire
  object except appends to files of at least 2 MiB, which upload only appended bytes
  (`docs/semantics.md:107-116`). Across separate mounts, the first flush wins and
  concurrent mounts receive `syscall.ESTALE` on `fsync`/`close`
  (`docs/semantics.md:145-166`)—a lost update that surfaces as an error rather than a
  silent line drop, provided the caller checks `close()`.

### SQLite on Shared Mounts and `?mode=ro&immutable=1`

- SQLite relies on POSIX byte-range locking (and WAL shared-memory files), which
  corrupts or stalls on NFS and SMB. Keep mutable SQLite databases and derived query
  indexes in host-local storage.
- Opening a read-only SQLite snapshot on a shared mount with `?mode=ro&immutable=1`
  requires a `file:` URI (`uri=True` in Python).
  Per the SQLite URI documentation, `immutable=1` disables **all** locking and change
  detection: if the underlying file is ever modified in place while open, SQLite
  documents incorrect query results or `SQLITE_CORRUPT`. Use `immutable=1` only on
  strictly write-once snapshot files (for example content-addressed or versioned paths)
  that are never updated in place.

### Case Study 1: `jlevy/tbd` Reference Modules

Inspected at commit `87b5521` and executed via `vitest` on macOS APFS:

- **`packages/tbd/src/utils/lockfile.ts`:** Implements a zero-dependency directory lock
  backed by **43 passing tests** across 4 files (`lockfile.test.ts`: 15,
  `lockfile-acquisition-race.test.ts`: 14 including both `it.each(['open', 'write'])`
  cases, `lockfile-win32-eperm.test.ts`: 4, `lockfile-sidecars.test.ts`: 10). Documented
  in `packages/tbd/docs/tbd-design.md` §4.15 ("Local Web View", subsection “Concurrency
  and Snapshot Safety”).
  - **What is shipped today:** pre-built owner sidecar directory (`mkdir` sidecar, then
    `open(..., 'wx')` for `record` containing `{version: 1, token, host, pid}`,
    `lockfile.ts:403-426`); atomic `mkdir` election (`:653`) and `dev`/`ino`
    fingerprinting (`:654-694`) before renaming prepared owner into `<lock>/owner`
    (`:661`, non-empty directory prevents delayed installers from overwriting a
    successor); non-poisoning `utimes` heartbeat at `min(60s, floor(staleMs / 3))`
    (`:326-356`); release-by-rename to `<lock>.released-<owner.token>` (`:560-588`);
    fail-closed age-gated stale recovery (`:758-772`) quarantining proven-dead same-host
    locks to retained `<lock>.stale-<owner.token>` (`:541-552`); bounded 1s Windows
    delete-pending `EPERM` retry (`:135, :721-728`); raw rethrow of non-`EEXIST` errors
    and refusal of non-directories (`:731-756`, though using `stat()`, not `lstat()`, so
    symlinks to directories are followed); `timeoutMs > staleMs` invariant (`:65`,
    `DATA_SYNC_LOCK_OPTIONS` = 35m timeout / 30m stale).
  - **What is not shipped (tracked separately):** `lockfile.ts` has no in-process mutex,
    no 1–2s stderr waiting notice, no cross-host heartbeat-lease policy (remote owners
    always fail closed at `:288-290`), and no fast dead-PID path ahead of `staleMs`
    (`tbd-iiys`, `spec_path: plan-2026-08-14-external-sync-and-traceability.md`, Phase 2
    of `plan-2026-08-28-sync-convergence-and-stability.md`).
  - **Verified PID-namespace defect (`tbd-s20n`, blocking `tbd-iiys`):** The module
    header (`:7-9`) notes automatic stale recovery requires one host identity and one OS
    PID namespace, but the record stores only `{version, token, host, pid}` and
    `ownerIsDefinitelyDead` (`:287-299`) checks only `owner.host === hostname()` and
    `process.kill(owner.pid, 0) → ESRCH`. Prior review reproduced two concurrent holders
    in unmodified `withLockfile` on Linux 6.18 ext4 when a holder blocked past `staleMs`
    and a waiter ran under `unshare --pid` with the same hostname.
    Moving the PID probe ahead of `staleMs` without adding boot ID, process start time,
    and (on Linux) PID-namespace identity would remove the heartbeat/age shield and
    admit two holders on first contention across containers (`--uts=host`, fixed compose
    hostname), WSL and Windows sharing a checkout, or cloned VMs.
    Without start time and boot ID, PID reuse can also wedge recovery indefinitely.
  - **Platform liveness-probe trap (source-verified):** Node.js `process.kill(pid, 0)`
    calls `libuv` `uv_kill` → `uv__kill` (`src/win/process.c:1412-1432, :1459-1484`),
    which implements `case 0` as a non-destructive Windows health check (`OpenProcess` →
    `GetExitCodeProcess` → `WaitForSingleObject`). In Python on Windows, CPython
    `Modules/posixmodule.c:10275-10301` checks
    `sig == CTRL_C_EVENT || sig == CTRL_BREAK_EVENT` before `TerminateProcess`, and
    `signal.CTRL_C_EVENT == 0`. Thus `os.kill(pid, 0)` invokes
    `GenerateConsoleCtrlEvent(CTRL_C_EVENT, pid)` (sending Ctrl+C to a console process
    group) rather than probing liveness.
  - **Release check-then-rename window (inferred from code):** `releaseOwnedLock`
    (`:563-565, :583`) checks `assertLockOwner` before `rename(lockPath, sidecar)`. If
    ownership was lost in between (via manual removal or a cross-PID-namespace false
    death), `rename` displaces the successor before line 583 detects the mismatch and
    throws `LockOwnershipLostError`.
  - **Additional shipped gaps against guideline invariants (source-verified):**
    `lockfile.ts` calls `stat()` rather than `lstat()` (`:70, :223, :499, :740`), so a
    symlink at `<lock>` pointing to a directory passes `!lockStat.isDirectory()`
    (`:751`) and `removeLockDir` (`:499-501`) follows a symlink at `<lock>/owner`
    pointing to a directory; `SIDECAR_KINDS` (`:379, :560, :856`) enumerates only
    `.owner-*` and `.stale-*` (omitting `.released-*`, leaving failed Windows release
    cleanups untracked); age gating compares client wall clock against filesystem
    `mtime` (`:758`, `Date.now() - lockStat.mtimeMs > staleMs`, safe against live
    eviction only because `ownerIsDefinitelyDead` gates non-empty locks, though
    persistent skew can livelock empty provisional directories at `:760-766`); and
    `LockAcquisitionError` (`:111-120`) reports only `lockPath` and `timeoutMs` without
    holder host, PID, token, or age.
    Against the guideline’s portable-lock properties, release also renames to a separate
    `.released-<token>` target with no hazard guard (`:560-565`), and nothing refuses a
    FIFO or an NTFS reparse point at the owner record or lock path.
  - **Tombstone pruning ABA window (`tbd-7gvg`, inferred from code):**
    `clearableLockSidecars` and `checkAbandonedLockRecords`
    (`doctor.ts:839-843, :3153-3155`) remove dead-owner `.stale-<token>` sidecars with
    no age bound. If a delayed waiter captured dead token `T`, stalled before
    `rename(lockPath, .stale-T)`, and resumed after `tbd doctor --fix` deleted
    `.stale-T` while successor `S` held `lockPath`, the delayed rename would displace
    `S`. Age-bounded pruning (`age > max_acquisition_timeout + wide safety margin`)
    makes pruned-tombstone ABA safety explicitly time-bounded and still fragile under
    mixed caller timeouts (e.g., a `timeout=0` pruner vs.
    a `timeout=600` or OS-paused reclaimer); eliminating that window entirely requires
    either liveness-checked hazard guards (blocking `.stale-T` pruning while any live,
    unknown, or unreadable guard exists) or avoiding automatic `.stale-*` pruning while
    reclaimers can still be pending.
- **Lock-free readers over locked writers (`data-sync-epoch.ts`,
  `snapshot-consistency.ts`, `common-dir-layout.ts`, `board.ts`):** Not fully lock-free—
  `withSharedDataSyncLock` (`common-dir-layout.ts:414-428`) acquires the writer mutex,
  atomically writes `active:<uuid>` before `fn()`, verifies `lease.assertOwned()`, and
  writes `quiescent:<uuid>` before release.
  Readers (`board.ts:1061-1092`, `packages/tbd/src/cli/web/snapshot-consistency.ts`)
  stay lock-free by checking both lock absence and matching quiescent epoch tokens on
  either side of reading a private candidate, retaining the last accepted snapshot and
  retrying later with a bound when contended (a crashed writer leaves `active` until the
  next writer completes).
- **`packages/tbd/src/file/bounded-file.ts`:** Demonstrates bounded inode-checked reads,
  same-directory atomic replacement (`writeRegularFileAtomically`), create-only
  hard-link publication (`publishBytesCreateOnly`), and injectable phase hooks
  (`onPhase`) for deterministic commit-boundary testing.

### Case Study 2: `jlevy/metaproc` Locking Modules (Defects Filed as `#136`)

Inspected at `main` `b115dc2` (confirmed public via `gh repo view`:
`visibility: PUBLIC`) and unmerged branch commit `90e0bb6`
(`claude/usage-rollup-on-signal-exit`). All confirmed defects are filed in
[jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136); both modules are
excluded from “verified reference implementations” until fixed:

- **`src/metaproc/io/mkdir_lock.py`:**
  - *Reproduced two-holder ABA race (Linux ext4 and macOS APFS):* `acquire_mkdir_lock`
    (`:137-144`) evaluates `_lock_should_be_reclaimed()` and calls `lock_path.rmdir()`
    on the canonical path with no owner token or quarantine rename.
    When two waiters observe a stale lock, W1 `rmdir`s and `mkdir`s, then W2’s `rmdir`
    deletes W1’s empty fresh lock and W2 `mkdir`s (`[['W1', 'W2'], ['W1']]`). Branch
    commit `90e0bb6` adds a valuable symlink refusal check (`is_symlink()`, preventing
    deletion through a planted symlink on a multi-tenant shared mount) and stops
    spinning on unremovable directories, but still unlinks files and `rmdir`s in place
    without owner-token verification or quarantine rename, leaving the two-holder ABA
    race open.
  - *Reproduced age-only eviction and displaced release:* `_lock_should_be_reclaimed`
    (`:166-169`) evicts live holders older than `stale_after`, and `release_mkdir_lock`
    (`:179-183`) unconditionally `rmdir`s the canonical path, deleting the successor’s
    active lock.
  - *Timing inversion and cross-clock skew:* Docstring (`:56-58`) recommends
    `stale_after >= 2 * timeout` (unenforced; defaults 30s / 60s), bounding the wrong
    quantity (without a heartbeat, safety requires `stale_after > worst_case_hold_time`)
    and preventing waiters from recovering a freshly crashed lock before timeout.
    Line 166 compares local `time.time()` against server-assigned `st_mtime`.
  - *Other gaps:* `mkdir_lock()` (`:187-193`) omits `is_stale`; no `threading.Lock`; no
    Windows delete-pending `EPERM` handling; docstring advises against `flock`/`fcntl`
    without enforcing a ban and misstates NFSv3 `flock` as degrading to local-only.
- **`src/metaproc/io/orchestrator_lease.py`:**
  - Not lock-free: wraps lease updates in `_LeaseWriteLock` (`mkdir_lock`).
  - *Silent displaced orchestrator (verified from code):* `update_heartbeat`
    (`:338-339`) returns silently when `_owns_current_lease` is false, and
    `run_process.py` (`:7679, :7743`) performs no subsequent ownership check or abort,
    letting two orchestrators run concurrently with no fencing.
  - *Age-first takeover and cross-host wall clock:* `_can_take_over` (`:175-183`) checks
    `_is_lease_stale` (age alone, subtracting another host’s UTC wall-clock string at
    `:51, :118`) before same-host PID liveness (`:182`).
  - *In-place unlink then `rmdir`, Windows `os.kill(pid, 0)`, and `fork()` inheritance:*
    `_LeaseWriteLock.__exit__` (`:266-269`) unlinks `_owner_path` then `rmdir`s in
    place; `_is_pid_alive` (`:96-106`) calls `os.kill(pid, 0)` (unsafe on Windows) with
    hostname-only matching; module-level `_owned_lease_tokens` (`:46`) has no
    `os.register_at_fork` reset.
- **`src/metaproc/runpool/host_admission.py`:** Demonstrates recording `psutil` process
  `create_time` (`:247, :392-405`) to defend against PID reuse, though `_remove_slot`
  (`:408-415`) still calls `shutil.rmtree(slot_dir)` in place (noted in `#136`).

Fixes for `#136` are in review as stacked pull requests
[jlevy/metaproc#137](https://github.com/jlevy/metaproc/pull/137) (hardened locking,
leases, and host admission) and
[jlevy/metaproc#138](https://github.com/jlevy/metaproc/pull/138) (`mkdir_lock` and host
admission on a one-rename protocol); this brief has not reviewed them.

### Supporting Atomic-Write Libraries (Source-Verified)

- **Python `strif` (`v3.2.0`, unchanged in PR #17; `atomic_output_file` at
  `src/strif/strif.py:1411-1490`):** Stages in `dest_path`’s directory and commits with
  a single `staged.replace(dest)` (`_replace_with_recovery`, `:835-864`; the replace at
  `:857`) with no Windows retry loop and no `fsync` (visibility only).
  Passing `backup_suffix` moves the old file aside before installing the new one
  (`_commit_with_backup`, `:867-920`; `dest.replace(backup_path)` at `:898`), creating a
  brief absence window for concurrent readers.
- **TypeScript `atomically` (`2.1.1`, `src/index.ts:149-191`):** Calls `fsync` on the
  staged fd by default (`options.fsync !== false`), retries
  open/write/fsync/close/rename via `stubborn-fs`, and does not `fsync` the parent
  directory.
- **Rust `tempfile` (`src/file/mod.rs:732-833`, `imp/unix.rs:94-131`,
  `imp/windows.rs:88-115`):** `persist` calls `rename` on Unix and
  `MoveFileExW(..., MOVEFILE_REPLACE_EXISTING)` on Windows (no retry loop; fails if open
  without `FILE_SHARE_DELETE`). `persist_noclobber` calls
  `rustix::fs::renameat_with(..., RenameFlags::NOREPLACE)` (`imp/unix.rs:107-113`),
  which invokes `renameat2(RENAME_NOREPLACE)` on Linux and
  `renameatx_np(..., RENAME_EXCL)` on macOS/Apple, and falls back to `hard_link` plus
  `unlink` (which can leave the staging link on crash before `unlink`).

### Real-World Multi-Process Pipeline Failure Patterns

Auditing production Python and TypeScript pipelines repeatedly surfaces four defects:

- **Staging sweepers using `flock` as a liveness probe:** A worker stages output under a
  `.lock` file and a sweeper probes `flock(LOCK_EX | LOCK_NB)` before deleting staging
  directories, deleting live data whenever `flock` degrades to host-local.
- **Directory-fd `flock` around atomic publication:** Opening a directory `O_RDONLY` and
  calling `flock(LOCK_EX)` passes every laptop test, then silently provides zero
  cross-host exclusion on Linux NFS because `nfs_dir_operations` has no `.flock`
  handler.
- **High-frequency ephemeral state on shared mounts:** Writing rate-limiter or pacing
  files hundreds of times per minute on NFS saturates metadata RPCs and adds needless
  cross-host contention.
- **Mutable SQLite on shared network mounts:** POSIX byte-range locking stalls or
  corrupts on NFS/SMB; derived indexes belong in host-local storage.

## Key Insights

1. **Choose the lock by where the protected state lives and who can reach it:** Ask
   first whether one writer process or a lock-free layout eliminates the lock.
   For state at a user-chosen or possibly shared location, use a tested portable `mkdir`
   lock beside it (never hand-rolling stale recovery from prose): kernel locks degrade
   silently on NFS directory fds, `nolock` and `local_lock` NFSv2/v3 mounts, and
   object-store FUSE, and an NFSv3 client crash orphans their locks.
   For state that only processes on this host reach, with the lock file in a host-local
   location the tool controls, a kernel lock is the simpler crash-safe primitive,
   because the kernel releases it once every process holding its descriptor has exited;
   a portable lock recovers automatically only from owners proven dead on this machine
   and in the same PID namespace (or earlier runs under a deployment’s instance ID),
   needs same-user contenders, and costs about a millisecond per cycle.
   For high-frequency local state, prefer a single-writer daemon or local SQLite.
2. **A time-reclaimed lock is a lease, not a mutex:** Checking `assert_owned()` before a
   commit narrows the race window and does not close it.
   Without fencing (create-only generation writes, or DB/object-store conditional
   writes), either fail closed with an operator recovery path or actively abort the
   displaced holder on lease loss.
3. **Host name equality does not prove a shared PID namespace:** Fast dead-PID reclaim
   without an age gate is unsafe unless owner metadata records a machine identifier,
   boot ID, process start time, and (on Linux) PID- and time-namespace identity, and
   mismatches fail closed, including a Linux PID namespace that neither the record nor
   the reader can identify.
4. **Separate timing bounds cleanly:** Without a heartbeat, `stale_threshold` must
   exceed the worst-case hold (or be disabled); with a heartbeat,
   `stale_threshold >= 3 * heartbeat_interval + max_tolerated_pause`; and
   `acquisition_timeout` must exceed `stale_threshold` if waiters should recover a
   crashed holder. Measure cross-host staleness over a local monotonic interval rather
   than comparing two hosts’ wall clocks.
   A lock that reclaims only proven-dead owners needs none of these bounds.
5. **A timeout bounds waiting; only a deployment can vouch for recovery:** In a lock
   that never breaks by age, a timeout never expires the lock, so it is sized to the
   longest critical section and its waiters, and a timeout that could not prove the
   holder dead escalates instead of retrying in a loop.
   Recovering a dead holder across restarts, reboots, or nodes needs an instance ID
   whose uniqueness something other than the lock enforces; libraries pass one through
   and never invent one.

## Comparison Matrix

Evidence notes: local POSIX behaviors were executed on Linux 6.18 ext4 and macOS APFS,
and the strif column also in strif’s Windows CI; NFS, SMB, Windows kernel-lock, and
`gcsfuse` cells are verified from kernel/upstream source and documentation (not
live-executed).

| Criterion | Lock-Free Layout (Per-Key / Write-Once / Gen Files / Per-Writer Log) | Staged Rename (strif `mkdir_lock/v1.0`) | `mkdir` Election and Owner Install (`tbd` `lockfile.ts`) | Simple `mkdir` Lock (No Reclaim) | Simple `mkdir` Lock (Age Reclaim, `metaproc` `b115dc2`) | Kernel Lock (`flock` / `LockFileEx`) | DB or Object-Store CAS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Local POSIX (macOS, Linux)** | Atomic replace (single-owner/LWW) or no-replace | Atomic one-rename publication; about 1 ms per cycle | Atomic; 43 tests pass | Atomic | Atomic acquire; ABA bug on reclaim | Atomic (per-OFD on `flock`; avoid `fcntl` in threads); microseconds | Atomic |
| **Windows (NTFS)** | Retry replace on `EPERM`/`EACCES`/`EBUSY` (`FILE_SHARE_DELETE`) | Tested in CI; delete-pending retry; refuses junctions | Tested; 1s `EPERM` delete-pending retry | Needs `EPERM` retry | Needs `EPERM` retry; cleanup races | `LockFileEx` works locally (fixed local path) | Atomic |
| **NFSv3 / NFSv4 / SMB** | Atomic rename (readers retry `ESTALE`/`ENOENT`); avoid shared `O_APPEND` | Source-inferred: server refuses non-empty rename target; lost NFSv3 `RENAME` reply recovered; SMB `EACCES` classified by inspection | Source-inferred server-atomic `MKDIR` (DRC liveness caveat) | Source-inferred server-atomic (DRC orphan needs operator) | Server-atomic acquire; ABA bug on reclaim | Dir fd silently local; `nolock`/`local_lock` (v2/v3) and NLM orphan hazards; v4 `EBADF` on `O_RDONLY` file | Independent of FS |
| **Object-store FUSE (`gcsfuse`)** | Single-writer ok; cross-mount flush gets `ESTALE` | Unsafe (rename and `rmdir` non-atomic, caches on) | Unsafe (`rmdir` non-atomic, caches on, no dir `mtime`, flat dir rename off) | Unsafe (`rmdir` non-atomic, caches on) | Unsafe | Silently host-local (`no_flock=1`, `no_lock=1`) | Native (`ifGenerationMatch` / `If-None-Match`) |
| **Multi-thread (same process)** | Safe (distinct keys/writers) | Safe (`rename` excludes threads; per-path release serialization) | Safe (`mkdir` excludes threads; in-process lock optional) | Safe (`mkdir` excludes threads) | Safe acquire; reclaim race still fires across threads | `flock`: separate `open()` per contender; `fcntl`/`lockf`: broken | Safe |
| **Sleep / `SIGSTOP` safety** | N/A | Never evicts live holder while machine IDs are unique and instance IDs keep their contract (scoped dead-only reclaim) | Fail-closed PID check (same PID ns; `tbd-s20n` extends identity) | Never evicts live holder | Evicts live holder on age; displaced release deletes successor | Kernel-held (local only) | Lease timeout needs fencing |
| **Dead holder on another host or in another PID namespace** | N/A | Held until operator releases by token, as is a container’s holder that died before a reboot, unless the next run under the same instance ID reclaims it | Held until operator clears | Held until operator clears | Evicted by age | Released by the kernel; NFSv4 on lease expiry; NFSv3 client crash orphans | Lease expiry; needs fencing |
| **ABA stale-reclaim safety** | N/A | Deterministic `stale-<token>` tombstone behind hazard guards | Deterministic token quarantine (time-bounded once `tbd-7gvg` age-bounds pruning) | No automatic reclaim (operator clears) | Vulnerable (reproduced two-holder race) | Kernel-managed (released on any holder death) | Generation / version CAS |
| **Several users sharing one lock** | Per-writer files avoid the question | Same user, or shared group with umask `002` on a setgid, non-sticky directory | Not examined | Not examined | Not examined | `flock` needs only read access | Database or bucket permissions |
| **Same-key read-modify-write** | Create-only generation files (retry on collision) | Full mutual exclusion | Full mutual exclusion | Full mutual exclusion | Broken under stale reclaim | Reliable when every contender is on this host and opens one lock file the tool controls | Full ACID / CAS |

## Recommendations

1. **Bundle `packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md`**
   under `Cross-cutting engineering topics` in `doc-cache.ts`, structured as concise,
   language-neutral guidelines backed by this brief, deduplicated against
   `filesystem-rules` and `error-handling-rules`, and deferring protocol detail to the
   `mkdir_lock/v1.0` specification.
2. **Cite strif 4.0.0 or later (`strif.mkdir_lock`) as the Python reference
   implementation once 4.0.0 final is on PyPI,** and port its specification with its
   race tests, not prose, to other languages.
3. **Track runtime lock fixes independently of documentation:**
   - `tbd-s20n` (blocking `tbd-iiys`): add boot ID, process start time, and (on Linux)
     PID-namespace identity to `LockOwnerRecord` before moving `ownerIsDefinitelyDead`
     ahead of `staleMs`.
   - `tbd-7gvg`: age-bound `.stale-*` tombstone pruning in `doctor.ts`
     `clearableLockSidecars`.
   - `tbd-7253`: refuse symlinks with `lstat`, enumerate `.released-*` sidecars, and
     report holder metadata in `LockAcquisitionError`.
   - `tbd-msof` (extends `tbd-7253`): the unguarded `.released-<token>` release target,
     unguarded tombstone pruning, and missing FIFO and reparse-point refusal.
   - [jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136): fix
     `mkdir_lock.py` and `orchestrator_lease.py` (in review as metaproc #137 and #138)
     before citing either as a verified reference implementation.

## Methodology

- **Source inspection:** Cloned `jlevy/metaproc`, `jlevy/strif`,
  `fabiospampinato/atomically`, `GoogleCloudPlatform/gcsfuse`, and `Stebalien/tempfile`
  locally into `attic/` and inspected `torvalds/linux` at `v7.3` (`fs/locks.c`,
  `fs/nfs/dir.c`, `fs/nfs/file.c`, `fs/nfs/fs_context.c`, `fs/nfs/nfs3proc.c`,
  `fs/nfs/nfs4proc.c`, `fs/nfs/nfs4state.c`, `fs/lockd/clntproc.c`,
  `fs/lockd/svclock.c`, `fs/lockd/svcsubs.c`, `fs/nfsd/lockd.c`, `fs/fuse/file.c`,
  `fs/fuse/inode.c`, `fs/proc/base.c`, `fs/smb/client/inode.c`), `git/git` at `v2.56.0`
  (`lockfile.c`, `tempfile.c`), the `fcntl.h` headers of XNU, illumos, NetBSD, FreeBSD,
  OpenBSD, and DragonFly BSD, systemd `tmpfiles.d(5)`, `python/cpython`
  (`Modules/posixmodule.c`, `Doc/library/os.rst`), `libuv/libuv` (`src/win/process.c`),
  and `jacobsa/fuse` (`connection.go`, `mount_config.go`, `fuseutil/file_system.go`,
  `fuseutil/not_implemented_file_system.go`).
- **Local experiments:** Executed `vitest` lockfile suites and Python `fcntl`/`mkdir`/
  `metaproc` reproductions on macOS APFS; reconciled with the prior reviewer’s Linux
  6.18 ext4 reproductions (`unshare --pid` against `withLockfile`, `mkdir_lock.py`, and
  `lockf`/`flock`) and with review B’s Linux 6.18 ext4 runs (directory `rename`
  semantics, `flock` unlink during a hold, PID namespace and bind mount, strif lock
  cost, fork, and two users) and review C’s (per-namespace `/run`, earlier-boot and
  time-namespace records, mixed lock calls, fork, a lock without reclaim, and a shared
  group), several of which were run again while addressing it (the strif runs at
  `45d9e49`), the instance-ID, boot-ID-form, `(none)` host, and `holder_state` runs at
  `987fb7c`, and review D’s runs (pod containers, a dated pipeline ID, `dead` with
  reclaim switched on, a nested acquire, unreadable machine IDs, and generic host
  names), run again at `5cf6ea9`, and an inherited instance ID in a sandboxed child at
  `9ba82a6`.
- **Remaining gap:** Live NFSv3/NFSv4 (e.g., loopback `nfsd`), SMB, Windows NTFS kernel
  locks, VM-backed file sharing, and live `gcsfuse` mounts were not executed; all claims
  for those targets are derived from primary source code and official documentation and
  marked accordingly.

## References

- **Linux kernel and protocol specifications:**
  - [`torvalds/linux` `v7.3`](https://github.com/torvalds/linux/tree/v7.3):
    `fs/locks.c`, `fs/nfs/dir.c`, `fs/nfs/file.c`, `fs/nfs/fs_context.c`,
    `fs/nfs/nfs3proc.c`, `fs/nfs/nfs4proc.c` (commit
    [`55725513`](https://github.com/torvalds/linux/commit/55725513b5ef9d462aa3e18527658a0362aaae83)),
    `fs/nfs/nfs4state.c`, `fs/lockd/clntproc.c`, `fs/lockd/svclock.c`,
    `fs/lockd/svcsubs.c`, `fs/nfsd/lockd.c`, `fs/fuse/file.c`, `fs/fuse/inode.c`,
    `fs/proc/base.c`, `fs/smb/client/inode.c`
  - [RFC 1813: NFS Version 3 Protocol Specification (§3.3.14 `RENAME`, §4.5 Duplicate request cache)](https://www.rfc-editor.org/rfc/rfc1813)
  - [RFC 7530: NFS Version 4 Protocol (§16.27 `RENAME`)](https://www.rfc-editor.org/rfc/rfc7530)
  - [`flock(2)`](https://man7.org/linux/man-pages/man2/flock.2.html),
    [`nfs(5)`](https://man7.org/linux/man-pages/man5/nfs.5.html), and
    [`tmpfiles.d(5)`](https://www.freedesktop.org/software/systemd/man/latest/tmpfiles.d.html)
- **Git lockfiles:** [`git/git` `v2.56.0`](https://github.com/git/git/tree/v2.56.0):
  `lockfile.c` (`unable_to_lock_message`), `tempfile.c` (`repo_create_tempfile_mode`,
  `remove_tempfiles`)
- **Runtime and storage upstream sources:**
  - [`python/cpython`](https://github.com/python/cpython): `Modules/posixmodule.c`
    (`os_kill_impl`) and `Doc/library/os.rst`
  - [`libuv/libuv`](https://github.com/libuv/libuv): `src/win/process.c` (`uv_kill`,
    `uv__kill`)
  - [`GoogleCloudPlatform/gcsfuse`](https://github.com/GoogleCloudPlatform/gcsfuse):
    `docs/semantics.md`, `cmd/mount.go`, `internal/fs/fs.go`
  - [`jacobsa/fuse`](https://github.com/jacobsa/fuse): `connection.go`,
    `fuseutil/not_implemented_file_system.go`
  - [SQLite Uniform Resource Identifiers (`immutable=1`)](https://www.sqlite.org/uri.html)
- **`jlevy/tbd` (verified reference implementations):**
  - [`packages/tbd/src/utils/lockfile.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/utils/lockfile.ts)
    and tests (`lockfile.test.ts`, `lockfile-acquisition-race.test.ts`,
    `lockfile-win32-eperm.test.ts`, `lockfile-sidecars.test.ts`)
  - [`packages/tbd/src/file/data-sync-epoch.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/data-sync-epoch.ts)
    and
    [`packages/tbd/src/cli/web/snapshot-consistency.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/cli/web/snapshot-consistency.ts)
  - [`packages/tbd/src/file/bounded-file.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/file/bounded-file.ts)
  - [`packages/tbd/src/cli/commands/doctor.ts`](https://github.com/jlevy/tbd/blob/main/packages/tbd/src/cli/commands/doctor.ts)
  - [`packages/tbd/docs/tbd-design.md`](https://github.com/jlevy/tbd/blob/main/packages/tbd/docs/tbd-design.md)
    (§4.15 “Local Web View” → “Concurrency and Snapshot Safety”)
  - [Issue #386 and its reviews](https://github.com/jlevy/tbd/issues/386)
- **`jlevy/metaproc` (case studies; defects tracked in `#136`):**
  - [`src/metaproc/io/mkdir_lock.py`](https://github.com/jlevy/metaproc/blob/main/src/metaproc/io/mkdir_lock.py),
    [`src/metaproc/io/orchestrator_lease.py`](https://github.com/jlevy/metaproc/blob/main/src/metaproc/io/orchestrator_lease.py),
    [`src/metaproc/runpool/host_admission.py`](https://github.com/jlevy/metaproc/blob/main/src/metaproc/runpool/host_admission.py)
  - [jlevy/metaproc#136](https://github.com/jlevy/metaproc/issues/136),
    [#137](https://github.com/jlevy/metaproc/pull/137), and
    [#138](https://github.com/jlevy/metaproc/pull/138)
- **`jlevy/strif`:**
  - [`mkdir_lock/v1.0` reference and specification](https://github.com/jlevy/strif/blob/master/docs/mkdir-lock-reference.md)
    and [PR #17](https://github.com/jlevy/strif/pull/17) (`src/strif/mkdir_locking.py`
    at `1e8555e`)
  - [`src/strif/strif.py` at `v3.2.0`](https://github.com/jlevy/strif/blob/v3.2.0/src/strif/strif.py)
    (atomic writes)
- **Other atomic-write libraries:**
  [`fabiospampinato/atomically`](https://github.com/fabiospampinato/atomically),
  [`Stebalien/tempfile`](https://github.com/Stebalien/tempfile)

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
