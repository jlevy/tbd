/**
 * Storage layer for issue files.
 *
 * Provides atomic file operations and issue CRUD operations.
 * All operations work on the data-sync directory selected by the caller. In production
 * that is the shared hidden worktree under $GIT_COMMON_DIR/tbd/data-sync-worktree/.
 *
 * See: tbd-design.md §3.2 Storage Layer
 */

import { constants } from 'node:fs';
import { lstat, open, unlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFile } from 'atomically';

import type { Issue } from '../lib/types.js';
import { IssueSchema } from '../lib/schemas.js';
import { MAX_ISSUE_FILE_BYTES } from '../lib/settings.js';
import { ZodError } from 'zod';

import { formatUnknownError, formatZodError } from '../utils/zod-error-utils.js';
import { parseIssue, serializeIssue } from './parser.js';
import {
  BoundedFileError,
  assertRealDirectories,
  decodeUtf8Fatal,
  readBoundedRegularFileSnapshot,
  replaceRegularFileBytes,
  type RegularFileSnapshot,
} from './bounded-file.js';

/**
 * Maximum issue files read concurrently to avoid exhausting file descriptors in large repos.
 */
const ISSUE_READ_BATCH_SIZE = 200;

/** Fallback chunk size for empty/growing regular files in bounded issue reads. */
const INITIAL_READ_CHUNK_BYTES = 8 * 1024;

/** Raw record bound for issue reads and writes (8 MiB). */
export const REVIEW_MAX_ISSUE_BYTES = MAX_ISSUE_FILE_BYTES;

/**
 * Parse or read failure for an issue file.
 */
export interface InvalidIssueFile {
  /** Issue filename relative to the issues directory. */
  file: string;
  /** Safe, human-readable read or parse failure reason. */
  reason: string;
}

/** A decision field failed validation; a partial store would lose its blocking edges. */
export class InvalidDecisionDataError extends Error {}

export interface ListIssuesOptions {
  /** When true, emit skipped-file warnings to stderr. */
  warnOnInvalid?: boolean;
  /** Optional callback for callers that need structured skipped-file diagnostics. */
  onInvalidIssue?: (invalidIssue: InvalidIssueFile) => void;
  /** When true, require each parsed issue to live in `<issue.id>.md`. */
  validateFileName?: boolean;
  /** Reject malformed UTF-8 even when scanning without a per-file size bound. */
  strictUtf8?: boolean;
  /** Apply strict regular-file and byte limits per candidate when configured. */
  maxBytes?: number;
}

/**
 * Get the path to an issue file.
 */
function getIssuePath(baseDir: string, id: string): string {
  return join(baseDir, 'issues', `${id}.md`);
}

/**
 * Read one regular issue file without buffering more than `maxBytes` into memory.
 *
 * Pre-checks `lstat()` and opens with `O_NOFOLLOW | O_NONBLOCK` on POSIX so
 * symlinks, directories, devices, and FIFOs are rejected without blocking or
 * escaping `issues/`. Sizes the initial buffer to `metadata.size + 1` (capped
 * at `maxBytes + 1`) so an unchanged regular file reads and probes EOF in-place
 * with a single allocation instead of doubling multi-MiB buffers.
 */
