/** Explicit f09 activation fences the clone before publishing tracked config. */

import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configCommand } from '../src/cli/commands/config.js';
import * as configFiles from '../src/file/config.js';
import * as layouts from '../src/file/common-dir-layout.js';
import { resolveSharedTbdPaths } from '../src/lib/paths.js';
import { FORMAT_HISTORY } from '../src/lib/tbd-format.js';
import { subprocessTestTimeout } from './test-helpers.js';

vi.setConfig({ testTimeout: subprocessTestTimeout(), hookTimeout: subprocessTestTimeout() });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
const MINIMUM = FORMAT_HISTORY.f09.introduced;
let repo: string;

function git(args: string[], cwd = repo): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function tbd(args: string[]): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, TBD_AGENT: 'claude-code', NO_COLOR: '1', FORCE_COLOR: '0' },
  }).trim();
}

function tbdFails(args: string[]): string {
  try {
    tbd(args);
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    return `${failure.stdout ?? ''}${failure.stderr ?? ''}`;
  }
  throw new Error(`Expected tbd ${args.join(' ')} to fail`);
}

async function snapshot(directory: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const visit = async (relative: string): Promise<void> => {
    for (const entry of await readdir(join(directory, relative), { withFileTypes: true })) {
      const path = join(relative, entry.name);
      if (entry.isDirectory()) {
        files[path] = '<directory>';
        await visit(path);
      } else {
        files[path] = (await readFile(join(directory, path))).toString('base64');
      }
    }
  };
  await visit('');
  return files;
}

async function configAndLayoutBytes(): Promise<string[]> {
  const paths = await resolveSharedTbdPaths(repo);
  return Promise.all([
    readFile(join(repo, '.tbd', 'config.yml'), 'utf8'),
    readFile(paths.sharedLayoutPath, 'utf8'),
  ]);
}

function commandInProcess(): Command {
  vi.spyOn(process, 'cwd').mockReturnValue(repo);
  return new Command('tbd').exitOverride().addCommand(configCommand);
}

beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-format-activation-'));
  git(['init', '-q', '--initial-branch=main']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);
  git(['config', 'commit.gpgsign', 'false']);
  git(['commit', '-q', '--allow-empty', '-m', 'init']);
  tbd(['init', '--prefix=act']);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(repo, { recursive: true, force: true });
});

