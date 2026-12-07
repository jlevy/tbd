/**
 * Git common-dir layout metadata for shared issue sync machinery.
 */

import { access, constants, readFile, mkdir } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { writeFile } from 'atomically';
import { parse as parseYaml } from 'yaml';

import { antigravityConversationId, isTruthyEnvFlag } from '../lib/agent-identity.js';
import type { CommonDirLayout, Config } from '../lib/types.js';
import { CommonDirLayoutSchema, COMMON_DIR_LAYOUT_FIELD_ORDER } from '../lib/schemas.js';
import {
  isCommonDirOutsideProject,
  resolveSharedTbdPaths,
  type SharedTbdPaths,
} from '../lib/paths.js';
import {
  READABLE_FORMAT,
  formatUpgradeMessage,
  isCompatibleFormat,
  isFormatCompatibleWithSupported,
  FORMAT_HISTORY,
  type FormatVersion,
} from '../lib/tbd-format.js';
import { sortKeys, stringifyYaml } from '../utils/yaml-utils.js';
import { now } from '../utils/time-utils.js';
import { DATA_SYNC_LOCK_OPTIONS, withLockfile } from '../utils/lockfile.js';
import { beginDataSyncWrite, finishDataSyncWrite } from './data-sync-epoch.js';

/**
 * Error thrown when common-dir layout metadata cannot be used safely.
 */
export class CommonDirLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommonDirLayoutError';
  }
}

/**
 * Read $GIT_COMMON_DIR/tbd/layout.yml, returning null when it has not been created yet.
 */
