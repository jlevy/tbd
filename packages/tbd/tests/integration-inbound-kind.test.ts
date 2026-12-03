/**
 * An inbound tracker import honors the repository's format for its configured kind.
 *
 * Config accepts any `inbound.as_kind` (kind is open-valued from f09), but an f08
 * repository is read by clients that silently drop a bead whose kind they do not know,
 * so the import refuses to write one there, as `tbd create --type` does.
 * Driven through the built CLI against the mock Linear server.
 */

import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { LinearMockServer } from './helpers/linear-mock-server.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let dir: string;
let server: LinearMockServer;

async function tbd(args: string[]): Promise<{ code: number; out: string }> {
  try {
    const { stdout, stderr } = await run(process.execPath, [BIN, ...args], {
      cwd: dir,
      env: {
        ...process.env,
        TBD_AGENT: 'test',
        LINEAR_API_KEY: 'lin_api_test',
        LINEAR_API_URL: server.endpoint,
      },
    });
    return { code: 0, out: `${stdout}${stderr}` };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? 1, out: `${failed.stdout ?? ''}${failed.stderr ?? ''}` };
  }
}

beforeAll(async () => {
  server = new LinearMockServer();
  await server.start();
  dir = await mkdtemp(join(tmpdir(), 'tbd-inbound-kind-'));
  await run('git', ['init', '-q', '--initial-branch=main', '.'], { cwd: dir });
  await run('git', ['config', 'user.email', 't@e.com'], { cwd: dir });
  await run('git', ['config', 'user.name', 'T'], { cwd: dir });
  await run('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir });
  expect((await tbd(['init', '--prefix=ink'])).code).toBe(0);
  const configPath = join(dir, '.tbd', 'config.yml');
  await writeFile(
    configPath,
    `${await readFile(configPath, 'utf8')}\nintegrations:\n  linear:\n    enabled: true\n    team_key: FIN\n    policy:\n      inbound:\n        as_kind: question\n`,
  );
}, 120_000);

afterAll(async () => {
  await server.stop();
  await rm(dir, { recursive: true, force: true });
});

it('refuses to persist an integration kind released f08 clients cannot parse', async () => {
  const file = join(dir, '.tbd', 'config.yml');
  const original = await readFile(file, 'utf8');
  const update = await tbd([
    'config',
    'set',
    'integrations.linear.policy.inbound.as_kind',
    'other',
  ]);
  expect(update.code).not.toBe(0);
  expect(update.out).toContain("Kind 'other' needs repository format f09");
  expect(await readFile(file, 'utf8')).toBe(original);
});

it('refuses to import a kind an f08 repository cannot hold', async () => {
  server.addIssue({
    id: '12345678-1234-4abc-8def-123456789077',
    identifier: 'FIN-77',
    title: 'Would be a question',
    updatedAt: new Date(Date.now() + 60_000).toISOString(),
  });
  const sync = await tbd(['integration', 'sync', '--pull', '--external', 'FIN-77']);
  expect(sync.out).toContain("Kind 'question' needs repository format f09");
  const listed = JSON.parse((await tbd(['list', '--all', '--json'])).out) as { title: string }[];
  expect(listed.map((row) => row.title)).not.toContain('Would be a question');
});