async function readIssueFileWithinLimit(
  filePath: string,
  maxBytes: number,
  strictUtf8: boolean,
  label: string,
): Promise<string> {
  const pathStat = await lstat(filePath);
  if (!pathStat.isFile() || pathStat.isSymbolicLink()) {
    throw new BoundedFileError('not-regular', `Path is not a regular file: ${filePath}`);
  }
  if (pathStat.size > maxBytes) {
    throw new BoundedFileError('too-large', `File exceeds ${maxBytes} bytes: ${filePath}`);
  }

  const openFlags =
    constants.O_RDONLY |
    (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let handle;
  try {
    handle = await open(filePath, openFlags);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ELOOP') {
      throw new BoundedFileError('not-regular', `Path is not a regular file: ${filePath}`, {
        cause: error,
      });
    }
    throw error;
  }

  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) {
      throw new BoundedFileError('not-regular', `Path is not a regular file: ${filePath}`);
    }
    if (metadata.size > maxBytes) {
      throw new BoundedFileError('too-large', `File exceeds ${maxBytes} bytes: ${filePath}`);
    }

    const firstBufferSize = Math.min(
      metadata.size > 0 ? metadata.size + 1 : INITIAL_READ_CHUNK_BYTES,
      maxBytes + 1,
    );
    const firstBuffer = Buffer.allocUnsafe(firstBufferSize);
    let filled = 0;
    let total = 0;
    let eof = false;

    while (filled < firstBuffer.length) {
      const { bytesRead } = await handle.read(
        firstBuffer,
        filled,
        firstBuffer.length - filled,
        null,
      );
      if (bytesRead === 0) {
        eof = true;
        break;
      }
      filled += bytesRead;
      total += bytesRead;
      if (total > maxBytes) {
        throw new BoundedFileError('too-large', `File exceeds ${maxBytes} bytes: ${filePath}`);
      }
    }

    let bytes: Buffer;
    if (eof) {
      bytes = firstBuffer.subarray(0, filled);
    } else {
      const chunks: Buffer[] = [firstBuffer];
      while (true) {
        const remaining = maxBytes + 1 - total;
        if (remaining <= 0) {
          throw new BoundedFileError('too-large', `File exceeds ${maxBytes} bytes: ${filePath}`);
        }
        const chunkBuffer = Buffer.allocUnsafe(Math.min(INITIAL_READ_CHUNK_BYTES, remaining));
        const { bytesRead } = await handle.read(chunkBuffer, 0, chunkBuffer.length, null);
        if (bytesRead === 0) {
          break;
        }
        total += bytesRead;
        if (total > maxBytes) {
          throw new BoundedFileError('too-large', `File exceeds ${maxBytes} bytes: ${filePath}`);
        }
        chunks.push(chunkBuffer.subarray(0, bytesRead));
      }
      bytes = Buffer.concat(chunks, total);
    }

    return strictUtf8 ? decodeUtf8Fatal(bytes, label) : bytes.toString('utf-8');
  } finally {
    await handle.close();
  }
}

/**
 * Read an issue from the worktree.
 * @throws If the issue file doesn't exist, exceeds `MAX_ISSUE_FILE_BYTES`, or is invalid.
 */
export async function readIssue(baseDir: string, id: string): Promise<Issue> {
  const filePath = getIssuePath(baseDir, id);
  const content = await readIssueFileWithinLimit(
    filePath,
    MAX_ISSUE_FILE_BYTES,
    false,
    `Issue ${id}`,
  );
  return parseIssue(content);
}

/** A validated selected record, bound to the regular file from which it was read. */
export interface IssueFileSnapshot {
  readonly id: string;
  readonly maxBytes: number;
  issue: Issue;
  file: RegularFileSnapshot;
}

/** Read one bounded issue and require its embedded ID to match the selected file. */
export async function readIssueSnapshot(
  baseDir: string,
  id: string,
  maxBytes: number,
): Promise<IssueFileSnapshot> {
  await assertRealDirectories(baseDir, ['issues']);
  const file = await readBoundedRegularFileSnapshot(getIssuePath(baseDir, id), maxBytes);
  const issue = parseIssue(decodeUtf8Fatal(file.bytes, `Issue ${id}`));
  if (issue.id !== id) {
    throw new Error(`Issue file name does not match embedded ID: ${id}`);
  }
  return { id, maxBytes, issue, file };
}

/**
 * Write an issue to the worktree.
 * Uses atomic write to prevent corruption.
 */
export async function writeIssue(
  baseDir: string,
  issue: Issue,
  expected?: IssueFileSnapshot,
  maxNewIssueBytes?: number,
): Promise<void> {
  // The write boundary is where cross-field invariants are enforced, so it is also
  // where an ordinary CLI mistake lands — `--hold` on closed work, a duplicate with no
  // pointer. Zod's own rendering of that is a JSON dump of its issue array, which
  // buries a message that is already written for a person to read.
  let validIssue;
  try {
    validIssue = IssueSchema.parse(issue);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new Error(formatZodError(error));
    }
    throw error;
  }
  const filePath = getIssuePath(baseDir, validIssue.id);
  const content = serializeIssue(validIssue);
  if (expected !== undefined && validIssue.id !== expected.id) {
    throw new Error('Cannot publish an issue under a different selected ID');
  }
  const limit = Math.min(
    expected?.maxBytes ?? maxNewIssueBytes ?? MAX_ISSUE_FILE_BYTES,
    MAX_ISSUE_FILE_BYTES,
  );
  if (Buffer.byteLength(content, 'utf8') > limit) {
    throw new Error(`Serialized issue exceeds ${limit} bytes`);
  }
  if (expected !== undefined) {
    await assertRealDirectories(baseDir, ['issues']);
    await replaceRegularFileBytes(filePath, Buffer.from(content, 'utf8'), expected.file);
    return;
  }
  await writeFile(filePath, content);
}

