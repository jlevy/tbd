/** Import must expose persistence failures and leave successfully written rows retryable. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Command } from 'commander';
import { readFile, rm } from 'node:fs/promises';
import { writeFile as writeAtomically } from 'atomically';
import type * as fsPromises from 'node:fs/promises';
import type * as storageModule from '../src/file/storage.js';
import type * as idMappingModule from '../src/file/id-mapping.js';
import type * as configModule from '../src/file/config.js';
import type * as errorsModule from '../src/cli/lib/errors.js';
import type * as dataContextModule from '../src/cli/lib/data-context.js';

vi.mock('node:fs/promises', async (original) => ({
  ...(await original<typeof fsPromises>()),
  readFile: vi.fn(),
  rm: vi.fn(),
}));
vi.mock('atomically', () => ({ writeFile: vi.fn() }));
vi.mock('../src/file/storage.js', async (original) => ({
  ...(await original<typeof storageModule>()),
  listIssues: vi.fn(),
  writeIssue: vi.fn(),
}));
vi.mock('../src/file/id-mapping.js', async (original) => ({
  ...(await original<typeof idMappingModule>()),
  loadIdMapping: vi.fn(),
  saveIdMapping: vi.fn(),
}));
vi.mock('../src/file/config.js', async (original) => ({
  ...(await original<typeof configModule>()),
  readConfig: vi.fn(),
  writeConfig: vi.fn(),
}));
vi.mock('../src/cli/lib/errors.js', async (original) => ({
  ...(await original<typeof errorsModule>()),
  requireInit: vi.fn(() => Promise.resolve('/repo')),
}));
vi.mock('../src/cli/lib/data-context.js', async (original) => ({
  ...(await original<typeof dataContextModule>()),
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
    .mockImplementation((path) => {
      if (typeof path === 'string' && path.endsWith('beads-import-pending.json')) {
        if (reservations === undefined) {
          return Promise.reject(
            Object.assign(new Error('Reservations do not exist'), { code: 'ENOENT' }),
          );
        }
        return Promise.resolve(reservations);
      }
      // JSONL allows a leading UTF-8 BOM.
      return Promise.resolve(
        Buffer.from('\uFEFF' + rows.map((row) => JSON.stringify(row)).join('\n')),
      );
    });
  vi.mocked(writeAtomically)
    .mockReset()
    .mockImplementation((_path, contents) => {
      if (typeof contents !== 'string') {
        return Promise.reject(new TypeError('Expected JSON reservation text'));
      }
      reservations = contents;
      return Promise.resolve();
    });
  vi.mocked(rm)
    .mockReset()
    .mockImplementation(() => {
      reservations = undefined;
      return Promise.resolve();
    });
  vi.mocked(listIssues).mockReset().mockResolvedValue([]);
  let mapping: IdMapping = { shortToUlid: new Map(), ulidToShort: new Map() };
  vi.mocked(loadIdMapping)
    .mockReset()
    .mockImplementation(() =>
      Promise.resolve({
        shortToUlid: new Map(mapping.shortToUlid),
        ulidToShort: new Map(mapping.ulidToShort),
      }),
    );
  vi.mocked(saveIdMapping)
    .mockReset()
    .mockImplementation((_dir, next) => {
      mapping = next;
      return Promise.resolve();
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
      .mockImplementationOnce((_dir, issue) => {
        stored.push(issue);
        return Promise.resolve();
      })
      .mockRejectedValueOnce(new Error('EACCES writing issue'));
    await expect(run()).rejects.toThrow('1 issue(s) written before failure');
    expect(stored).toHaveLength(1);
    expect(writeConfig).not.toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('Import complete'));
    const firstId = stored[0]!.id;

    vi.mocked(listIssues).mockResolvedValue(stored);
    vi.mocked(writeIssue).mockImplementation((_dir, issue) => {
      stored.push(issue);
      return Promise.resolve();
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
