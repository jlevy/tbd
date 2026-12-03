/** Resolve committed bead documents without a checkout or an implicit fetch. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { gitSafeEnv } from '../lib/git-env.js';
import { MAX_DEFINITION_BYTES } from '../lib/issue-definition.js';
import { matchesSpecPath } from '../lib/spec-matching.js';
import { decodeUtf8Fatal } from './bounded-file.js';

const execFileAsync = promisify(execFile);
const MAX_TREE_BYTES = 16 * 1024 * 1024;

interface TreeEntry {
  mode: string;
  oid: string;
  path: string;
}

async function gitRead(repo: string, args: string[], maxBuffer = MAX_TREE_BYTES): Promise<Buffer> {
  const { stdout } = await execFileAsync('git', ['-C', repo, '--literal-pathspecs', ...args], {
    encoding: 'buffer',
    maxBuffer,
    windowsHide: true,
    env: gitSafeEnv({
      GIT_NO_LAZY_FETCH: '1',
      GIT_ALLOW_PROTOCOL: '',
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_TERMINAL_PROMPT: '0',
    }),
  });
  return stdout;
}

function repositoryPath(path: string): string {
  if (
    path.startsWith('/') ||
    path.includes('\0') ||
    path.split('/').some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error('Definition paths must be relative to the repository root');
  }
  return path;
}

function authoringPath(input: string): string {
  const path = process.platform === 'win32' ? input.replaceAll('\\', '/') : input;
  if (process.platform === 'win32' && /^[a-z]:\//iu.test(path)) {
    throw new Error('Definition paths must be relative to the repository root');
  }
  return repositoryPath(path.replace(/^(?:\.\/)+/u, ''));
}

async function exactRef(repo: string, ref: string): Promise<string | undefined> {
  const output = await gitRead(repo, [
    'for-each-ref',
    '--format=%(refname)%09%(objectname)',
    '--',
    ref,
  ]);
  const line = output
    .toString('utf8')
    .split('\n')
    .find((row) => row.startsWith(ref + '\t'));
  return line?.slice(ref.length + 1);
}

async function revision(repo: string, branch?: string): Promise<string> {
  if (branch === undefined) {
    return (await gitRead(repo, ['rev-parse', '--verify', 'HEAD^{commit}']))
      .toString('ascii')
      .trim();
  }
  const ref = `refs/heads/${branch}`;
  try {
    await gitRead(repo, ['check-ref-format', ref]);
  } catch {
    throw new Error(`Invalid definition branch: ${branch}`);
  }
  const local = await exactRef(repo, ref);
  if (local !== undefined) {
    return local;
  }

  const remoteList = (await gitRead(repo, ['remote'])).toString('utf8').trim();
  const remotes = remoteList === '' ? [] : remoteList.split('\n');
  const remote = remotes.includes('origin')
    ? 'origin'
    : remotes.length === 1
      ? remotes[0]
      : undefined;
  const tracked =
    remote === undefined ? undefined : await exactRef(repo, `refs/remotes/${remote}/${branch}`);
  if (tracked === undefined) {
    throw new Error(`Definition branch not found locally: ${branch}`);
  }
  return tracked;
}

async function listTree(repo: string, commit: string, path?: string): Promise<TreeEntry[]> {
  const args =
    path === undefined
      ? ['ls-tree', '-rz', '--full-tree', commit]
      : ['ls-tree', '-z', '--full-tree', commit, '--', path];
  const output = await gitRead(repo, args);
  const entries: TreeEntry[] = [];
  let start = 0;
  for (let end = output.indexOf(0); end !== -1; end = output.indexOf(0, start)) {
    const record = output.subarray(start, end);
    start = end + 1;
    const separator = record.indexOf(9);
    if (separator < 0) {
      continue;
    }
    const [mode, , oid] = record.subarray(0, separator).toString('ascii').split(' ');
    const bytes = record.subarray(separator + 1);
    const name = bytes.toString('utf8');
    // Skip names that cannot become an exact UTF-8 Git argument.
    if (mode !== undefined && oid !== undefined && Buffer.from(name, 'utf8').equals(bytes)) {
      entries.push({ mode, oid, path: name });
    }
  }
  return entries;
}

function isRegular(entry: TreeEntry): boolean {
  return entry.mode === '100644' || entry.mode === '100755';
}

async function readBlob(repo: string, entry: TreeEntry): Promise<string> {
  if (!isRegular(entry)) {
    throw new Error(`Definition path must name a regular file: ${entry.path}`);
  }
  const bytes = await gitRead(repo, ['cat-file', 'blob', entry.oid], MAX_DEFINITION_BYTES).catch(
    (error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        throw new Error(`Definition exceeds ${MAX_DEFINITION_BYTES} bytes: ${entry.path}`);
      }
      throw error;
    },
  );
  return decodeUtf8Fatal(bytes, `Definition ${entry.path}`);
}

/** Resolve a link for authoring. An exact path wins over an unambiguous suffix. */
export async function resolveDefinitionPath(
  repo: string,
  input: string,
  branch?: string,
): Promise<string> {
  const path = authoringPath(input);
  const commit = await revision(repo, branch);
  const exact = (await listTree(repo, commit, path)).find((entry) => entry.path === path);
  if (exact !== undefined) {
    await readBlob(repo, exact);
    return exact.path;
  }
  const matches = (await listTree(repo, commit)).filter(
    (entry) => isRegular(entry) && matchesSpecPath(entry.path, path),
  );
  if (matches.length > 1) {
    throw new Error(
      `Ambiguous definition path ${path}: ${matches.map((entry) => entry.path).join(', ')}`,
    );
  }
  const match = matches[0];
  if (match === undefined) {
    throw new Error(`Definition file not found on ${branch ?? 'HEAD'}: ${path}`);
  }
  await readBlob(repo, match);
  return match.path;
}

/** Read only the saved path from the selected commit. */
export async function readDefinitionFile(
  repo: string,
  path: string,
  branch?: string,
): Promise<string> {
  const exact = repositoryPath(path);
  const commit = await revision(repo, branch);
  const entry = (await listTree(repo, commit, exact)).find((candidate) => candidate.path === exact);
  if (entry === undefined) {
    throw new Error(`Definition file not found on ${branch ?? 'HEAD'}: ${exact}`);
  }
  return readBlob(repo, entry);
}
