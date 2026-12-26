/**
 * Strict, worktree-free reads of issue snapshots from committed Git refs.
 */

import { spawn } from 'node:child_process';
import { posix } from 'node:path';

import type {
  IssueSnapshot,
  IssueChangeSelection,
  IssueChangesReport,
} from '../lib/issue-changes.js';
import { createIssueChangesReport, validateIssueChangeSelection } from '../lib/issue-changes.js';
import { gitLocalReadEnv } from '../lib/git-env.js';
import { extractUlidFromInternalId } from '../lib/ids.js';
import { DATA_SYNC_DIR } from '../lib/paths.js';
import { MAX_ISSUE_FILE_BYTES } from '../lib/settings.js';
import { parseIssue } from './parser.js';
import { parseIdMappingFromYaml } from './id-mapping.js';
import { gitLocalRead } from './git.js';

// Repository tree paths are always slash-separated, independent of the host OS.
const GIT_DATA_SYNC_DIR = DATA_SYNC_DIR.replaceAll('\\', '/');

export interface CreateChangesReportFromRefsOptions {
  repoDir: string;
  sinceRef: string;
  tipRef: string;
  prefix: string;
  selection: IssueChangeSelection;
}

export interface SyncBranchChangesDependencies {
  git?: typeof gitLocalRead;
  readObjects?: typeof readGitObjects;
}

interface GitTreeEntry {
  objectId: string;
  path: string;
  bytes: number;
}

const GIT_BATCH_MAX_BUFFER = 50 * 1024 * 1024;
const GIT_OBJECT_BATCH_SIZE = 128;
// Allow for the object ID, type, size and two newlines in a cat-file --batch response.
const GIT_BATCH_OBJECT_OVERHEAD = 96;

