/**
 * End-to-end tests for the shared common-dir layout lifecycle through the CLI.
 *
 * Covers post-review hardening (PR #121 follow-up):
 * - H3: tbd doctor --fix repairs a layout/config tbd_format mismatch and
 *   surfaces the future-format upgrade message instead of attempting repair.
 * - H3: tbd doctor surfaces an IncompatibleFormatError config as a newer-tbd
 *   error instead of a generic "Invalid config file".
 * - H1: a read command on an f04+ repo with missing layout.yml regenerates the
 *   layout under the shared lock and never writes a direct .tbd/data-sync/ path.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { spawnSync } from 'node:child_process';
import { access, cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, platform } from 'node:os';
import { join } from 'node:path';

import { CURRENT_FORMAT } from '../src/lib/tbd-format.js';

const execFileAsync = promisify(execFile);
const isWindows = platform() === 'win32';
const describeUnlessWindows = isWindows ? describe.skip : describe;
const tbdBin = join(__dirname, '..', 'dist', 'bin.mjs');

async function gitIn(dir: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd: dir });
  return stdout.trim();
}

function runTbd(cwd: string, args: string[]): { stdout: string; stderr: string; status: number } {
  const result = spawnSync('node', [tbdBin, ...args], {
    cwd,
    encoding: 'utf-8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    status: result.status ?? 1,
  };
}

/**
 * Async variant for tests that need real concurrent invocations (e.g. proving the
 * shared-lock contract under racing writers). `runTbd` uses `spawnSync` and would
 * serialize the two calls through the event loop, defeating the test.
 */
async function runTbdAsync(
  cwd: string,
  args: string[],
): Promise<{ stdout: string; stderr: string; status: number }> {
  try {
    const { stdout, stderr } = await execFileAsync('node', [tbdBin, ...args], {
      cwd,
      encoding: 'utf-8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    return { stdout: stdout ?? '', stderr: stderr ?? '', status: 0 };
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; code?: number };
    return { stdout: err.stdout ?? '', stderr: err.stderr ?? '', status: err.code ?? 1 };
  }
}

async function setupRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'tbd-layout-e2e-'));
  await gitIn(dir, 'init', '--initial-branch=main');
  await gitIn(dir, 'config', 'user.email', 'test@test.com');
  await gitIn(dir, 'config', 'user.name', 'Test');
  const init = runTbd(dir, ['init', '--prefix=test']);
  expect(init.status).toBe(0);
  // Create an issue so the shared worktree is fully populated.
  const create = runTbd(dir, ['create', 'Seed', '--type', 'task', '--json']);
  expect(create.status).toBe(0);
  return dir;
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

