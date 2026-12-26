/** Deterministic lock interleavings for doctor's common-dir layout repair. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import { stringify as stringifyYaml } from 'yaml';

import { repairDoctorCommonDirLayout } from '../src/cli/commands/doctor.js';
import * as dataContext from '../src/cli/lib/data-context.js';
import * as configFile from '../src/file/config.js';
import * as layoutFile from '../src/file/common-dir-layout.js';
import * as paths from '../src/lib/paths.js';
import type { CommonDirLayout } from '../src/lib/types.js';

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof fs>()),
  readFile: vi.fn(),
}));

function layout(format: string): CommonDirLayout {
  return {
    tbd_format: format,
    sync_storage: 'git-common-dir-v1',
    data_sync_worktree: 'data-sync-worktree',
    lock_profile: 'data-sync-v1',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

describe('doctor layout repair uses locked state', () => {
  let state: Awaited<ReturnType<typeof configFile.readConfigWithMigration>>;
  let raw: string;
  let locked: boolean;
  let onAcquire: () => void;

  beforeEach(() => {
    state = {
      config: {
        tbd_format: 'f08',
        tbd_version: '0.13.0',
        tbd_fallback_version: '0.11.0',
        tbd_upgrades: [{ version: '0.13.0' }],
        sync: { branch: 'tbd-sync', remote: 'origin', storage: 'git-common-dir-v1' },
        display: { id_prefix: 'test' },
        settings: { auto_sync: false, doc_auto_sync_hours: 24, use_gh_cli: true },
        limits: { max_body_bytes: 262_144, body_warn_bytes: 65_536 },
      },
      migrated: false,
      changes: [],
      fromFormat: 'f08',
    };
    raw = stringifyYaml({ ...layout('f08'), sync_storage: 'broken' });
    locked = false;
    onAcquire = () => undefined;
    vi.mocked(fs.readFile).mockImplementation(() => {
      expect(locked).toBe(true);
      return Promise.resolve(raw);
    });
    vi.spyOn(configFile, 'readConfigWithMigration').mockImplementation(() => {
      expect(locked).toBe(true);
      return Promise.resolve(structuredClone(state));
    });
    vi.spyOn(paths, 'resolveSharedTbdPaths').mockResolvedValue({
      sharedLayoutPath: '/fixture/common/tbd/layout.yml',
    } as Awaited<ReturnType<typeof paths.resolveSharedTbdPaths>>);
    vi.spyOn(layoutFile, 'withSharedDataSyncLock').mockImplementation(async (_root, fn) => {
      expect(locked).toBe(false);
      onAcquire();
      locked = true;
      try {
        return await fn();
      } finally {
        locked = false;
      }
    });
    vi.spyOn(layoutFile, 'writeCommonDirLayout').mockImplementation((_paths, config) => {
      expect(locked).toBe(true);
      const updated = layout(config.tbd_format);
      raw = stringifyYaml(updated);
      return Promise.resolve(updated);
    });
    vi.spyOn(dataContext, 'prepareDataSyncContext').mockImplementation(() => {
      expect(locked).toBe(true);
      raw = stringifyYaml(layout(state.config.tbd_format));
      return Promise.resolve({ config: state.config } as dataContext.TbdDataContext);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('still repairs ordinary damaged metadata with a recognized f08 marker', async () => {
    const repaired = await repairDoctorCommonDirLayout('/fixture');

    expect(repaired.changed).toBe(true);
    expect(repaired.layout).toMatchObject({
      tbd_format: 'f08',
      sync_storage: 'git-common-dir-v1',
    });
    expect(layoutFile.writeCommonDirLayout).toHaveBeenCalledOnce();
  });

  it('retains f09 when activation wins the lock before repair', async () => {
    onAcquire = () => {
      raw = stringifyYaml({ ...layout('f09'), sync_storage: 'broken' });
      state.config.tbd_format = 'f09';
      state.config.tbd_fallback_version = '0.13.0';
    };

    const repaired = await repairDoctorCommonDirLayout('/fixture');

    expect(repaired.config.tbd_format).toBe('f09');
    expect(repaired.layout?.tbd_format).toBe('f09');
    expect(repaired.changed).toBe(true);
    expect(layoutFile.writeCommonDirLayout).toHaveBeenCalledOnce();
  });

  it('does not rewrite a valid f09 layout installed by another repair', async () => {
    const repairedBytes = stringifyYaml(layout('f09'));
    onAcquire = () => {
      raw = repairedBytes;
    };

    const repaired = await repairDoctorCommonDirLayout('/fixture');

    expect(repaired.changed).toBe(false);
    expect(repaired.config.tbd_format).toBe('f08');
    expect(repaired.layout?.tbd_format).toBe('f09');
    expect(raw).toBe(repairedBytes);
    expect(layoutFile.writeCommonDirLayout).not.toHaveBeenCalled();
  });

  it.each(['f99', 'unknown-format'])(
    'refuses the unsupported marker %s installed before lock acquisition',
    async (format) => {
      const future = stringifyYaml({ ...layout(format), updated_at: 'broken' });
      onAcquire = () => {
        raw = future;
      };

      await expect(repairDoctorCommonDirLayout('/fixture')).rejects.toThrow(/left unchanged/);
      expect(raw).toBe(future);
      expect(layoutFile.writeCommonDirLayout).not.toHaveBeenCalled();
      expect(locked).toBe(false);
    },
  );

  it.each([
    'not: valid: yaml: [\n',
    'sync_storage: broken\n',
    'tbd_format: 9\n',
    'tbd_format: f08\ntbd_format: f09\n',
  ])('refuses ambiguous format evidence without writing: %j', async (content) => {
    raw = content;

    await expect(repairDoctorCommonDirLayout('/fixture')).rejects.toThrow(/left unchanged/);
    expect(raw).toBe(content);
    expect(layoutFile.writeCommonDirLayout).not.toHaveBeenCalled();
  });

  it('completes a pending migration under the same lock', async () => {
    raw = stringifyYaml(layout('f04'));
    state.migrated = true;
    state.fromFormat = 'f04';

    const repaired = await repairDoctorCommonDirLayout('/fixture');

    expect(repaired.layout?.tbd_format).toBe('f08');
    expect(dataContext.prepareDataSyncContext).toHaveBeenCalledOnce();
    expect(layoutFile.withSharedDataSyncLock).toHaveBeenCalledOnce();
    expect(locked).toBe(false);
  });
});
