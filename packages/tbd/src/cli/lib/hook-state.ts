/**
 * Machine-local per-conversation hook state for Antigravity PostToolUse -> Stop
 * closing-protocol reminders.
 *
 * State is stored under `$GIT_COMMON_DIR/tbd/hook-state/` when writable, with an
 * automatic fallback to `<tmpdir>/tbd-hook-state/<repo-hash>/` if `.git/tbd/` is
 * read-only (e.g. under a sandbox). Both locations are checked on read and cleared
 * on consume/sync so sandboxed and unsandboxed hook invocations stay consistent.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFile } from 'atomically';

import { resolveSharedTbdPaths } from '../../lib/paths.js';
import { now } from '../../utils/time-utils.js';

export interface PendingPushRecord {
  pushedAt: string;
  command: string;
}

function hashKey(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase(), 'utf8').digest('hex').slice(0, 16);
}

function stateFileName(conversationId: string | undefined): string {
  const id = conversationId?.trim();
  const suffix = id && id.length > 0 ? hashKey(id) : 'default';
  return `pending-push-${suffix}.json`;
}

async function resolveStatePaths(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<{ primary: string | null; fallback: string }> {
  const file = stateFileName(conversationId);
  const fallback = join(tmpdir(), 'tbd-hook-state', hashKey(projectRoot), file);
  try {
    const shared = await resolveSharedTbdPaths(projectRoot);
    return {
      primary: join(shared.sharedTbdDir, 'hook-state', file),
      fallback,
    };
  } catch {
    return { primary: null, fallback };
  }
}

async function tryWriteState(filePath: string, payload: string): Promise<boolean> {
  try {
    await mkdir(join(filePath, '..'), { recursive: true });
    await writeFile(filePath, payload, 'utf-8');
    return true;
  } catch {
    return false;
  }
}

async function tryReadState(filePath: string): Promise<PendingPushRecord | null> {
  try {
    const raw = await readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PendingPushRecord>;
    if (typeof parsed.pushedAt === 'string') {
      return {
        pushedAt: parsed.pushedAt,
        command: typeof parsed.command === 'string' ? parsed.command : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function tryRemoveState(filePath: string): Promise<void> {
  try {
    await rm(filePath, { force: true });
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Record a pending `git push` reminder for the given repository and conversation.
 */
export async function recordPendingPush(
  projectRoot: string,
  conversationId: string | undefined,
  command: string,
): Promise<void> {
  const { primary, fallback } = await resolveStatePaths(projectRoot, conversationId);
  const payload = JSON.stringify({
    pushedAt: now(),
    command: command.slice(0, 200),
  });
  if (primary && (await tryWriteState(primary, payload))) {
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
  const { primary, fallback } = await resolveStatePaths(projectRoot, conversationId);
  if (primary) {
    await tryRemoveState(primary);
  }
  await tryRemoveState(fallback);
}

/**
 * Atomically read and clear any pending `git push` reminder for the given repository
 * and conversation. Returns the record if one was pending, or `null` otherwise.
 */
export async function consumePendingPush(
  projectRoot: string,
  conversationId: string | undefined,
): Promise<PendingPushRecord | null> {
  const { primary, fallback } = await resolveStatePaths(projectRoot, conversationId);
  const record = (primary ? await tryReadState(primary) : null) ?? (await tryReadState(fallback));
  if (record) {
    if (primary) {
      await tryRemoveState(primary);
    }
    await tryRemoveState(fallback);
  }
  return record;
}
