/** Import must expose persistence failures and leave successfully written rows retryable. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Command } from 'commander';
import { readFile, rm } from 'node:fs/promises';
import { writeFile as writeAtomically } from 'atomically';

vi.mock('node:fs/promises', async (original) => ({
  ...(await original<typeof import('node:fs/promises')>()),
  readFile: vi.fn(),
  rm: vi.fn(),
}));
vi.mock('atomically', () => ({ writeFile: vi.fn() }));
vi.mock('../src/file/storage.js', async (original) => ({
  ...(await original<typeof import('../src/file/storage.js')>()),
  listIssues: vi.fn(),
  writeIssue: vi.fn(),
}));
vi.mock('../src/file/id-mapping.js', async (original) => ({
  ...(await original<typeof import('../src/file/id-mapping.js')>()),
  loadIdMapping: vi.fn(),
  saveIdMapping: vi.fn(),
}));
vi.mock('../src/file/config.js', async (original) => ({
  ...(await original<typeof import('../src/file/config.js')>()),
  readConfig: vi.fn(),
  writeConfig: vi.fn(),
}));
vi.mock('../src/cli/lib/errors.js', async (original) => ({
  ...(await original<typeof import('../src/cli/lib/errors.js')>()),
  requireInit: vi.fn(async () => '/repo'),
}));
vi.mock('../src/cli/lib/data-context.js', async (original) => ({
  ...(await original<typeof import('../src/cli/lib/data-context.js')>()),
  withDataSyncContext: vi.fn(
    async (
      _root: string,
      _options: unknown,
      operation: (ctx: {
        dataSyncDir: string;
        config: { tbd_format: string };
        sharedPaths: { sharedTbdDir: string };
      }) => Promise<void>,
    ) =>
      operation({
        dataSyncDir: '/data',
        config: { tbd_format: 'f08' },
        sharedPaths: { sharedTbdDir: '/shared' },
      }),
  ),
}));

import { runImport } from '../src/cli/commands/import.js';
import { listIssues, writeIssue } from '../src/file/storage.js';
import { loadIdMapping, saveIdMapping, type IdMapping } from '../src/file/id-mapping.js';
import { readConfig, writeConfig } from '../src/file/config.js';
import { extractUlidFromInternalId } from '../src/lib/ids.js';
import { ConfigSchema } from '../src/lib/schemas.js';
import type { Issue } from '../src/lib/types.js';

const rows = ['src-0001', 'src-0002'].map((id) => ({
  id,
  title: id,
  status: 'open',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  dependencies: id === 'src-0001' ? [{ type: 'blocks', target: 'src-0002' }] : [],
}));
const run = () => runImport(new Command(), '/incoming.jsonl', {});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  let reservations: string | undefined;
  vi.mocked(readFile)
    .mockReset()
    .mockImplementation(async (path) => {
      if (String(path).endsWith('beads-import-pending.json')) {
        if (reservations === undefined) {
          throw Object.assign(new Error('Reservations do not exist'), { code: 'ENOENT' });
        }
        return reservations;
      }
      // JSONL allows a leading UTF-8 BOM.
      return Buffer.from('\uFEFF' + rows.map((row) => JSON.stringify(row)).join('\n'));
    });
  vi.mocked(writeAtomically)
    .mockReset()
    .mockImplementation(async (_path, contents) => {
      reservations = String(contents);
    });
  vi.mocked(rm)
    .mockReset()
    .mockImplementation(async () => {
      reservations = undefined;
    });
  vi.mocked(listIssues).mockReset().mockResolvedValue([]);
  let mapping: IdMapping = { shortToUlid: new Map(), ulidToShort: new Map() };
  vi.mocked(loadIdMapping)
    .mockReset()
    .mockImplementation(async () => ({
      shortToUlid: new Map(mapping.shortToUlid),
      ulidToShort: new Map(mapping.ulidToShort),
    }));
  vi.mocked(saveIdMapping)
    .mockReset()
    .mockImplementation(async (_dir, next) => {
      mapping = next;
    });
  vi.mocked(readConfig)
    .mockReset()
    .mockResolvedValue(
      ConfigSchema.parse({
        tbd_format: 'f08',
        tbd_version: '0.12.1',
        display: { id_prefix: 'old' },
      }),
    );
  vi.mocked(writeIssue).mockReset().mockResolvedValue(undefined);
  vi.mocked(writeConfig).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('import persistence failures', () => {
  it('propagates graph read failures without saving mappings, records, or prefix', async () => {
    vi.mocked(listIssues).mockRejectedValue(new Error('EIO reading existing issue'));
    await expect(run()).rejects.toThrow('EIO reading existing issue');
    expect(writeAtomically).not.toHaveBeenCalled();
    expect(saveIdMapping).not.toHaveBeenCalled();
    expect(writeIssue).not.toHaveBeenCalled();
    expect(writeConfig).not.toHaveBeenCalled();
  });

  it('stops before records or prefix when identity persistence fails', async () => {
    vi.mocked(saveIdMapping).mockRejectedValue(new Error('EACCES writing mappings'));
    await expect(run()).rejects.toThrow('EACCES writing mappings');
    expect(writeIssue).not.toHaveBeenCalled();
    expect(writeConfig).not.toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('Import complete'));
  });

  it('reports a partial write honestly and retries without duplicating the successful row', async () => {
    const stored: Issue[] = [];
    vi.mocked(writeIssue)
      .mockImplementationOnce(async (_dir, issue) => {
        stored.push(issue);
      })
      .mockRejectedValueOnce(new Error('EACCES writing issue'));
    await expect(run()).rejects.toThrow('1 issue(s) written before failure');
    expect(stored).toHaveLength(1);
    expect(writeConfig).not.toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('Import complete'));
    const firstId = stored[0]!.id;

    vi.mocked(listIssues).mockResolvedValue(stored);
    vi.mocked(writeIssue).mockImplementation(async (_dir, issue) => {
      stored.push(issue);
    });
    await run();
    expect(stored).toHaveLength(2);
    expect(stored[0]!.id).toBe(firstId);
    expect(stored[0]!.dependencies).toEqual([{ type: 'blocks', target: stored[1]!.id }]);
    expect((await loadIdMapping('/data')).shortToUlid).toEqual(
      new Map(
        stored.map((issue, index) => [
          rows[index]!.id.slice(4),
          extractUlidFromInternalId(issue.id),
        ]),
      ),
    );
    expect(rm).toHaveBeenCalledWith(expect.stringContaining('beads-import-pending.json'), {
      force: true,
    });
    expect(
      stored.map((issue) => (issue.extensions?.beads as { original_id: string }).original_id),
    ).toEqual(['src-0001', 'src-0002']);
    expect(writeConfig).toHaveBeenCalledOnce();
  });

  it('does not report success when the required prefix update fails', async () => {
    vi.mocked(writeConfig).mockRejectedValue(new Error('EACCES writing config'));
    await expect(run()).rejects.toThrow('EACCES writing config');
    expect(writeIssue).toHaveBeenCalledTimes(2);
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('Import complete'));
  });
});