export interface ReadGitObjectsDependencies {
  batchSize?: number;
  objectSizes?: ReadonlyMap<string, number>;
  readBatch?: (
    repoDir: string,
    objectIds: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>;
}

function parseBatchOutput(objectIds: readonly string[], output: Buffer): Map<string, string> {
  const contents = new Map<string, string>();
  let offset = 0;
  for (const objectId of objectIds) {
    const headerEnd = output.indexOf(0x0a, offset);
    if (headerEnd < 0) {
      throw new Error(`Invalid git cat-file response for ${objectId}`);
    }
    const header = output.subarray(offset, headerEnd).toString('utf8');
    const match = /^([0-9a-f]{40,64}) blob (\d+)$/.exec(header);
    if (match?.[1] !== objectId) {
      throw new Error(`Invalid git cat-file response for ${objectId}: ${header}`);
    }
    const size = Number(match[2]);
    const contentStart = headerEnd + 1;
    const contentEnd = contentStart + size;
    if (!Number.isSafeInteger(size) || contentEnd >= output.length || output[contentEnd] !== 0x0a) {
      throw new Error(`Truncated git cat-file response for ${objectId}`);
    }
    contents.set(objectId, output.subarray(contentStart, contentEnd).toString('utf8'));
    offset = contentEnd + 1;
  }
  if (offset !== output.length) {
    throw new Error('Unexpected trailing git cat-file output');
  }
  return contents;
}

async function readGitObjectBatch(
  repoDir: string,
  objectIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (objectIds.length === 0) {
    return new Map();
  }

  return new Promise((resolve, reject) => {
    const args = ['-C', repoDir, 'cat-file', '--batch'];
    const child = spawn('git', args, { env: gitLocalReadEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutSize = 0;
    let settled = false;

    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutSize += chunk.length;
      if (stdoutSize > GIT_BATCH_MAX_BUFFER) {
        child.kill();
        fail(new Error('git cat-file output exceeded 50 MB'));
        return;
      }
      stdoutChunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    child.on('error', (error) => {
      fail(error);
    });
    child.on('close', (code) => {
      if (settled) {
        return;
      }
      if (code !== 0) {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
        fail(new Error(`git cat-file --batch failed${stderr ? `: ${stderr}` : ''}`));
        return;
      }
      try {
        const parsed = parseBatchOutput(objectIds, Buffer.concat(stdoutChunks));
        settled = true;
        resolve(parsed);
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });
    child.stdin.on('error', (error) => {
      fail(error);
    });
    child.stdin.end(`${objectIds.join('\n')}\n`);
  });
}

/** Read committed blobs through bounded `git cat-file --batch` subprocesses. */
export async function readGitObjects(
  repoDir: string,
  requestedObjectIds: readonly string[],
  dependencies: ReadGitObjectsDependencies = {},
): Promise<ReadonlyMap<string, string>> {
  const objectIds = Array.from(new Set(requestedObjectIds));
  const batchSize = dependencies.batchSize ?? GIT_OBJECT_BATCH_SIZE;
  if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
    throw new RangeError(`Git object batch size must be a positive integer, got ${batchSize}`);
  }
  const readBatch = dependencies.readBatch ?? readGitObjectBatch;
  const contents = new Map<string, string>();
  for (let offset = 0; offset < objectIds.length; ) {
    const start = offset;
    let responseBytes = 0;
    while (offset < objectIds.length && offset - start < batchSize) {
      const objectId = objectIds[offset]!;
      const objectBytes =
        (dependencies.objectSizes?.get(objectId) ?? 0) + GIT_BATCH_OBJECT_OVERHEAD;
      if (offset > start && responseBytes + objectBytes > GIT_BATCH_MAX_BUFFER) {
        break;
      }
      responseBytes += objectBytes;
      offset += 1;
    }
    const batch = objectIds.slice(start, offset);
    const batchContents = await readBatch(repoDir, batch);
    for (const objectId of batch) {
      const content = batchContents.get(objectId);
      if (content === undefined) {
        throw new Error(`Missing git cat-file response for ${objectId}`);
      }
      contents.set(objectId, content);
    }
  }
  return contents;
}

function parseTreeEntries(listing: string, ref: string): GitTreeEntry[] {
  return listing
    .split('\0')
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const separator = entry.indexOf('\t');
      const metadata = separator < 0 ? [] : entry.slice(0, separator).trimEnd().split(/\s+/u);
      const path = separator < 0 ? '' : entry.slice(separator + 1);
      const [, type, objectId, size] = metadata;
      const bytes = Number(size);
      if (
        type !== 'blob' ||
        !objectId ||
        !/^[0-9a-f]{40,64}$/.test(objectId) ||
        !size ||
        !/^[0-9]+$/u.test(size) ||
        !Number.isSafeInteger(bytes) ||
        !path
      ) {
        throw new Error(`Invalid Git tree entry at ${ref}: ${entry}`);
      }
      return { objectId, path, bytes };
    });
}

async function resolveCommit(
  repoDir: string,
  ref: string,
  runGit: typeof gitLocalRead,
  suggestSync: boolean,
): Promise<string> {
  try {
    return await runGit(
      '-C',
      repoDir,
      'rev-parse',
      '--verify',
      '--end-of-options',
      `${ref}^{commit}`,
    );
  } catch (error) {
    const hint = suggestSync ? '. Run tbd sync first to initialize the local sync branch' : '';
    throw new Error(`Invalid or missing commit ${ref}${hint}`, { cause: error });
  }
}

async function readSnapshot(
  repoDir: string,
  ref: string,
  dependencies: SyncBranchChangesDependencies,
): Promise<IssueSnapshot> {
  const runGit = dependencies.git ?? gitLocalRead;
  const readObjects = dependencies.readObjects ?? readGitObjects;
  const issuesPath = `${GIT_DATA_SYNC_DIR}/issues`;
  const issuePathPrefix = `${issuesPath}/`;
  const mappingPath = `${GIT_DATA_SYNC_DIR}/mappings/ids.yml`;
  const listing = await runGit(
    '-C',
    repoDir,
    'ls-tree',
    '-r',
    '-l',
    '-z',
    ref,
    '--',
    issuesPath,
    mappingPath,
  );
  const entries = parseTreeEntries(listing, ref);
  const issueEntries = entries
    .filter(({ path }) => path.startsWith(issuePathPrefix) && path.endsWith('.md'))
    .sort((left, right) => left.path.localeCompare(right.path));
  for (const { path, bytes } of issueEntries) {
    if (path.slice(issuePathPrefix.length).includes('/')) {
      throw new Error(`Invalid issue path at ${ref}:${path}: issue files must not be nested`);
    }
    if (bytes > MAX_ISSUE_FILE_BYTES) {
      throw new Error(
        `Invalid issue at ${ref}:${path}: File exceeds ${MAX_ISSUE_FILE_BYTES} bytes`,
      );
    }
  }
  const mappingEntry = entries.find(({ path }) => path === mappingPath);
  const selectedEntries = mappingEntry ? [...issueEntries, mappingEntry] : issueEntries;
  const objectContents = await readObjects(
    repoDir,
    selectedEntries.map(({ objectId }) => objectId),
    { objectSizes: new Map(selectedEntries.map(({ objectId, bytes }) => [objectId, bytes])) },
  );
  const issues = new Map<string, ReturnType<typeof parseIssue>>();

  for (const { objectId, path } of issueEntries) {
    const content = objectContents.get(objectId);
    if (content !== undefined && Buffer.byteLength(content, 'utf8') > MAX_ISSUE_FILE_BYTES) {
      throw new Error(
        `Invalid issue at ${ref}:${path}: File exceeds ${MAX_ISSUE_FILE_BYTES} bytes`,
      );
    }
    let issue;
    try {
      if (content === undefined) {
        throw new Error(`missing blob ${objectId}`);
      }
      issue = parseIssue(content);
    } catch (error) {
      throw new Error(`Invalid issue at ${ref}:${path}`, { cause: error });
    }
    // `git ls-tree` always emits POSIX paths, including on Windows.
    const filenameId = posix.basename(path, '.md');
    if (issue.id !== filenameId) {
      throw new Error(`Invalid issue at ${ref}:${path}: file name does not match ${issue.id}`);
    }
    issues.set(issue.id, issue);
  }

  if (mappingEntry === undefined) {
    if (issues.size > 0) {
      throw new Error(`Invalid ID mapping at ${ref}:${mappingPath}: mapping file is missing`);
    }
    return { issues, shortToUlid: new Map(), ulidToShort: new Map() };
  }

  try {
    const mappingContent = objectContents.get(mappingEntry.objectId);
    if (mappingContent === undefined) {
      throw new Error(`missing blob ${mappingEntry.objectId}`);
    }
    const mapping = parseIdMappingFromYaml(mappingContent);
    const snapshot = {
      issues,
      shortToUlid: mapping.shortToUlid,
      ulidToShort: mapping.ulidToShort,
    };
    if (mapping.shortToUlid.size !== mapping.ulidToShort.size) {
      throw new Error('multiple public IDs map to the same internal ID');
    }
    for (const issue of issues.values()) {
      if (!mapping.ulidToShort.has(extractUlidFromInternalId(issue.id))) {
        throw new Error(`no mapping for ${issue.id}`);
      }
    }
    return snapshot;
  } catch (error) {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    throw new Error(`Invalid ID mapping at ${ref}:${mappingPath}${detail}`, { cause: error });
  }
}

/** Read and validate one committed issue snapshot without checking it out. */
export async function readIssueSnapshotFromRef(
  repoDir: string,
  ref: string,
  dependencies: SyncBranchChangesDependencies = {},
): Promise<IssueSnapshot> {
  const runGit = dependencies.git ?? gitLocalRead;
  const commit = await resolveCommit(repoDir, ref, runGit, true);
  return readSnapshot(repoDir, commit, dependencies);
}

/** Validate a static bead selection against one local committed sync snapshot. */
export async function validateBeadSelectionAtRef(
  repoDir: string,
  ref: string,
  selection: IssueChangeSelection,
): Promise<void> {
  if (selection.kind !== 'beads') {
    return;
  }
  const snapshot = await readIssueSnapshotFromRef(repoDir, ref);
  try {
    validateIssueChangeSelection(snapshot, selection);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}. If the bead was created since the last sync, run tbd sync first`, {
      cause: error,
    });
  }
}

/** Resolve, validate, read, and diff two commits without checking either one out. */
export async function createChangesReportFromRefs(
  options: CreateChangesReportFromRefsOptions,
  dependencies: SyncBranchChangesDependencies = {},
): Promise<IssueChangesReport> {
  const runGit = dependencies.git ?? gitLocalRead;
  const tip = await resolveCommit(options.repoDir, options.tipRef, runGit, true);
  const since = await resolveCommit(options.repoDir, options.sinceRef, runGit, false);
  try {
    await runGit('-C', options.repoDir, 'merge-base', '--is-ancestor', since, tip);
  } catch (error) {
    throw new Error(
      `Baseline ${since} is not an ancestor of tip ${tip}. ` +
        'If sync recovery rewrote the sync branch, start from a new baseline ' +
        '(for tbd watch, rerun without --since)',
      { cause: error },
    );
  }
  // Identical endpoints still produce a report so selection validation runs,
  // but one snapshot read serves both sides.
  const [before, after] =
    since === tip
      ? await readSnapshot(options.repoDir, tip, dependencies).then(
          (snapshot) => [snapshot, snapshot] as const,
        )
      : await Promise.all([
          readSnapshot(options.repoDir, since, dependencies),
          readSnapshot(options.repoDir, tip, dependencies),
        ]);
  return createIssueChangesReport({
    readyAt: Date.now(),
    since,
    tip,
    before,
    after,
    prefix: options.prefix,
    selection: options.selection,
  });
}