describeUnlessWindows('common-dir layout via CLI', { timeout: 30000 }, () => {
  let dir: string;

  beforeEach(async () => {
    dir = await setupRepo();
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  describe('doctor --fix (H3)', () => {
    it('initializes and migrates misplaced data under one writer epoch', async () => {
      const sharedRoot = join(dir, '.git', 'tbd');
      const worktree = join(sharedRoot, 'data-sync-worktree');
      const sharedData = join(worktree, '.tbd', 'data-sync');
      const wrongData = join(dir, '.tbd', 'data-sync');
      const epochPath = join(sharedRoot, 'data-sync.epoch');
      const beforeToken = (await readFile(epochPath, 'utf8')).trim();
      const beforeId = beforeToken.split(':')[1];
      const issueFiles = (await readdir(join(sharedData, 'issues'))).filter((file) =>
        file.endsWith('.md'),
      );
      expect(issueFiles).toHaveLength(1);
      await cp(sharedData, wrongData, { recursive: true });
      await gitIn(dir, 'worktree', 'remove', '--force', worktree);
      await gitIn(dir, 'branch', '-D', 'tbd-sync');

      let finished = false;
      const observed = new Set<string>();
      const fixing = runTbdAsync(dir, ['doctor', '--fix']).finally(() => {
        finished = true;
      });
      while (!finished) {
        try {
          observed.add((await readFile(epochPath, 'utf8')).trim());
        } catch {
          // Atomic replacement may briefly race this diagnostic poll on Windows.
        }
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      const fix = await fixing;
      const finalToken = (await readFile(epochPath, 'utf8')).trim();
      observed.add(finalToken);

      expect(fix.status).toBe(0);
      expect(finalToken).toMatch(/^quiescent:/u);
      const repairIds = new Set(
        [...observed]
          .map((token) => token.split(':')[1])
          .filter((id): id is string => id !== undefined && id !== beforeId),
      );
      expect(repairIds).toEqual(new Set([finalToken.split(':')[1]!]));
      expect(await readdir(join(sharedData, 'issues'))).toContain(issueFiles[0]);
      expect(await readdir(join(wrongData, 'issues'))).not.toContain(issueFiles[0]);
    });

    it('brackets shared mapping and temp-file repairs with a quiescent writer epoch', async () => {
      const sharedRoot = join(dir, '.git', 'tbd');
      const dataSyncDir = join(sharedRoot, 'data-sync-worktree', '.tbd', 'data-sync');
      const mappingPath = join(dataSyncDir, 'mappings', 'ids.yml');
      const tempPath = join(dataSyncDir, 'issues', 'orphan.md.tmp-1234');
      const epochPath = join(sharedRoot, 'data-sync.epoch');
      const beforeEpoch = await readFile(epochPath, 'utf-8');

      // Keep the issue but remove its mapping, and add an abandoned atomic-write file.
      // Both doctor mutations must pass through the same central fenced writer wrapper.
      await writeFile(mappingPath, '{}\n');
      await writeFile(tempPath, 'orphaned temporary content\n');

      const fix = runTbd(dir, ['doctor', '--fix']);
      expect(fix.status).toBe(0);
      expect(await exists(tempPath)).toBe(false);
      expect(await readFile(mappingPath, 'utf-8')).not.toBe('{}\n');
      const afterEpoch = await readFile(epochPath, 'utf-8');
      expect(afterEpoch).toMatch(/^quiescent:/u);
      expect(afterEpoch).not.toBe(beforeEpoch);
    });

    it('treats an older-format layout as a pending migration and applies it on --fix', async () => {
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      const original = await readFile(layoutPath, 'utf-8');
      expect(original).toContain(`tbd_format: ${CURRENT_FORMAT}`);

      // A layout behind the config (downgraded to f03 here) is the normal
      // mid-migration state, not a mismatch.
      await writeFile(
        layoutPath,
        original.replace(`tbd_format: ${CURRENT_FORMAT}`, 'tbd_format: f03'),
      );

      // Plain doctor reports a pending migration: a warning (exit 0, so CI on
      // un-migrated repos is not broken), fixable.
      const diagnose = runTbd(dir, ['doctor']);
      expect(diagnose.status).toBe(0);
      expect(diagnose.stdout + diagnose.stderr).toMatch(/Common-dir layout/i);
      expect(diagnose.stdout + diagnose.stderr).toMatch(/migration pending|doctor --fix/i);

      // doctor --fix applies the migration; layout is re-stamped to current.
      const fix = runTbd(dir, ['doctor', '--fix']);
      expect(fix.status).toBe(0);
      expect(await readFile(layoutPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });

    it('does not false-positive on a healthy older repo; --fix fully migrates (never half)', async () => {
      // Downgrade BOTH config and layout to f04: a consistent pre-migration
      // repo, exactly what an f07 client sees before the first write.
      const configPath = join(dir, '.tbd', 'config.yml');
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      await writeFile(
        configPath,
        (await readFile(configPath, 'utf-8')).replace(
          `tbd_format: ${CURRENT_FORMAT}`,
          'tbd_format: f04',
        ),
      );
      await writeFile(
        layoutPath,
        (await readFile(layoutPath, 'utf-8')).replace(
          `tbd_format: ${CURRENT_FORMAT}`,
          'tbd_format: f04',
        ),
      );

      // Plain doctor must NOT error on a healthy un-migrated repo (was exit 1).
      const diagnose = runTbd(dir, ['doctor']);
      expect(diagnose.status).toBe(0);
      // The config marker on disk is untouched by a read-only doctor run.
      expect(await readFile(configPath, 'utf-8')).toContain('tbd_format: f04');

      // --fix must produce a CONSISTENT f07 repo: BOTH config and layout
      // migrated, never layout-only (which would lock out older clients with
      // nothing to commit).
      const fix = runTbd(dir, ['doctor', '--fix']);
      expect(fix.status).toBe(0);
      expect(await readFile(configPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
      expect(await readFile(layoutPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });

    it('preserves malformed layout bytes when the format fence cannot be recovered', async () => {
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      const malformed = 'this: is: not: valid: yaml: [\n';
      await writeFile(layoutPath, malformed);

      for (const args of [['doctor'], ['doctor', '--fix']]) {
        const result = runTbd(dir, args);
        expect(result.status).toBe(1);
        expect(result.stdout + result.stderr).toContain('Cannot safely repair');
        expect(result.stdout + result.stderr).toContain('Restore a known-good layout.yml backup');
        expect(await readFile(layoutPath, 'utf-8')).toBe(malformed);
      }
    });

    it.each(['sync_storage', 'updated_at'])(
      'repairs invalid %s from an f08 sibling without lowering the f09 fence',
      async (field) => {
        const configPath = join(dir, '.tbd', 'config.yml');
        const oldConfig = await readFile(configPath, 'utf-8');
        expect(oldConfig).toContain('tbd_format: f08');
        await gitIn(dir, 'add', '.tbd/config.yml');
        await gitIn(dir, 'commit', '--allow-empty', '-m', 'record f08 checkout');
        const sibling = join(dir, 'older-checkout');
        await gitIn(dir, 'worktree', 'add', '-b', 'older-checkout', sibling);

        // The main checkout activates this clone; the sibling still has f08 config.
        await writeFile(
          configPath,
          oldConfig
            .replace('tbd_format: f08', 'tbd_format: f09')
            .replace(/^tbd_fallback_version:.*$/m, 'tbd_fallback_version: 0.13.0'),
        );
        const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
        const damaged = (await readFile(layoutPath, 'utf-8'))
          .replace('tbd_format: f08', 'tbd_format: f09')
          .replace(new RegExp(`^${field}:.*$`, 'm'), `${field}: broken`);
        await writeFile(layoutPath, damaged);

        const fix = runTbd(sibling, ['doctor', '--fix']);
        expect(fix.stdout + fix.stderr).toContain('repaired (format f09)');
        const repaired = await readFile(layoutPath, 'utf-8');
        expect(repaired).toContain('tbd_format: f09');
        expect(repaired).not.toContain(`${field}: broken`);
        expect(await readFile(join(sibling, '.tbd', 'config.yml'), 'utf-8')).toBe(oldConfig);
        expect(await readFile(configPath, 'utf-8')).toContain('tbd_format: f09');
      },
    );

    it.each(['f99', 'unknown-format'])(
      'preserves an invalid layout carrying the unsupported marker %s',
      async (format) => {
        const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
        const damaged = (await readFile(layoutPath, 'utf-8'))
          .replace(`tbd_format: ${CURRENT_FORMAT}`, `tbd_format: ${format}`)
          .replace('sync_storage: git-common-dir-v1', 'sync_storage: broken');
        await writeFile(layoutPath, damaged);

        const fix = runTbd(dir, ['doctor', '--fix']);
        expect(fix.status).toBe(1);
        expect(fix.stdout + fix.stderr).toContain('Layout left unchanged');
        expect(await readFile(layoutPath, 'utf-8')).toBe(damaged);
      },
    );

    it('surfaces future-format layout as needing a newer tbd (no fix attempted)', async () => {
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      const original = await readFile(layoutPath, 'utf-8');
      await writeFile(
        layoutPath,
        original.replace(`tbd_format: ${CURRENT_FORMAT}`, 'tbd_format: f99'),
      );

      const fix = runTbd(dir, ['doctor', '--fix']);
      // Future-format markers are ✗ findings: scripts/CI must see exit 1 (tbd-r7rt).
      expect(fix.status).toBe(1);
      const out = fix.stdout + fix.stderr;
      expect(out).toMatch(/newer tbd|f99/i);
      // Layout was not silently rewritten back to f07.
      const layout = await readFile(layoutPath, 'utf-8');
      expect(layout).toContain('tbd_format: f99');
    });

    it('surfaces future-format config as a newer-tbd error in checkConfig', async () => {
      const configPath = join(dir, '.tbd', 'config.yml');
      const original = await readFile(configPath, 'utf-8');
      await writeFile(
        configPath,
        original.replace(`tbd_format: ${CURRENT_FORMAT}`, 'tbd_format: f99'),
      );

      const out = runTbd(dir, ['doctor']);
      // Future-format config is a ✗ finding: exit 1 (tbd-r7rt).
      expect(out.status).toBe(1);
      const combined = out.stdout + out.stderr;
      // checkConfig must distinguish IncompatibleFormatError from generic parse errors.
      expect(combined).toMatch(/newer tbd|f99/i);
      expect(combined).not.toMatch(/Invalid config file/i);
    });
  });

  describe('doctor --fix initializes missing worktree (tbd-nrvj)', () => {
    it('migrates from missing to valid via doctor --fix instead of forcing the user to discover tbd sync', async () => {
      const worktreePath = join(dir, '.git', 'tbd', 'data-sync-worktree');
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');

      // Simulate a checkout where the worktree was never created or has been deleted.
      // Git's worktree registry still tracks it (the prunable case) — pruning takes it
      // back to the missing case which is what fresh f03→f04 transitions look like.
      await rm(worktreePath, { recursive: true, force: true });
      await rm(layoutPath, { force: true });
      await gitIn(dir, 'worktree', 'prune');

      // Without --fix, doctor must not report this as a hard error — it is a fresh
      // state that will resolve on the next mutating command.
      const before = runTbd(dir, ['doctor']);
      expect(before.status).toBe(0);
      expect(before.stdout + before.stderr).toMatch(/not created yet|not initialized/i);

      // With --fix the user is asking us to repair things now. We must initialize the
      // shared worktree and layout instead of saying "ok, run sync later".
      const fix = runTbd(dir, ['doctor', '--fix']);
      expect(fix.status).toBe(0);
      expect(await exists(worktreePath)).toBe(true);
      expect(await exists(layoutPath)).toBe(true);
      const layout = await readFile(layoutPath, 'utf-8');
      expect(layout).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });

    it('serializes concurrent doctor --fix init under the shared data-sync lock (tbd-p6zo)', async () => {
      const worktreePath = join(dir, '.git', 'tbd', 'data-sync-worktree');
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');

      // Reset to the missing-worktree state on disk and in the git registry, exactly
      // as the f03 → f04 transition looks before the first command runs.
      await rm(worktreePath, { recursive: true, force: true });
      await rm(layoutPath, { force: true });
      await gitIn(dir, 'worktree', 'prune');

      // Two concurrent doctor --fix invocations against the same repo race the
      // init/migrate/repair path. Without withSharedDataSyncLock around
      // prepareDataSyncContext, the second runner can clobber the first writer's
      // half-written shared layout (or its worktree registry mutation) and either
      // process can fail. With the lock, the second runner waits on the lockfile,
      // then re-probes inside the lock and either no-ops (ready) or finishes the
      // init/migrate work cleanly. Both processes must exit 0 and the repo state
      // must be exactly one shared worktree + one valid layout.
      //
      // runTbdAsync (vs runTbd) is required here: spawnSync blocks the event loop
      // and would serialize the two calls, defeating the regression test.
      const [first, second] = await Promise.all([
        runTbdAsync(dir, ['doctor', '--fix']),
        runTbdAsync(dir, ['doctor', '--fix']),
      ]);
      expect(first.status).toBe(0);
      expect(second.status).toBe(0);
      expect(await exists(worktreePath)).toBe(true);
      expect(await exists(layoutPath)).toBe(true);
      const layout = await readFile(layoutPath, 'utf-8');
      expect(layout).toContain(`tbd_format: ${CURRENT_FORMAT}`);

      const worktreeList = await gitIn(dir, 'worktree', 'list', '--porcelain');
      const sharedWorktreeLines = worktreeList
        .split('\n')
        .filter((line) => line.startsWith('worktree ') && line.includes('data-sync-worktree'));
      expect(sharedWorktreeLines).toHaveLength(1);
    });
  });

  describe('legacy sync branch initialization', () => {
    it('repairs a registered worktree whose branch predates the data-sync scaffold', async () => {
      const worktreePath = join(dir, '.git', 'tbd', 'data-sync-worktree');
      const dataSyncPath = join(worktreePath, '.tbd', 'data-sync');

      // Reproduce an f06-era repository whose tbd-sync branch exists and is
      // registered, but never contained the f07 data-sync scaffold.
      await gitIn(dir, 'worktree', 'remove', '--force', worktreePath);
      await gitIn(dir, 'branch', '-D', 'tbd-sync');
      await gitIn(dir, 'worktree', 'add', '--orphan', '-b', 'tbd-sync', worktreePath);
      await writeFile(join(worktreePath, 'legacy-marker.txt'), 'preserve me\n');
      await gitIn(worktreePath, 'add', '.');
      await gitIn(worktreePath, 'commit', '-m', 'legacy tbd-sync branch');

      const create = runTbd(dir, ['create', 'Upgrade probe', '--type', 'task']);
      expect(create.status).toBe(0);
      expect(await exists(join(dataSyncPath, 'meta.yml'))).toBe(true);
      expect(await exists(join(dataSyncPath, 'issues'))).toBe(true);
      expect(await readFile(join(worktreePath, 'legacy-marker.txt'), 'utf-8')).toBe(
        'preserve me\n',
      );
    });

    it('recovers a previously populated scaffold instead of resetting it empty', async () => {
      const worktreePath = join(dir, '.git', 'tbd', 'data-sync-worktree');
      const dataSyncPath = join(worktreePath, '.tbd', 'data-sync');
      await gitIn(worktreePath, 'rm', '-r', '.tbd/data-sync');
      await gitIn(worktreePath, 'commit', '-m', 'simulate lost tracker data');

      const create = runTbd(dir, ['create', 'Recovery probe', '--type', 'task']);
      expect(create.status).toBe(0);
      expect(create.stderr).toMatch(/Restored .* tbd-sync data files from Git history/i);
      expect(await exists(join(dataSyncPath, 'meta.yml'))).toBe(true);
      const list = runTbd(dir, ['list', '--json']);
      expect(list.status).toBe(0);
      expect(list.stdout).toContain('Seed');
      expect(list.stdout).toContain('Recovery probe');
      expect(await gitIn(worktreePath, 'log', '-1', '--format=%s')).toMatch(
        /Recovery probe|Restore missing tbd-sync data layout/,
      );
    });

    it('finishes an interrupted historical recovery on the next command', async () => {
      const worktreePath = join(dir, '.git', 'tbd', 'data-sync-worktree');
      await gitIn(worktreePath, 'rm', '-r', '.tbd/data-sync');
      await gitIn(worktreePath, 'commit', '-m', 'simulate lost tracker data');
      await gitIn(worktreePath, 'checkout', 'HEAD^', '--', '.tbd/data-sync');

      const create = runTbd(dir, ['create', 'Interrupted recovery probe', '--type', 'task']);
      expect(create.status).toBe(0);
      const list = runTbd(dir, ['list', '--json']);
      expect(list.stdout).toContain('Seed');
      expect(list.stdout).toContain('Interrupted recovery probe');
      expect(await gitIn(worktreePath, 'diff', '--cached', '--name-only')).toBe('');
      expect(await gitIn(worktreePath, 'show', 'HEAD:.tbd/data-sync/meta.yml')).toContain(
        'schema_version: 1',
      );
    });
  });

  describe('sibling-checkout config bump notice (tbd-afjh)', () => {
    it('prints a one-time stderr notice when this checkout migrates .tbd/config.yml to a newer tbd_format', async () => {
      const configPath = join(dir, '.tbd', 'config.yml');
      const original = await readFile(configPath, 'utf-8');
      // The setup is f07; "downgrade" the on-disk format marker so the next mutating
      // command sees a stale per-checkout config and migrates it back in place. This
      // matches a real sibling worktree on a branch that did not yet pick up the
      // main checkout's f03 → f04 commit.
      await writeFile(
        configPath,
        original.replace(`tbd_format: ${CURRENT_FORMAT}`, 'tbd_format: f03'),
      );

      const create = runTbd(dir, ['create', 'sibling-bump probe', '--type', 'task']);
      expect(create.status).toBe(0);
      // The notice goes to stderr so it cannot pollute JSON output on stdout.
      expect(create.stderr).toContain('tbd_format');
      expect(create.stderr).toContain(`→ ${CURRENT_FORMAT}`);
      expect(create.stderr).toMatch(/commit on this branch or merge main/i);
      // The on-disk config is now at f07 — the migration ran.
      const after = await readFile(configPath, 'utf-8');
      expect(after).toContain(`tbd_format: ${CURRENT_FORMAT}`);

      // Second mutating call must NOT re-emit the notice: nothing left to migrate.
      const second = runTbd(dir, ['create', 'sibling-bump probe 2', '--type', 'task']);
      expect(second.status).toBe(0);
      expect(second.stderr).not.toContain('tbd_format');
    });
  });

  describe('f04 → current-format upgrade (in-place config + layout migration)', () => {
    it('upgrades config and layout in place; the loop is revertible and repeatable', async () => {
      const configPath = join(dir, '.tbd', 'config.yml');
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');

      const migrateOnceFromF04 = async (round: number) => {
        // Rewind both files to the genuine pre-upgrade state — exactly what
        // reverting the config bump commit + downgrading (or deleting) the
        // machine-local layout looks like.
        await writeFile(
          configPath,
          (await readFile(configPath, 'utf-8')).replace(
            `tbd_format: ${CURRENT_FORMAT}`,
            'tbd_format: f04',
          ),
        );
        await writeFile(
          layoutPath,
          (await readFile(layoutPath, 'utf-8')).replace(
            `tbd_format: ${CURRENT_FORMAT}`,
            'tbd_format: f04',
          ),
        );

        // A plain data command must succeed (NOT fail with a layout/config
        // mismatch), migrate the config, re-stamp the layout, and emit the
        // one-time migration notice.
        const create = runTbd(dir, ['create', `upgrade probe ${round}`, '--type', 'task']);
        expect(create.status).toBe(0);
        expect(create.stderr).toContain(`f04 → ${CURRENT_FORMAT}`);
        expect(await readFile(configPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
        expect(await readFile(layoutPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
      };

      await migrateOnceFromF04(1);
      // Revert and repeat: migrating from the restored f04 state is idempotent.
      await migrateOnceFromF04(2);

      // Steady state afterwards: no further migration notices.
      const steady = runTbd(dir, ['create', 'steady probe', '--type', 'task']);
      expect(steady.status).toBe(0);
      expect(steady.stderr).not.toContain('tbd_format');
    });

    it('read commands upgrade an older layout under the lock, preserving created_at', async () => {
      // Config already f07 (e.g. a teammate committed the bump) but this
      // machine's layout is still f04: a read must auto-upgrade, not error.
      // This is also the setup-path crash window (setup writes config before
      // the layout).
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      const before = await readFile(layoutPath, 'utf-8');
      const createdAt = before.split('\n').find((l) => l.startsWith('created_at:'));
      await writeFile(
        layoutPath,
        before.replace(`tbd_format: ${CURRENT_FORMAT}`, 'tbd_format: f04'),
      );

      const list = runTbd(dir, ['list', '--json']);
      expect(list.status).toBe(0);
      const after = await readFile(layoutPath, 'utf-8');
      expect(after).toContain(`tbd_format: ${CURRENT_FORMAT}`);
      expect(after).toContain(createdAt);
    });

    it('completes an interrupted upgrade (layout already current, config still f04)', async () => {
      // The data-command crash window: ensureSharedDataSyncLayout re-stamps the
      // layout BEFORE writeConfig persists the config. A crash there leaves
      // layout f07 + config f04; the next command must finish the migration,
      // not error on the mismatch.
      const configPath = join(dir, '.tbd', 'config.yml');
      await writeFile(
        configPath,
        (await readFile(configPath, 'utf-8')).replace(
          `tbd_format: ${CURRENT_FORMAT}`,
          'tbd_format: f04',
        ),
      );
      expect(await readFile(join(dir, '.git', 'tbd', 'layout.yml'), 'utf-8')).toContain(
        `tbd_format: ${CURRENT_FORMAT}`,
      );

      const create = runTbd(dir, ['create', 'resume probe', '--type', 'task']);
      expect(create.status).toBe(0);
      expect(create.stderr).toContain(`f04 → ${CURRENT_FORMAT}`);
      expect(await readFile(configPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });

    it('aborts via the documented recipe: restore config, delete layout.yml', async () => {
      // The tbd-docs "Aborting a Format Upgrade" recipe: git-restore the config
      // (simulated by rewriting the stamp) and delete the machine-local layout.
      const configPath = join(dir, '.tbd', 'config.yml');
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      await writeFile(
        configPath,
        (await readFile(configPath, 'utf-8')).replace(
          `tbd_format: ${CURRENT_FORMAT}`,
          'tbd_format: f04',
        ),
      );
      await rm(layoutPath);

      // The on-disk state is now exactly pre-upgrade: an f04 config and no
      // layout — the state an f04-era client accepts and regenerates from.
      expect(await readFile(configPath, 'utf-8')).toContain('tbd_format: f04');

      // Re-running the upgrade from the aborted state works cleanly: the next
      // command migrates the config and regenerates the layout at f07.
      const list = runTbd(dir, ['list', '--json']);
      expect(list.status).toBe(0);
      expect(await readFile(configPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
      expect(await readFile(layoutPath, 'utf-8')).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });
  });

  describe('read fast-path (H1)', () => {
    it('regenerates a missing layout.yml on first read without writing direct data path', async () => {
      const layoutPath = join(dir, '.git', 'tbd', 'layout.yml');
      const sharedDataSync = join(
        dir,
        '.git',
        'tbd',
        'data-sync-worktree',
        '.tbd',
        'data-sync',
        'issues',
      );
      const directDataSync = join(dir, '.tbd', 'data-sync', 'issues');

      // Simulate a checkout where layout.yml has not been initialized yet.
      await rm(layoutPath);
      expect(await exists(layoutPath)).toBe(false);

      // A read command must regenerate layout.yml under the shared lock.
      const list = runTbd(dir, ['list', '--json']);
      expect(list.status).toBe(0);
      expect(await exists(layoutPath)).toBe(true);
      const layout = await readFile(layoutPath, 'utf-8');
      expect(layout).toContain(`tbd_format: ${CURRENT_FORMAT}`);

      // No direct .tbd/data-sync/ leakage: f04+ must fail closed, not fall back.
      expect(await exists(sharedDataSync)).toBe(true);
      expect(await exists(directDataSync)).toBe(false);
    });
  });

  describe('doctor dependency cycles', () => {
    it('fails on a cycle and still reports it when ids.yml is conflicted', async () => {
      const [first, second] = ['Cycle A', 'Cycle B'].map((title) => {
        const created = runTbd(dir, ['create', title, '--type', 'task', '--json']);
        expect(created.status).toBe(0);
        return (JSON.parse(created.stdout) as { id: string }).id;
      }) as [string, string];
      expect(runTbd(dir, ['dep', 'add', first, second]).status).toBe(0);
      expect(runTbd(dir, ['dep', 'add', second, first]).status).toBe(0);

      const dependenciesFinding = (stdout: string) =>
        (
          JSON.parse(stdout) as {
            healthChecks: { name: string; status: string; message?: string; details?: string[] }[];
          }
        ).healthChecks.find((finding) => finding.name === 'Dependencies');

      const diagnose = runTbd(dir, ['doctor', '--json']);
      expect(diagnose.status).toBe(1);
      const finding = dependenciesFinding(diagnose.stdout);
      expect(finding).toMatchObject({ status: 'error', message: '1 directed cycle(s)' });
      expect([
        [`depends-on cycle: ${first} -> ${second} -> ${first}`],
        [`depends-on cycle: ${second} -> ${first} -> ${second}`],
      ]).toContainEqual(finding?.details);

      // Formatting is best-effort: an unreadable mapping must not hide the cycle.
      const mappingPath = join(
        dir,
        '.git',
        'tbd',
        'data-sync-worktree',
        '.tbd',
        'data-sync',
        'mappings',
        'ids.yml',
      );
      const mapping = await readFile(mappingPath, 'utf-8');
      await writeFile(mappingPath, `<<<<<<< ours\n${mapping}=======\n${mapping}>>>>>>> theirs\n`);

      const conflicted = runTbd(dir, ['doctor', '--json']);
      expect(conflicted.status).toBe(1);
      const conflictedFinding = dependenciesFinding(conflicted.stdout);
      expect(conflictedFinding).toMatchObject({ status: 'error', message: '1 directed cycle(s)' });
      expect(conflictedFinding?.details).toEqual([
        expect.stringMatching(
          /^depends-on cycle: is-[0-9a-z]{26} -> is-[0-9a-z]{26} -> is-[0-9a-z]{26}$/,
        ),
      ]);
    });
  });
});
