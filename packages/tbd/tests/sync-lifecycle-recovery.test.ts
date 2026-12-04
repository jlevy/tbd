/** A failed automatic merge must never become a successful lossy retry. */

import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { assertNoUnfinishedMerge } from '../src/file/git.js';
import { listIssues, readIssue, writeIssue } from '../src/file/storage.js';
import { resolveDataSyncDir } from '../src/lib/paths.js';
import { AtticEntrySchema } from '../src/lib/schemas.js';
import { subprocessTestTimeout } from './test-helpers.js';

const execFileAsync = promisify(execFile);
const bin = join(import.meta.dirname, '..', 'dist', 'bin.mjs');
const cleanup: string[] = [];

async function git(repo: string, ...args: string[]): Promise<string> {
  return (await execFileAsync('git', args, { cwd: repo })).stdout.trim();
}

async function cli(repo: string, ...args: string[]): Promise<string> {
  return (
    await execFileAsync(process.execPath, [bin, ...args], {
      cwd: repo,
      env: { ...process.env, NO_COLOR: '1', TBD_AGENT: 'test' },
    })
  ).stdout.trim();
}

async function configureGit(repo: string): Promise<void> {
  await git(repo, 'config', 'user.email', 'test@example.com');
  await git(repo, 'config', 'user.name', 'Test');
  await git(repo, 'config', 'commit.gpgsign', 'false');
}

async function clones() {
  const root = await mkdtemp(join(tmpdir(), 'tbd-sync-lifecycle-'));
  cleanup.push(root);
  const origin = join(root, 'origin.git');
  const local = join(root, 'local');
  const remote = join(root, 'remote');
  await git(root, 'init', '--bare', '--initial-branch=main', origin);
  await mkdir(local);
  await git(local, 'init', '--initial-branch=main');
  await configureGit(local);
  await git(local, 'commit', '--allow-empty', '-m', 'Initial');
  await git(local, 'remote', 'add', 'origin', origin);
  await cli(local, 'init', '--prefix=life');
  await git(local, 'add', '-A');
  await git(local, 'commit', '-m', 'Configure tbd');
  await git(local, 'push', '-u', 'origin', 'main');
  for (const title of ['Duplicate', 'First target', 'Second target']) {
    await cli(local, 'create', title);
  }
  const localData = await resolveDataSyncDir(local, { allowFallback: false });
  const issues = await listIssues(localData);
  const issue = issues.find((item) => item.title === 'Duplicate')!;
  const first = issues.find((item) => item.title === 'First target')!;
  const second = issues.find((item) => item.title === 'Second target')!;
  const base = {
    ...issue,
    status: 'closed' as const,
    resolution: 'duplicate' as const,
    duplicate_of: first.id,
    closed_at: issue.updated_at,
  };
  await writeIssue(localData, base);
  await cli(local, 'sync');
  await git(root, 'clone', origin, remote);
  await configureGit(remote);
  await cli(remote, 'sync');
  const remoteData = await resolveDataSyncDir(remote, { allowFallback: false });
  return {
    origin,
    local,
    remote,
    localData,
    remoteData,
    base,
    second,
    localWorktree: dirname(dirname(localData)),
    remoteWorktree: dirname(dirname(remoteData)),
  };
}

afterEach(async () => {
  for (const root of cleanup.splice(0)) {
    await rm(root, { recursive: true, force: true });
  }
});