/**
 * List all issues in the worktree.
 * Returns empty array if issues directory doesn't exist.
 *
 * Uses parallel file reading for better performance with many issues.
 */
export async function listIssues(
  baseDir: string,
  options: ListIssuesOptions = {},
): Promise<Issue[]> {
  const warnOnInvalid = options.warnOnInvalid ?? true;
  const issuesDir = join(baseDir, 'issues');

  let files: string[];
  try {
    if (options.maxBytes !== undefined) {
      await assertRealDirectories(baseDir, ['issues']);
    }
    files = await readdir(issuesDir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && options.onInvalidIssue !== undefined) {
      reportInvalidIssueFile(
        { file: 'issues/', reason: `failed to read directory: ${formatUnknownError(error)}` },
        warnOnInvalid,
        options.onInvalidIssue,
      );
    }
    // A missing issue directory represents an empty store. Other failures remain the
    // historical empty result unless a strict caller supplied onInvalidIssue above.
    return [];
  }

  // Filter to only .md files
  const mdFiles = files.filter((f) => f.endsWith('.md'));

  const issues: Issue[] = [];

  const maxBytes = options.maxBytes;
  const batchSize = maxBytes === undefined ? ISSUE_READ_BATCH_SIZE : 8;
  for (let i = 0; i < mdFiles.length; i += batchSize) {
    const batch = mdFiles.slice(i, i + batchSize);
    const fileContents = await Promise.all(
      batch.map(async (file) => {
        const filePath = join(issuesDir, file);
        try {
          const content =
            maxBytes !== undefined
              ? decodeUtf8Fatal(
                  (await readBoundedRegularFileSnapshot(filePath, maxBytes)).bytes,
                  `Issue file ${file}`,
                )
              : await readIssueFileWithinLimit(
                  filePath,
                  MAX_ISSUE_FILE_BYTES,
                  options.strictUtf8 === true,
                  `Issue file ${file}`,
                );
          return { file, content };
        } catch (error) {
          return { file, error: formatUnknownError(error) };
        }
      }),
    );

    for (const result of fileContents) {
      if ('error' in result) {
        reportInvalidIssueFile(
          { file: result.file, reason: `failed to read file: ${result.error}` },
          warnOnInvalid,
          options.onInvalidIssue,
        );
        continue;
      }
      try {
        const issue = parseIssue(result.content);
        if (options.validateFileName === true && result.file !== `${issue.id}.md`) {
          reportInvalidIssueFile(
            { file: result.file, reason: `file name does not match ${issue.id}` },
            warnOnInvalid,
            options.onInvalidIssue,
          );
          continue;
        }
        issues.push(issue);
      } catch (error) {
        if (
          !options.onInvalidIssue &&
          error instanceof ZodError &&
          error.issues.some(({ path }) => path[0] === 'answer' || path[0] === 'approval')
        ) {
          throw new InvalidDecisionDataError(
            `Cannot read a complete issue store: ${result.file}: ${formatZodError(error)}. Run tbd doctor to inspect it.`,
          );
        }
        reportInvalidIssueFile(
          { file: result.file, reason: formatUnknownError(error) },
          warnOnInvalid,
          options.onInvalidIssue,
        );
      }
    }
  }

  return issues;
}

function reportInvalidIssueFile(
  invalidIssue: InvalidIssueFile,
  warnOnInvalid: boolean,
  onInvalidIssue?: (invalidIssue: InvalidIssueFile) => void,
): void {
  onInvalidIssue?.(invalidIssue);
  if (warnOnInvalid) {
    console.warn(`Skipping invalid issue file: ${invalidIssue.file}: ${invalidIssue.reason}`);
  }
}

/**
 * Delete an issue from the worktree.
 * Does not throw if issue doesn't exist.
 */
export async function deleteIssue(baseDir: string, id: string): Promise<void> {
  const filePath = getIssuePath(baseDir, id);
  try {
    await unlink(filePath);
  } catch (error) {
    // Ignore ENOENT (file doesn't exist)
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}
