/**
 * End-to-end integration tests verifying configurable issue body limits across
 * external tracker sync (`createBead`, `writeBead`) and `tbd integration link --take remote`.
 */

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { loadIdMapping } from '../src/file/id-mapping.js';
import { LinearMockServer } from './helpers/linear-mock-server.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));

describe('external tracker body limits (A1 and B3)', () => {
  let dir: string;
  let server: LinearMockServer;

  async function tbd(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
    try {
      const { stdout, stderr } = await run(process.execPath, [BIN, ...args], {
        cwd: dir,
        env: {
          ...process.env,
          FORCE_COLOR: '0',
          NO_COLOR: '1',
          TBD_AGENT: 'test',
          LINEAR_API_KEY: 'lin_api_test',
          LINEAR_API_URL: server.endpoint,
        },
      });
      return { code: 0, stdout, stderr };
    } catch (error) {
      const failed = error as { code?: number; stdout?: string; stderr?: string };
      return {
        code: failed.code ?? 1,
        stdout: failed.stdout ?? '',
        stderr: failed.stderr ?? '',
      };
    }
  }

  async function dataSyncDir(): Promise<string> {
    const { stdout } = await run(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: dir },
    );
    return join(stdout.trim(), 'tbd', 'data-sync-worktree', '.tbd', 'data-sync');
  }

  beforeAll(async () => {
    server = new LinearMockServer();
    await server.start();
    dir = await mkdtemp(join(tmpdir(), 'tbd-integration-body-limits-'));
    await run('git', ['init', '-q', '--initial-branch=main', '.'], { cwd: dir });
    await run('git', ['config', 'user.email', 't@e.com'], { cwd: dir });
    await run('git', ['config', 'user.name', 'T'], { cwd: dir });
    await run('git', ['config', 'commit.gpgsign', 'false'], { cwd: dir });
    await run('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir });
    expect((await tbd(['init', '--prefix=ibl'])).code).toBe(0);
    const configPath = join(dir, '.tbd', 'config.yml');
    await writeFile(
      configPath,
      `${await readFile(configPath, 'utf8')}\nintegrations:\n  linear:\n    enabled: true\n    team_key: FIN\n    policy: default\n`,
    );
  }, 120_000);

  afterAll(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  });

  it('prevents createBead orphan ID mappings and enforces limits on inbound writeBead edits while allowing grandfathered metadata updates', async () => {
    expect((await tbd(['config', 'set', 'limits.max_body_bytes', '50000'])).code).toBe(0);
    expect((await tbd(['config', 'set', 'limits.body_warn_bytes', '0'])).code).toBe(0);

    const futureTime = new Date(Date.now() + 60_000).toISOString();
    // Candidate 1 fails body limit; Candidate 2 succeeds in the same inbound batch.
    server.addIssue({
      id: '11111111-1111-4111-8111-111111111101',
      identifier: 'FIN-101',
      title: 'Oversized inbound candidate',
      description: 'x'.repeat(60_000),
      updatedAt: futureTime,
    });
    const smallRemote = server.addIssue({
      id: '11111111-1111-4111-8111-111111111102',
      identifier: 'FIN-102',
      title: 'Valid inbound candidate',
      description: 'Small valid body',
      updatedAt: futureTime,
    });

    const firstPull = await tbd([
      'integration',
      'sync',
      '--pull',
      '--external',
      'FIN-101',
      'FIN-102',
    ]);
    expect(`${firstPull.stdout}${firstPull.stderr}`).toContain('limits.max_body_bytes');

    // Candidate 2 imported; Candidate 1 did NOT leak an orphaned ULID -> shortId mapping into ids.yml.
    const syncDir = await dataSyncDir();
    const issueFiles = (await readdir(join(syncDir, 'issues'))).filter((f) => f.endsWith('.md'));
    const mapping = await loadIdMapping(syncDir);
    expect(issueFiles).toHaveLength(1);
    expect(mapping.ulidToShort.size).toBe(issueFiles.length);
    expect(mapping.shortToUlid.size).toBe(issueFiles.length);

    const listed = JSON.parse((await tbd(['list', '--all', '--json'])).stdout) as {
      id: string;
      title: string;
      description?: string;
    }[];
    const imported = listed.find((i) => i.title === 'Valid inbound candidate');
    expect(imported).toBeDefined();

    // Edit linked FIN-102 remotely above limits.max_body_bytes: writeBead must reject it,
    // keep the old local description, and NOT report it as pulled.
    smallRemote.description = 'y'.repeat(60_000);
    smallRemote.updatedAt = new Date(Date.now() + 120_000).toISOString();
    const oversizedEditPull = await tbd(['integration', 'sync', '--pull', '--json']);
    const reports = JSON.parse(oversizedEditPull.stdout) as {
      pulled: string[];
      failures: { beadId: string; error: string }[];
    }[];
    const linearReport = reports[0]!;
    expect(linearReport.pulled).not.toContain(imported!.id);
    expect(
      linearReport.failures.some(
        (f) => f.beadId === imported!.id && f.error.includes('limits.max_body_bytes'),
      ),
    ).toBe(true);

    const afterRejectedPull = JSON.parse((await tbd(['show', imported!.id, '--json'])).stdout) as {
      description?: string;
    };
    expect(afterRejectedPull.description).toBe('Small valid body');

    // Grandfathered linked bead: import a 70 KB description under a 100 KB cap, then lower to 50 KB
    // and pull a remote title update while description stays untouched -> must succeed.
    expect((await tbd(['config', 'set', 'limits.max_body_bytes', '100000'])).code).toBe(0);
    const grandfatheredRemote = server.addIssue({
      id: '11111111-1111-4111-8111-111111111103',
      identifier: 'FIN-103',
      title: 'Grandfathered remote bead',
      description: 'g'.repeat(70_000),
      updatedAt: new Date(Date.now() + 180_000).toISOString(),
    });
    expect((await tbd(['integration', 'sync', '--pull', '--external', 'FIN-103'])).code).toBe(0);
    // Restore FIN-102 so only FIN-103 changes on the next pull.
    smallRemote.description = 'Small valid body';

    expect((await tbd(['config', 'set', 'limits.max_body_bytes', '50000'])).code).toBe(0);
    grandfatheredRemote.title = 'Grandfathered remote bead (renamed)';
    grandfatheredRemote.updatedAt = new Date(Date.now() + 240_000).toISOString();
    const grandfatheredPull = await tbd(['integration', 'sync', '--pull']);
    expect(grandfatheredPull.code).toBe(0);

    const allAfter = JSON.parse((await tbd(['list', '--all', '--json'])).stdout) as {
      title: string;
      description?: string;
    }[];
    const grandfatheredBead = allAfter.find(
      (b) => b.title === 'Grandfathered remote bead (renamed)',
    );
    expect(grandfatheredBead).toBeDefined();
    expect(grandfatheredBead!.description).toHaveLength(70_000);
  });

  it('enforces limits.max_body_bytes and emits soft warnings on tbd integration link --take remote', async () => {
    expect((await tbd(['config', 'set', 'limits.max_body_bytes', '50000'])).code).toBe(0);
    expect((await tbd(['config', 'set', 'limits.body_warn_bytes', '10000'])).code).toBe(0);

    const localBead = JSON.parse(
      (await tbd(['create', 'Local bead to link', '--description', 'Local body', '--json'])).stdout,
    ) as { id: string };

    server.addIssue({
      id: '11111111-1111-4111-8111-111111111104',
      identifier: 'FIN-104',
      title: 'Oversized remote for link',
      description: 'z'.repeat(60_000),
      updatedAt: new Date(Date.now() + 300_000).toISOString(),
    });
    const overLink = await tbd([
      'integration',
      'link',
      localBead.id,
      'FIN-104',
      '--take',
      'remote',
    ]);
    expect(overLink.code).toBe(2);
    expect(overLink.stderr).toContain('limits.max_body_bytes');

    // Local bead remains unchanged and unlinked.
    const untouched = JSON.parse((await tbd(['show', localBead.id, '--json'])).stdout) as {
      description?: string;
      extensions?: Record<string, unknown>;
    };
    expect(untouched.description).toBe('Local body');
    expect(untouched.extensions?.linear).toBeUndefined();

    // Remote description between warn (10 KB) and max (50 KB) succeeds with stderr warning.
    server.addIssue({
      id: '11111111-1111-4111-8111-111111111105',
      identifier: 'FIN-105',
      title: 'Warned remote for link',
      description: 'w'.repeat(20_000),
      updatedAt: new Date(Date.now() + 360_000).toISOString(),
    });
    const warnLink = await tbd([
      'integration',
      'link',
      localBead.id,
      'FIN-105',
      '--take',
      'remote',
    ]);
    expect(warnLink.code).toBe(0);
    expect(warnLink.stderr).toContain('soft warning threshold');

    const linked = JSON.parse((await tbd(['show', localBead.id, '--json'])).stdout) as {
      description?: string;
    };
    expect(linked.description).toHaveLength(20_000);
  });
});
