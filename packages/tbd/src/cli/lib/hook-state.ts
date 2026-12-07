/**
 * Machine-local per-conversation hook state for Antigravity PostToolUse -> Stop
 * closing-protocol reminders.
 *
 * State is stored primarily under workspace-local `.tbd/hook-state/` (gitignored
 * and writable under Seatbelt sandboxes that restrict `.git/`), with a UID-scoped
 * `0o700` fallback under `<tmpdir>/tbd-hook-state-<uid>/<canonical-repo-hash>/`.
 * Only `{ pushedAt }` is persisted (never raw shell commands or credentials),
 * files are written with `0o600`, stale records expire after 24 hours, and
 * reads/removals verify non-symlink parents, regular files, UID ownership, and
 * bounded file size.
 */

import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import { lstat, mkdir, readFile, realpath, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { writeFile } from 'atomically';

import { TBD_DIR } from '../../lib/paths.js';
import { now } from '../../utils/time-utils.js';

export interface PendingPushRecord {
  pushedAt: string;
}

/** Maximum acceptable state file size in bytes (guards against FIFO/oversized reads). */
const MAX_STATE_FILE_BYTES = 4096;

/** Pending-push records older than 24 hours are treated as stale and discarded. */
const PENDING_PUSH_TTL_MS = 24 * 60 * 60 * 1000;

function hashKey(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase(), 'utf8').digest('hex').slice(0, 16);
}

function stateFileName(conversationId: string | undefined): string {
  const id = conversationId?.trim();
  const suffix = id && id.length > 0 ? hashKey(id) : 'default';
  return `pending-push-${suffix}.json`;
}

function currentUidSuffix(): string {
  if (typeof process.getuid === 'function') {
    return String(process.getuid());
  }
  return 'user';
}

async function canonicalRoot(projectRoot: string): Promise<string> {
  try {
    return await realpath(projectRoot);
  } catch {
    return resolve(projectRoot);
  }
}

interface StateLocation {
  baseDir: string;
  filePath: string;
}

async function resolveStateLocations(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<{ primary: StateLocation; fallback: StateLocation }> {
  const file = stateFileName(conversationId);
  const canonRoot = await canonicalRoot(projectRoot);
  const primaryDir = join(canonRoot, TBD_DIR, 'hook-state');
  const fallbackBase = await canonicalRoot(tmpdir());
  const fallbackDir = join(
    fallbackBase,
    `tbd-hook-state-${currentUidSuffix()}`,
    hashKey(canonRoot),
  );
  return {
    primary: { baseDir: canonRoot, filePath: join(primaryDir, file) },
    fallback: { baseDir: fallbackBase, filePath: join(fallbackDir, file) },
  };
}

function isOwnedByCurrentUser(stats: Stats): boolean {
  if (typeof process.getuid !== 'function') {
    return true;
  }
  return stats.uid === process.getuid();
}

/**
 * Verify every existing directory component from `baseDir` down to `dirname(filePath)`
 * is a real, non-symlink directory owned by the current user (on POSIX).
 */
async function verifySafeParents(baseDir: string, filePath: string): Promise<boolean> {
  const root = resolve(baseDir);
  const rel = relative(root, dirname(resolve(filePath)));
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    return false;
  }
  let cur = root;
  for (const part of rel.split(sep).filter(Boolean)) {
    cur = join(cur, part);
    try {
      const stats = await lstat(cur);
      if (stats.isSymbolicLink() || !stats.isDirectory() || !isOwnedByCurrentUser(stats)) {
        return false;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return true;
      }
      return false;
    }
  }
  return true;
}

async function verifySafeStateFile(baseDir: string, filePath: string): Promise<boolean> {
  if (!(await verifySafeParents(baseDir, filePath))) {
    return false;
  }
  try {
    const stats = await lstat(filePath);
    if (
      stats.isSymbolicLink() ||
      !stats.isFile() ||
      !isOwnedByCurrentUser(stats) ||
      stats.size > MAX_STATE_FILE_BYTES
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parsePendingPushRecord(raw: string): PendingPushRecord | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PendingPushRecord>;
    if (typeof parsed.pushedAt !== 'string') {
      return null;
    }
    const ts = Date.parse(parsed.pushedAt);
    if (!Number.isFinite(ts) || Date.now() - ts > PENDING_PUSH_TTL_MS) {
      return null;
    }
    return { pushedAt: parsed.pushedAt };
  } catch {
    return null;
  }
}

async function tryWriteState(loc: StateLocation, payload: string): Promise<boolean> {
  try {
    if (!(await verifySafeParents(loc.baseDir, loc.filePath))) {
      return false;
    }
    const dir = dirname(loc.filePath);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await verifySafeParents(loc.baseDir, loc.filePath))) {
      return false;
    }
    try {
      const existing = await lstat(loc.filePath);
      if (existing.isSymbolicLink() || !existing.isFile() || !isOwnedByCurrentUser(existing)) {
        return false;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        return false;
      }
    }
    await writeFile(loc.filePath, payload, { encoding: 'utf-8', mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

async function tryRemoveState(loc: StateLocation): Promise<void> {
  try {
    if (!(await verifySafeStateFile(loc.baseDir, loc.filePath))) {
      return;
    }
    await rm(loc.filePath, { force: true });
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Atomically claim a state file by renaming it to a unique sibling before reading
 * and removing it. If the file cannot be renamed (e.g. ENOENT or read-only EPERM),
 * returns null so a read-only file never causes an infinite reminder loop.
 */
async function tryConsumeState(loc: StateLocation): Promise<PendingPushRecord | null> {
  if (!(await verifySafeStateFile(loc.baseDir, loc.filePath))) {
    return null;
  }
  const claimedPath = `${loc.filePath}.claim-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  try {
    await rename(loc.filePath, claimedPath);
  } catch {
    return null;
  }
  try {
    const raw = await readFile(claimedPath, 'utf-8');
    return parsePendingPushRecord(raw);
  } catch {
    return null;
  } finally {
    try {
      await rm(claimedPath, { force: true });
    } catch {
      // Best-effort cleanup of claimed sibling
    }
  }
}

/**
 * Record a pending `git push` reminder for the given repository and conversation.
 */
export async function recordPendingPush(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<void> {
  const { primary, fallback } = await resolveStateLocations(projectRoot, conversationId);
  const payload = JSON.stringify({ pushedAt: now() });
  if (await tryWriteState(primary, payload)) {
    return;
  }
  await tryWriteState(fallback, payload);
}

/**
 * Clear any pending `git push` reminder for the given repository and conversation.
 */
export async function clearPendingPush(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<void> {
  const { primary, fallback } = await resolveStateLocations(projectRoot, conversationId);
  await tryRemoveState(primary);
  await tryRemoveState(fallback);
}

/**
 * Atomically read and clear any pending `git push` reminder for the given repository
 * and conversation. Returns the record if a fresh one was pending, or `null` otherwise.
 */
export async function consumePendingPush(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<PendingPushRecord | null> {
  const { primary, fallback } = await resolveStateLocations(projectRoot, conversationId);
  const primaryRecord = await tryConsumeState(primary);
  const fallbackRecord = await tryConsumeState(fallback);
  return primaryRecord ?? fallbackRecord;
}