describe('explicit f09 activation', () => {
  it('keeps a fresh repository on f08 until activation and preserves bead bytes and Git heads', async () => {
    expect((await configFiles.readConfig(repo)).tbd_format).toBe('f08');
    tbd(['create', 'Existing task']);
    expect(tbdFails(['create', 'New decision', '--type=decision'])).toContain(
      'tbd config activate-format f09',
    );
    const initial = await configFiles.readConfig(repo);
    await configFiles.writeConfig(repo, {
      ...initial,
      tbd_fallback_version: '0.12.1',
      future_config: { opaque: ['keep', { native: true }] },
    });
    const before = await configFiles.readConfig(repo);
    const paths = await resolveSharedTbdPaths(repo);
    const data = await snapshot(paths.sharedDataSyncDir);
    const mainHead = git(['rev-parse', 'HEAD']);
    const syncHead = git(['rev-parse', 'HEAD'], paths.sharedWorktreePath);
    const layoutBefore = await layouts.readCommonDirLayout(paths.sharedLayoutPath);

    const output = tbd(['config', 'activate-format', 'f09']);
    expect(output).toContain(`Minimum compatible CLI: get-tbd ${MINIMUM}`);
    expect(output).toContain('Upgrade people, agents, and CI');
    expect(output).toContain('Commit and share .tbd/config.yml');
    expect(output).toContain('at least 14 days old');
    expect(await configFiles.readConfig(repo)).toEqual({
      ...before,
      tbd_format: 'f09',
      tbd_fallback_version: MINIMUM,
    });
    expect(await layouts.readCommonDirLayout(paths.sharedLayoutPath)).toMatchObject({
      tbd_format: 'f09',
      created_at: layoutBefore?.created_at,
    });
    expect(await snapshot(paths.sharedDataSyncDir)).toEqual(data);
    expect(git(['rev-parse', 'HEAD'])).toBe(mainHead);
    expect(git(['rev-parse', 'HEAD'], paths.sharedWorktreePath)).toBe(syncHead);

    for (const kind of ['decision', 'review', 'handoff']) {
      const created = JSON.parse(tbd(['create', `A ${kind}`, `--type=${kind}`, '--json'])) as {
        id: string;
      };
      const issue = JSON.parse(tbd(['show', created.id, '--json'])) as { kind: string };
      expect(issue.kind).toBe(kind);
    }
  });

  it('validates dry runs without creating a layout, lock, epoch, or config diff', async () => {
    const paths = await resolveSharedTbdPaths(repo);
    await rm(paths.sharedLayoutPath);
    const local = await snapshot(join(repo, '.tbd'));
    const shared = await snapshot(paths.sharedTbdDir);
    const output = JSON.parse(tbd(['config', 'activate-format', 'f09', '--dry-run', '--json'])) as {
      dryRun: boolean;
      minimumVersion: string;
      changed: boolean;
    };
    expect(output).toMatchObject({ dryRun: true, minimumVersion: MINIMUM, changed: true });
    expect(await snapshot(join(repo, '.tbd'))).toEqual(local);
    expect(await snapshot(paths.sharedTbdDir)).toEqual(shared);
  });

  it('is idempotent and retains an existing compatible fallback', async () => {
    const config = await configFiles.readConfig(repo);
    await configFiles.writeConfig(repo, { ...config, tbd_fallback_version: '0.13.5' });
    tbd(['config', 'activate-format', 'f09']);
    expect((await configFiles.readConfig(repo)).tbd_fallback_version).toBe('0.13.5');
    const before = await configAndLayoutBytes();
    const output = JSON.parse(tbd(['config', 'activate-format', 'f09', '--json'])) as {
      changed: boolean;
      fallbackVersion: string;
    };
    expect(output).toMatchObject({ changed: false, fallbackVersion: '0.13.5' });
    expect(await configAndLayoutBytes()).toEqual(before);
  });

  it.each([undefined, 'not-an-exact-version', '0.13.0-rc.1'])(
    'repairs a fallback that cannot be shown to read f09 (%s)',
    async (pin) => {
      const config = await configFiles.readConfig(repo);
      await configFiles.writeConfig(repo, { ...config, tbd_fallback_version: pin });
      tbd(['config', 'activate-format', 'f09']);
      expect((await configFiles.readConfig(repo)).tbd_fallback_version).toBe(MINIMUM);
    },
  );

  it('writes the clone fence before config and finishes an interrupted activation', async () => {
    const paths = await resolveSharedTbdPaths(repo);
    const original = await readFile(join(repo, '.tbd', 'config.yml'), 'utf8');
    const program = commandInProcess();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const write = vi.spyOn(configFiles, 'writeConfig').mockImplementationOnce(async () => {
      expect((await layouts.readCommonDirLayout(paths.sharedLayoutPath))?.tbd_format).toBe('f09');
      throw new Error('Simulated config write failure');
    });
    await expect(
      program.parseAsync(['node', 'tbd', 'config', 'activate-format', 'f09']),
    ).rejects.toThrow('Simulated config write failure');
    expect(await readFile(join(repo, '.tbd', 'config.yml'), 'utf8')).toBe(original);
    expect((await layouts.readCommonDirLayout(paths.sharedLayoutPath))?.tbd_format).toBe('f09');
    write.mockRestore();

    expect(tbdFails(['create', 'Still fenced', '--type=handoff'])).toContain('on f08');
    tbd(['config', 'activate-format', 'f09']);
    expect((await configFiles.readConfig(repo)).tbd_format).toBe('f09');
  });

  it('keeps an older branch author-fenced until its config is explicitly activated', async () => {
    const oldConfig = await readFile(join(repo, '.tbd', 'config.yml'), 'utf8');
    tbd(['config', 'activate-format', 'f09']);
    tbd(['create', 'Shared review', '--type=review']);
    await writeFile(join(repo, '.tbd', 'config.yml'), oldConfig);
    expect(tbd(['config', 'get', 'tbd_format'])).toBe('f08');
    expect(tbd(['config', 'get', 'tbd_format', '--effective'])).toBe('f09');
    expect(tbd(['list', '--json'])).toContain('Shared review');
    expect(tbdFails(['create', 'Fenced review', '--type=review'])).toContain('on f08');
    tbd(['config', 'activate-format', 'f09']);
    expect(tbd(['create', 'Activated review', '--type=review'])).toContain('Created');
  });

  it('repairs an f08 layout after a tracked f09 config arrives', async () => {
    const paths = await resolveSharedTbdPaths(repo);
    const oldLayout = await readFile(paths.sharedLayoutPath, 'utf8');
    tbd(['config', 'activate-format', 'f09']);
    const config = await readFile(join(repo, '.tbd', 'config.yml'), 'utf8');
    await writeFile(paths.sharedLayoutPath, oldLayout);
    tbd(['config', 'activate-format', 'f09']);
    expect(await readFile(join(repo, '.tbd', 'config.yml'), 'utf8')).toBe(config);
    expect((await layouts.readCommonDirLayout(paths.sharedLayoutPath))?.tbd_format).toBe('f09');
  });

  it.each(['f08', 'f10', 'f99', 'latest'])('refuses unsupported target %s', async (target) => {
    const before = await configAndLayoutBytes();
    expect(tbdFails(['config', 'activate-format', target])).toContain('Only f09 can be activated');
    expect(await configAndLayoutBytes()).toEqual(before);
  });

  it('requires ordinary setup before activating an older config, including dry runs', async () => {
    const config = await configFiles.readConfig(repo);
    await configFiles.writeConfig(repo, { ...config, tbd_format: 'f07' });
    const before = await configAndLayoutBytes();
    for (const flags of [[], ['--dry-run']]) {
      expect(tbdFails(['config', 'activate-format', 'f09', ...flags])).toContain(
        'Run `tbd setup --auto` first',
      );
    }
    expect(await configAndLayoutBytes()).toEqual(before);
  });

  it.each(['format', 'storage', 'syntax'])(
    'refuses invalid layout %s without publishing config',
    async (invalid) => {
      const paths = await resolveSharedTbdPaths(repo);
      const layout = await readFile(paths.sharedLayoutPath, 'utf8');
      await writeFile(
        paths.sharedLayoutPath,
        invalid === 'syntax'
          ? 'invalid: [\n'
          : invalid === 'format'
            ? layout.replace('tbd_format: f08', 'tbd_format: f99')
            : layout.replace('sync_storage: git-common-dir-v1', 'sync_storage: unsupported'),
      );
      const before = await configAndLayoutBytes();
      for (const flags of [[], ['--dry-run']]) {
        const error = tbdFails(['config', 'activate-format', 'f09', ...flags]);
        expect(error).toMatch(/layout|Common-dir/u);
      }
      expect(await configAndLayoutBytes()).toEqual(before);
    },
  );

  it('keeps future-config upgrade errors visible in show, get, and the effective probe', async () => {
    const configPath = join(repo, '.tbd', 'config.yml');
    await writeFile(
      configPath,
      (await readFile(configPath, 'utf8')).replace('tbd_format: f08', 'tbd_format: f99'),
    );
    for (const args of [['show'], ['get', 'tbd_format'], ['get', 'tbd_format', '--effective']]) {
      const error = tbdFails(['config', ...args]);
      expect(error).toContain('requires a newer version of tbd');
      expect(error).not.toContain('No configuration found');
    }
  });

  it.each(['tbd_format', 'tbd_format.nested', 'tbd_fallback_version'])(
    'blocks generic writes to %s, including dry runs',
    async (key) => {
      const before = await configAndLayoutBytes();
      for (const flags of [[], ['--dry-run']]) {
        expect(tbdFails(['config', 'set', key, 'f09', ...flags])).toContain(
          'managed by setup and format activation',
        );
      }
      expect(await configAndLayoutBytes()).toEqual(before);
    },
  );

  it('rereads ordinary config edits after taking the activation lock', async () => {
    const program = commandInProcess();
    const originalLock = layouts.withSharedDataSyncLock;
    const paths = await resolveSharedTbdPaths(repo);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(layouts, 'withSharedDataSyncLock').mockImplementationOnce(
      async <T>(root: string, callback: () => Promise<T>): Promise<T> => {
        // Model activation finishing while config set is waiting to acquire the lock.
        const config = await configFiles.readConfig(root);
        const activated = { ...config, tbd_format: 'f09', tbd_fallback_version: MINIMUM };
        await layouts.writeCommonDirLayout(paths, activated);
        await configFiles.writeConfig(root, activated);
        return originalLock(root, callback);
      },
    );
    await program.parseAsync(['node', 'tbd', 'config', 'set', 'settings.auto_sync', 'true']);
    expect(await configFiles.readConfig(repo)).toMatchObject({
      tbd_format: 'f09',
      tbd_fallback_version: MINIMUM,
      settings: { auto_sync: true },
    });
  });
});