export async function readCommonDirLayout(layoutPath: string): Promise<CommonDirLayout | null> {
  try {
    const content = await readFile(layoutPath, 'utf-8');
    return CommonDirLayoutSchema.parse(parseYaml(content));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw new CommonDirLayoutError(
      `Invalid tbd common-dir layout metadata at ${layoutPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

/**
 * Recover only the format fence from a layout whose other fields need repair.
 * An unreadable or unknown marker cannot establish a safe floor for regeneration.
 */
export function recoverCommonDirLayoutFormat(content: string): FormatVersion {
  let data: unknown;
  try {
    data = parseYaml(content);
  } catch {
    throw new CommonDirLayoutError(
      'Cannot safely repair the common-dir layout: its format marker is unreadable. ' +
        'Layout left unchanged. Restore a known-good layout.yml backup, or repair its YAML ' +
        'and tbd_format using the highest format activated in this clone; do not delete the fence.',
    );
  }
  const format =
    data && typeof data === 'object' && !Array.isArray(data) && Object.hasOwn(data, 'tbd_format')
      ? (data as Record<string, unknown>).tbd_format
      : undefined;
  if (typeof format !== 'string') {
    throw new CommonDirLayoutError(
      'Cannot safely repair the common-dir layout: no unambiguous tbd_format marker. ' +
        'Layout left unchanged. Restore a known-good layout.yml backup, or restore the ' +
        'highest format activated in this clone before running tbd doctor --fix.',
    );
  }
  if (!isCompatibleFormat(format)) {
    throw new CommonDirLayoutError(
      formatUpgradeMessage('Common-dir layout', format, READABLE_FORMAT) +
        '\nLayout left unchanged; this tbd cannot repair an unknown or future format.',
    );
  }
  return format as FormatVersion;
}

/**
 * Whether an existing layout is simply from an older format than the checkout
 * config and can be re-stamped in place. This is the normal mid-migration state
 * (e.g. an f04 layout next to a config that just migrated to f05): the format
 * bump's only effect on the layout is the stamp, so rewriting it from the config
 * IS the layout migration. Anything else (future formats, storage mismatches)
 * stays a hard validation error.
 */
export function isLayoutUpgradeable(layout: CommonDirLayout, config: Config): boolean {
  return (
    layout.tbd_format !== config.tbd_format &&
    layout.tbd_format in FORMAT_HISTORY &&
    config.tbd_format in FORMAT_HISTORY &&
    isFormatCompatibleWithSupported(layout.tbd_format, config.tbd_format as FormatVersion) &&
    layout.sync_storage === config.sync.storage
  );
}

/**
 * Whether the clone's layout is stamped with a newer format than this checkout's config,
 * both readable here. The layout is per clone and the config per branch, so a branch
 * that predates a format stamp keeps the older config while the clone's shared data has
 * moved on. That is a consistent state to run in, and the layout must not be lowered:
 * it is what fences older clients out of this clone.
 */
export function isLayoutAheadOfConfig(layout: CommonDirLayout, config: Config): boolean {
  return (
    layout.tbd_format !== config.tbd_format &&
    isCompatibleFormat(layout.tbd_format) &&
    config.tbd_format in FORMAT_HISTORY &&
    isFormatCompatibleWithSupported(config.tbd_format, layout.tbd_format as FormatVersion) &&
    layout.sync_storage === config.sync.storage
  );
}

/** The format a launcher needs to read both this checkout and its shared data. */
export async function readEffectiveFormat(layoutPath: string, config: Config): Promise<string> {
  const layout = await readCommonDirLayout(layoutPath);
  if (!layout || isLayoutUpgradeable(layout, config)) {
    return config.tbd_format;
  }
  validateCommonDirLayout(layout, config);
  return layout.tbd_format;
}

/**
 * Validate that common-dir layout metadata matches the checkout config.
 */
export function validateCommonDirLayout(layout: CommonDirLayout, config: Config): void {
  if (!isCompatibleFormat(layout.tbd_format)) {
    throw new CommonDirLayoutError(
      formatUpgradeMessage(
        'Common-dir layout',
        layout.tbd_format,
        READABLE_FORMAT,
        config.tbd_fallback_version,
      ),
    );
  }

  if (layout.tbd_format !== config.tbd_format && !isLayoutAheadOfConfig(layout, config)) {
    throw new CommonDirLayoutError(
      `Common-dir layout format '${layout.tbd_format}' does not match config format ` +
        `'${config.tbd_format}'. This indicates a partial migration or manual edit. ` +
        `Run 'tbd doctor --fix' to repair supported metadata without lowering the shared format fence.`,
    );
  }

  const layoutStorage: string = layout.sync_storage;
  const configStorage: string = config.sync.storage;
  if (layoutStorage !== configStorage) {
    throw new CommonDirLayoutError(
      `Common-dir sync storage '${layoutStorage}' does not match config storage ` +
        `'${configStorage}'. This indicates a partial migration or manual edit. ` +
        `Run 'tbd doctor --fix' to repair supported metadata without lowering the shared format fence.`,
    );
  }
}

/**
 * Write common-dir layout metadata using the synchronized tbd_format ID.
 */
export async function writeCommonDirLayout(
  paths: SharedTbdPaths,
  config: Config,
  existing?: CommonDirLayout | null,
): Promise<CommonDirLayout> {
  await mkdir(dirname(paths.sharedLayoutPath), { recursive: true });

  const timestamp = now();
  const layout = CommonDirLayoutSchema.parse({
    tbd_format: config.tbd_format,
    sync_storage: config.sync.storage,
    data_sync_worktree: 'data-sync-worktree',
    lock_profile: 'data-sync-v1',
    created_at: existing?.created_at ?? timestamp,
    updated_at: timestamp,
  });

  const sorted = sortKeys(
    layout as unknown as Record<string, unknown>,
    COMMON_DIR_LAYOUT_FIELD_ORDER,
  );
  const yaml = stringifyYaml(sorted, { lineWidth: 0, sortMapEntries: false });
  await writeFile(paths.sharedLayoutPath, yaml);
  return layout;
}

/**
 * Ensure layout metadata exists and matches the checkout config.
 */
export async function ensureCommonDirLayout(
  paths: SharedTbdPaths,
  config: Config,
): Promise<CommonDirLayout> {
  const existing = await readCommonDirLayout(paths.sharedLayoutPath);
  if (existing) {
    // An older-format layout next to a newer-format config is the normal
    // mid-migration state: re-stamp it from the config (preserving created_at)
    // instead of failing validation. See isLayoutUpgradeable.
    if (isLayoutUpgradeable(existing, config)) {
      return writeCommonDirLayout(paths, config, existing);
    }
    validateCommonDirLayout(existing, config);
    return existing;
  }

  return writeCommonDirLayout(paths, config);
}

/**
 * Error thrown when the shared data-sync lock cannot be created because the lock
 * path is not writable by this process (EPERM/EACCES).
 *
 * The common trigger is an agent sandbox (e.g. Codex) where the *checkout* is
 * writable but `$GIT_COMMON_DIR/tbd`, which holds the shared sync worktree and
 * the lock, lives in the user's original repo directory, outside the sandbox's
 * writable boundary. Read-only commands work, but any write needs the lock and
 * fails here. This is fatal for the command: without the lock we cannot safely
 * mutate shared state. See issue #164.
 */
export interface SharedLockErrorContext {
  /** Whether the workspace root itself appears writable despite `.git/tbd` failing with EPERM. */
  workspaceWritable?: boolean;
  /** Process environment used to check for sandboxed agent harness markers. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Whether an EPERM failure inside the checkout's `.git/` directory looks like an
 * agent sandbox protecting `.git/` (such as Antigravity's macOS Seatbelt sandbox).
 */
export function isLikelyInCheckoutGitSandbox(
  code: string,
  outsideProject: boolean,
  context?: SharedLockErrorContext,
): boolean {
  if (code !== 'EPERM' || outsideProject) {
    return false;
  }
  const env = context?.env;
  return (
    Boolean(context?.workspaceWritable) ||
    isTruthyEnvFlag(env?.ANTIGRAVITY_AGENT) ||
    Boolean(antigravityConversationId(env))
  );
}

/** Best-effort writability check on the workspace root for EPERM diagnostics. */
async function isWorkspaceRootWritable(projectRoot: string): Promise<boolean> {
  try {
    await access(projectRoot, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export class SharedLockUnwritableError extends Error {
  constructor(
    public readonly code: string,
    paths: SharedTbdPaths,
    projectRoot: string,
    context?: SharedLockErrorContext,
  ) {
    // Mirror the doctor finding's inside/outside classification so the wording is
    // accurate across worktree sandboxes (common dir outside the checkout),
    // in-checkout `.git/` sandboxes (e.g. Antigravity Seatbelt), and plain OS permissions.
    const outside = isCommonDirOutsideProject(paths.gitCommonDir, projectRoot);
    const inCheckoutSandbox = isLikelyInCheckoutGitSandbox(code, outside, context);
    const cause = outside
      ? `The checkout is writable, but the shared tbd state under ${paths.sharedTbdDir} ` +
        `is outside this process's writable area (a common agent-sandbox shape, e.g. Codex ` +
        `worktrees), so write commands cannot proceed.`
      : inCheckoutSandbox
        ? `The shared tbd state under ${paths.sharedTbdDir} is not writable by this process ` +
          `(${code}), even though the workspace is writable or an agent harness is active — ` +
          `one likely cause is an agent sandbox protecting .git/ (alongside filesystem permissions/ACLs). ` +
          `Steady-state read-only commands still work, while bead writes and syncs cannot proceed.`
        : `The shared tbd state under ${paths.sharedTbdDir} is not writable by this process, ` +
          `so write commands cannot proceed.`;
    const fix = outside
      ? `Fix: grant write access to ${paths.sharedTbdDir}; in an agent sandbox such as Codex ` +
        `add it to the writable roots, or re-run with sandbox escalation.`
      : inCheckoutSandbox
        ? `Fix: re-run bead write or sync commands with elevated/unsandboxed execution, allowlist ` +
          `${paths.sharedTbdDir}, or check filesystem permissions/ACLs.`
        : `Fix: ensure ${paths.sharedTbdDir} is writable by this user (check filesystem permissions).`;
    super(
      `Cannot acquire the shared tbd data-sync lock (${code}): ${paths.sharedLockPath}\n` +
        `${cause}\n${fix} Run \`tbd doctor\` to confirm the diagnosis.`,
    );
    this.name = 'SharedLockUnwritableError';
  }
}

/**
 * Return the EPERM/EACCES code if `error` is a filesystem permission error,
 * otherwise undefined. Used to translate raw lock-creation failures into a
 * clear, actionable error.
 */
function lockPermissionCode(error: unknown): string | undefined {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'EPERM' || code === 'EACCES' ? code : undefined;
}

/**
 * Whether a filesystem error came from the lock protocol rather than the caller's
 * critical section. Acquisition prepares a token-private owner generation beside the
 * canonical lock and installs it beneath `lockPath`; Node rename errors may identify
 * either the source (`path`) or destination (`dest`).
 */
function isLockProtocolPath(error: unknown, lockPath: string): boolean {
  const errno = error as (NodeJS.ErrnoException & { dest?: unknown }) | undefined;
  const ownerPath = join(lockPath, 'owner');
  const preparedOwnerPrefix = `${lockPath}.owner-`;
  const paths = [errno?.path, errno?.dest];

  return paths.some(
    (path) =>
      typeof path === 'string' &&
      (path === lockPath ||
        path === ownerPath ||
        path.startsWith(`${ownerPath}${sep}`) ||
        path.startsWith(preparedOwnerPrefix)),
  );
}

/**
 * Raise the `SharedLockUnwritableError` that `withSharedDataSyncLock` raises for an
 * unwritable lock path, without creating or taking the lock. For dry runs, which must
 * report the failure a real run would hit and stay lock-free.
 *
 * The real run creates the locks directory, recursively, and then the lock inside it,
 * so the directory that must be writable is the locks directory or, when it does not
 * exist yet, its nearest existing ancestor. Only the permission errors that
 * `withSharedDataSyncLock` translates are reported here; anything else is left for the
 * real run to report.
 *
 * `access` answers from permission bits and inode flags, so this sees a write that
 * file permissions deny. It does not see a sandbox that denies the write by policy
 * (Landlock, for one, still answers writable) or a read-only mount (`EROFS`, which the
 * lock does not translate either); only the real run reports those.
 */
export async function assertSharedDataSyncLockWritable(tbdRoot: string): Promise<void> {
  const paths = await resolveSharedTbdPaths(tbdRoot);
  let dir = paths.sharedLocksDir;
  for (;;) {
    try {
      await access(dir, constants.W_OK);
      return;
    } catch (error) {
      const code = lockPermissionCode(error);
      if (code) {
        const workspaceWritable =
          code === 'EPERM' ? await isWorkspaceRootWritable(tbdRoot) : undefined;
        throw new SharedLockUnwritableError(code, paths, tbdRoot, {
          workspaceWritable,
          env: process.env,
        });
      }
      const parent = dirname(dir);
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || parent === dir) {
        return;
      }
      dir = parent;
    }
  }
}