describe('sync lifecycle recovery', () => {
  it(
    'converges a reopening and duplicate-target change with the losing lifecycle in the attic',
    async () => {
      const { local, remote, localData, remoteData, base, second } = await clones();
      const early = new Date(Date.parse(base.updated_at) + 1_000).toISOString();
      const late = new Date(Date.parse(base.updated_at) + 2_000).toISOString();
      await writeIssue(localData, {
        ...base,
        version: 2,
        status: 'open',
        resolution: null,
        duplicate_of: null,
        closed_at: null,
        updated_at: early,
      });
      await writeIssue(remoteData, {
        ...base,
        version: 2,
        duplicate_of: second.id,
        closed_at: late,
        updated_at: late,
      });
      await cli(remote, 'sync');
      await cli(local, 'sync');
      await cli(remote, 'sync');
      for (const data of [localData, remoteData]) {
        expect(await readIssue(data, base.id)).toMatchObject({
          status: 'closed',
          resolution: 'duplicate',
          duplicate_of: second.id,
          closed_at: late,
        });
        const attic = join(data, 'attic');
        const entries = await Promise.all(
          (await readdir(attic))
            .filter((file) => file.endsWith('.yml'))
            .map(async (file) =>
              AtticEntrySchema.parse(parse(await readFile(join(attic, file), 'utf8'))),
            ),
        );
        expect(entries).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              entity_id: base.id,
              field: 'lifecycle',
              lost_value: expect.stringContaining('"status":"open"'),
            }),
          ]),
        );
      }
    },
    subprocessTestTimeout(60_000),
  );

  it(
    'reports a failed merge commit during the original sync and preserves both branch heads',
    async () => {
      const { origin, local, remote, localData, remoteData, localWorktree, base } = await clones();
      await writeIssue(localData, { ...base, version: 2, title: 'Local edit' });
      await git(localWorktree, 'add', '-A');
      await git(localWorktree, 'commit', '-m', 'Local edit');
      await writeIssue(remoteData, { ...base, version: 2, title: 'Remote edit' });
      await cli(remote, 'sync');
      const localHead = await git(localWorktree, 'rev-parse', 'HEAD');
      const remoteHead = await git(origin, 'rev-parse', 'tbd-sync');

      // Git runs prepare-commit-msg even with --no-verify.
      const hooks = join(local, '.git', 'hooks');
      await git(local, 'config', 'core.hooksPath', hooks);
      await writeFile(
        join(hooks, 'prepare-commit-msg'),
        '#!/bin/sh\nif git rev-parse --quiet --verify MERGE_HEAD >/dev/null; then\n  exit 1\nfi\n',
        { mode: 0o755 },
      );
      await expect(cli(local, 'sync')).rejects.toThrow('Could not commit the resolved sync merge');
      expect(await git(localWorktree, 'rev-parse', 'HEAD')).toBe(localHead);
      expect(await git(localWorktree, 'rev-parse', 'MERGE_HEAD')).toBe(remoteHead);
      expect(await git(origin, 'rev-parse', 'tbd-sync')).toBe(remoteHead);
      expect(await git(localWorktree, 'ls-files', '--unmerged')).toBe('');
      await expect(cli(local, 'sync')).rejects.toThrow('unfinished merge');
    },
    subprocessTestTimeout(60_000),
  );

  it(
    'refuses every retry after a failed automatic merge without changing either branch or the index',
    async () => {
      const { origin, local, localData, remoteData, localWorktree, remoteWorktree, base } =
        await clones();
      await writeIssue(localData, { ...base, version: 2, title: 'Local edit' });
      await git(localWorktree, 'add', '-A');
      await git(localWorktree, 'commit', '-m', 'Local edit');
      const remoteFile = join(remoteData, 'issues', `${base.id}.md`);
      await writeFile(
        remoteFile,
        (await readFile(remoteFile, 'utf8')).replace('priority: 2', 'priority: invalid'),
      );
      await git(remoteWorktree, 'add', '-A');
      await git(remoteWorktree, 'commit', '-m', 'Invalid remote record');
      await git(remoteWorktree, 'push', 'origin', 'tbd-sync');
      const localHead = await git(localWorktree, 'rev-parse', 'HEAD');
      const remoteHead = await git(origin, 'rev-parse', 'tbd-sync');
      await expect(cli(local, 'sync')).rejects.toThrow();
      expect(await git(localWorktree, 'rev-parse', 'MERGE_HEAD')).toBe(remoteHead);
      const index = await git(localWorktree, 'ls-files', '--stage');
      const contents = await readFile(join(localData, 'issues', `${base.id}.md`), 'utf8');
      for (const args of [[], ['--push'], ['--pull']]) {
        await expect(cli(local, 'sync', ...args)).rejects.toThrow('unfinished merge');
        expect(await git(localWorktree, 'rev-parse', 'HEAD')).toBe(localHead);
        expect(await git(origin, 'rev-parse', 'tbd-sync')).toBe(remoteHead);
        expect(await git(localWorktree, 'ls-files', '--stage')).toBe(index);
        expect(await readFile(join(localData, 'issues', `${base.id}.md`), 'utf8')).toBe(contents);
      }
      // The unmerged index also blocks sync if interrupted metadata lost MERGE_HEAD.
      const mergeHeadPath = await git(localWorktree, 'rev-parse', '--git-path', 'MERGE_HEAD');
      const mergeHeadContents = await readFile(mergeHeadPath, 'utf8');
      await rm(mergeHeadPath);
      await expect(cli(local, 'sync')).rejects.toThrow('unfinished merge');
      expect(await git(localWorktree, 'ls-files', '--stage')).toBe(index);
      await writeFile(mergeHeadPath, mergeHeadContents);
      // Resolving the index alone still does not make the automatic merge complete.
      await git(localWorktree, 'add', '-A');
      expect(await git(localWorktree, 'ls-files', '--unmerged')).toBe('');
      await expect(cli(local, 'sync')).rejects.toThrow('unfinished merge');
      expect(await git(localWorktree, 'rev-parse', 'HEAD')).toBe(localHead);
      await git(localWorktree, 'merge', '--abort');
      await expect(assertNoUnfinishedMerge(localWorktree)).resolves.toBeUndefined();
    },
    subprocessTestTimeout(60_000),
  );
});
