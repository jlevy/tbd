/**
 * Release A reads f09 without moving repositories to it (docs/tbd-format-versioning.md).
 * An f09 repository is used as is, and neither ordinary writes nor setup rewrite it to
 * the f08 migration target. Kind is open-valued on read but validated on input.
 * Driven through the built CLI.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let root: string;
let repo: string;

function tbdFails(args: string[]): string {
  try {
    tbd(args);
  } catch (error) {
    const failure = error as { stderr?: string; stdout?: string };
    return `${failure.stderr ?? ''}${failure.stdout ?? ''}`;
  }
  throw new Error(`expected tbd ${args.join(' ')} to fail`);
}
function tbd(args: string[], cwd = repo): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: 'utf-8',
    env: { ...process.env, TBD_AGENT: 'claude-code' },
  }).trim();
}
const configFormat = async () =>
  /^tbd_format: (\S+)$/mu.exec(await readFile(join(repo, '.tbd', 'config.yml'), 'utf-8'))?.[1];
const layoutFormat = async () =>
  /^tbd_format: (\S+)$/mu.exec(
    await readFile(join(repo, '.git', 'tbd', 'layout.yml'), 'utf-8'),
  )?.[1];

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'tbd-f09-'));
  repo = join(root, 'main');
  await mkdir(repo);
  execFileSync('git', ['init', '-q', '.'], { cwd: repo });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo });
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo });
  tbd(['init', '--prefix=nine']);
  expect(await configFormat()).toBe('f08');
  // Stamp f09 the way Release B will: the config, with the layout marker kept equal.
  const configPath = join(repo, '.tbd', 'config.yml');
  const layoutPath = join(repo, '.git', 'tbd', 'layout.yml');
  await writeFile(
    configPath,
    (await readFile(configPath, 'utf-8')).replace('tbd_format: f08', 'tbd_format: f09'),
  );
  await writeFile(
    layoutPath,
    (await readFile(layoutPath, 'utf-8')).replace('tbd_format: f08', 'tbd_format: f09'),
  );
}, 120_000);

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('an f09 repository under a client whose target is still f08', () => {
  it('opens, writes, and lists', () => {
    const id = (JSON.parse(tbd(['create', 'Works on f09', '--json'])) as { id: string }).id;
    const listed = JSON.parse(tbd(['list', '--json'])) as { id: string }[];
    expect(listed.map((issue) => issue.id)).toContain(id);
  });

  it.each(['init', 'setup'])('preserves an existing clone on fresh %s', (command) => {
    const sibling = join(root, 'sibling-' + command);
    execFileSync('git', ['worktree', 'add', '--detach', sibling, 'HEAD'], { cwd: repo });
    tbd(
      command === 'setup' ? ['setup', '--auto', '--prefix=nine'] : ['init', '--prefix=nine'],
      sibling,
    );
    expect(tbd(['config', 'get', 'tbd_format'], sibling)).toBe('f09');
    expect(tbd(['config', 'get', 'tbd_fallback_version'], sibling)).toBe('0.13.0');
    expect(tbd(['config', 'get', 'tbd_format', '--effective'])).toBe('f09');
  });

  it('is never migrated down by setup', async () => {
    tbd(['setup', '--auto']);
    expect(await configFormat()).toBe('f09');
    expect(await layoutFormat()).toBe('f09');
  });

  it('gets a fallback pin from setup that reads f09, so doctor stops warning', () => {
    // Init pinned the built-in, pre-f09 release; the earlier setup ran on the f09 stamp.
    const doctor = JSON.parse(tbd(['doctor', '--json'])) as {
      healthChecks: { name: string; status: string; message?: string }[];
    };
    expect(doctor.healthChecks.find((check) => check.name === 'Launcher fallback')).toEqual({
      name: 'Launcher fallback',
      status: 'ok',
    });
  });

  it('serves a branch whose config predates the stamp, without lowering the clone', async () => {
    // One layout per clone, one config per branch: an older branch still says f08.
    const configPath = join(repo, '.tbd', 'config.yml');
    const stamped = await readFile(configPath, 'utf-8');
    await writeFile(
      configPath,
      stamped
        .replace('tbd_format: f09', 'tbd_format: f08')
        .replace(/^tbd_fallback_version:.*$/mu, 'tbd_fallback_version: 0.11.0'),
    );
    try {
      expect(JSON.parse(tbd(['list', '--json']))).toEqual(expect.any(Array));
      expect(tbd(['config', 'get', 'tbd_format', '--effective'])).toBe('f09');
      expect(tbd(['doctor', '--json'])).toContain('cannot read format f09');
      tbd(['setup', '--auto']);
      expect(await readFile(configPath, 'utf8')).toMatch(/^tbd_fallback_version: 0\.13\.0$/mu);
      tbd(['doctor', '--fix']);
      expect(await configFormat()).toBe('f08');
      expect(await layoutFormat()).toBe('f09');
    } finally {
      await writeFile(configPath, stamped);
    }
  });
});

describe('kind is open on read and validated on input', () => {
  it('refuses a typed kind outside the registry, so a typo cannot mint one', () => {
    expect(tbdFails(['create', 'Typo', '--type', 'featrue'])).toContain('Invalid type: featrue');
  });

  it('lists, filters, and counts a kind written outside the CLI', async () => {
    const id = (JSON.parse(tbd(['create', 'Will be a question', '--json'])) as { id: string }).id;
    const issues = join(repo, '.git', 'tbd', 'data-sync-worktree', '.tbd', 'data-sync', 'issues');
    for (const name of await readdir(issues)) {
      const path = join(issues, name);
      const text = await readFile(path, 'utf-8');
      if (text.includes('title: Will be a question')) {
        await writeFile(path, text.replace('kind: task', 'kind: question'));
      }
    }
    const filtered = JSON.parse(tbd(['list', '--type', 'question', '--json'])) as {
      id: string;
      kind: string;
    }[];
    expect(filtered).toEqual([expect.objectContaining({ id, kind: 'question' })]);
    expect(tbd(['stats'])).toMatch(/^ {2}question +1 +0 +1$/mu);
    // `tbd ready --type` filters as `tbd list --type` does; the web board prints it.
    const ready = JSON.parse(tbd(['ready', '--type', 'question', '--json'])) as { id: string }[];
    expect(ready.map((issue) => issue.id)).toEqual([id]);
  });

  it('reports a format refusal from tbd ready rather than a missing store', async () => {
    const configPath = join(repo, '.tbd', 'config.yml');
    const stamped = await readFile(configPath, 'utf-8');
    await writeFile(configPath, stamped.replace('tbd_format: f09', 'tbd_format: f99'));
    try {
      const output = tbdFails(['ready']);
      expect(output).toContain('requires a newer version of tbd');
      expect(output).not.toContain('No issue store found');
    } finally {
      await writeFile(configPath, stamped);
    }
  });
});