/**
 * Run a critical section while holding the repo-scoped data-sync lock.
 *
 * A permission failure creating the locks directory or running the lock protocol
 * is rethrown as a `SharedLockUnwritableError` with remediation. Protocol-path
 * matching keeps an unrelated EPERM thrown by `fn` (e.g. writing issue data) from
 * being misreported as a lock-writability problem.
 */
export async function withSharedDataSyncLock<T>(tbdRoot: string, fn: () => Promise<T>): Promise<T> {
  const paths = await resolveSharedTbdPaths(tbdRoot);

  try {
    // `mkdir(..., { recursive: true })` resolves silently when the directory
    // already exists, so an EPERM here means the locks tree itself is unwritable.
    await mkdir(paths.sharedLocksDir, { recursive: true });
  } catch (error) {
    const code = lockPermissionCode(error);
    if (code) {
      const workspaceWritable =
        code === 'EPERM' ? await isWorkspaceRootWritable(tbdRoot) : undefined;
      throw new SharedLockUnwritableError(code, paths, tbdRoot, {
        workspaceWritable,
        env: process.env,
      });
    }
    throw error;
  }

  try {
    return await withLockfile(
      paths.sharedLockPath,
      async (lease) => {
        const epoch = await beginDataSyncWrite(paths.sharedDataSyncEpochPath);
        try {
          return await fn();
        } finally {
          // Keep this inside the mutex. If the atomic write fails, the previous active
          // epoch remains and optimistic readers safely retain their last snapshot.
          await lease.assertOwned();
          await finishDataSyncWrite(paths.sharedDataSyncEpochPath, epoch);
        }
      },
      DATA_SYNC_LOCK_OPTIONS,
    );
  } catch (error) {
    // Translate only permission failures from the lock protocol. `fn` writes issue
    // data elsewhere (the worktree), so its errors pass through unchanged.
    const code = lockPermissionCode(error);
    if (code && isLockProtocolPath(error, paths.sharedLockPath)) {
      const workspaceWritable =
        code === 'EPERM' ? await isWorkspaceRootWritable(tbdRoot) : undefined;
      throw new SharedLockUnwritableError(code, paths, tbdRoot, {
        workspaceWritable,
        env: process.env,
      });
    }
    throw error;
  }
}
