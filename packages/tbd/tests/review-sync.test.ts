/** Review dispositions converge as one decision across independent Git clones. */

import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { listIssues, writeIssue } from '../src/file/storage.js';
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

afterEach(async () => {
  for (const dir of cleanup.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('review decisions through two-clone sync', () => {
  it.each([true, false])(
    'keeps the latest disposition and archives the loser (later rejection: %s)',
    async (laterRejection) => {
      const root = await mkdtemp(join(tmpdir(), 'tbd-review-sync-'));
      cleanup.push(root);
      const origin = join(root, 'origin.git');
      const accepting = join(root, 'accepting');
      const rejecting = join(root, 'rejecting');
      await git(root, 'init', '--bare', '--initial-branch=main', origin);
      await mkdir(accepting);
      await git(accepting, 'init', '--initial-branch=main');
      await configureGit(accepting);
      await git(accepting, 'commit', '--allow-empty', '-m', 'Initial');
      await git(accepting, 'remote', 'add', 'origin', origin);
      await cli(accepting, 'init', '--prefix=rev');
      await git(accepting, 'add', '-A');
      await git(accepting, 'commit', '-m', 'Configure tbd');
      await git(accepting, 'push', '-u', 'origin', 'main');
      const requested = JSON.parse(
        await cli(accepting, 'create', 'Requested review', '--json'),
      ) as { id: string };
      const fieldOnly = JSON.parse(
        await cli(accepting, 'create', 'Field-only review', '--json'),
      ) as { id: string };
      await cli(accepting, 'review', 'request', requested.id);
      await cli(accepting, 'update', fieldOnly.id, '--review=pending');
      await cli(accepting, 'sync');
      await git(root, 'clone', origin, rejecting);
      await configureGit(rejecting);
      await cli(rejecting, 'sync');

      await cli(
        accepting,
        'review',
        'accept',
        requested.id,
        fieldOnly.id,
        '--reason',
        'Approved for release',
      );
      await cli(
        rejecting,
        'review',
        'reject',
        requested.id,
        fieldOnly.id,
        '--reason',
        'Corrections required',
      );
      const acceptingData = await resolveDataSyncDir(accepting, { allowFallback: false });
      const rejectingData = await resolveDataSyncDir(rejecting, { allowFallback: false });
      const acceptance = await listIssues(acceptingData);
      const rejection = await listIssues(rejectingData);
      for (const issue of [...acceptance, ...rejection]) {
        expect(issue.review_changed_at).toBe(issue.updated_at);
      }
      const clockBase = Math.max(
        ...[...acceptance, ...rejection].map((issue) => Date.parse(issue.updated_at)),
      );
      const acceptedAt = new Date(clockBase + (laterRejection ? 1_000 : 2_000)).toISOString();
      const rejectedAt = new Date(clockBase + (laterRejection ? 2_000 : 1_000)).toISOString();
      const unrelatedEditAt = new Date(clockBase + 3_000).toISOString();
      // Edit the earlier disposition replica after the later disposition happened.
      // Its issue clock becomes newest while its review transition clock stays put.
      await cli(
        laterRejection ? accepting : rejecting,
        'label',
        'add',
        requested.id,
        'later-metadata',
      );
      for (const issue of await listIssues(acceptingData)) {
        await writeIssue(acceptingData, {
          ...issue,
          updated_at: laterRejection ? unrelatedEditAt : acceptedAt,
          review_changed_at: acceptedAt,
          closed_at: acceptedAt,
        });
      }
      for (const issue of await listIssues(rejectingData)) {
        await writeIssue(rejectingData, {
          ...issue,
          review_changed_at: rejectedAt,
          updated_at: laterRejection ? rejectedAt : unrelatedEditAt,
        });
      }
      await cli(accepting, 'sync');
      await cli(rejecting, 'sync');
      await cli(accepting, 'sync');

      const left = (await listIssues(acceptingData)).sort((a, b) => a.id.localeCompare(b.id));
      const right = (await listIssues(rejectingData)).sort((a, b) => a.id.localeCompare(b.id));
      expect(left).toEqual(right);
      for (const issue of left) {
        expect(issue.status).toBe(laterRejection ? 'open' : 'closed');
        expect(issue.review ?? null).toBeNull();
        expect(issue.review_changed_at).toBe(laterRejection ? rejectedAt : acceptedAt);
        expect(issue.closed_at ?? null).toBe(laterRejection ? null : acceptedAt);
        expect(issue.close_reason ?? null).toBe(laterRejection ? null : 'Approved for release');
        const attic = join(acceptingData, 'attic');
        const decisions = [];
        for (const file of (await readdir(attic)).filter((name) => name.endsWith('.yml'))) {
          const entry = AtticEntrySchema.parse(parse(await readFile(join(attic, file), 'utf8')));
          if (entry.entity_id === issue.id && entry.field === 'review_lifecycle') {
            decisions.push(JSON.parse(entry.lost_value) as Record<string, unknown>);
          }
        }
        expect(decisions).toContainEqual(
          expect.objectContaining({
            status: laterRejection ? 'closed' : 'open',
            ...(laterRejection
              ? { close_reason: 'Approved for release' }
              : { notes: 'Review rejected: Corrections required' }),
          }),
        );
      }
      const tip = await git(accepting, 'rev-parse', 'refs/heads/tbd-sync');
      await cli(rejecting, 'sync');
      await cli(accepting, 'sync');
      expect(await git(accepting, 'rev-parse', 'refs/heads/tbd-sync')).toBe(tip);
      expect(await git(rejecting, 'rev-parse', 'refs/heads/tbd-sync')).toBe(tip);
    },
    subprocessTestTimeout(120_000),
  );
});
