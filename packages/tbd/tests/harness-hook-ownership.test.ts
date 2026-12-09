import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as atomically from 'atomically';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyHarnessHookUninstall,
  buildJsonHookLauncherScript,
  mergeGeminiSettings,
  inspectAntigravityHooksSurface,
  inspectGeminiHooksSurface,
  installAntigravityHooksSurface,
  installGeminiHooksSurface,
  planHarnessHookUninstall,
} from '../src/cli/lib/harness-hooks.js';
import { SetupHardStopError } from '../src/cli/lib/managed-artifact.js';

vi.mock('atomically', async (importOriginal) => {
  const original = await importOriginal<typeof atomically>();
  return { ...original, writeFile: vi.fn(original.writeFile) };
});

interface HookSettings {
  tbd: {
    SessionStart: { timeout: number }[];
    PostToolUse: { matcher: string }[];
  };
  hooks: {
    SessionStart: { matcher: string; hooks: { timeout: number }[] }[];
  };
}

describe('hook ownership across setup and uninstall', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'tbd-hook-ownership-'));
    await installAntigravityHooksSurface(root);
    await installGeminiHooksSurface(root);
  });

  afterEach(async () => {
    vi.mocked(atomically.writeFile).mockReset();
    await rm(root, { recursive: true, force: true });
  });

  it.each(['antigravity-timeout', 'antigravity-matcher', 'gemini-timeout', 'gemini-matcher'])(
    'preserves customized settings and their launcher references: %s',
    async (change) => {
      const antigravity = change.startsWith('antigravity');
      const path = join(root, antigravity ? '.agents/hooks.json' : '.gemini/settings.json');
      const settings = JSON.parse(await readFile(path, 'utf8')) as HookSettings;
      if (change === 'antigravity-timeout') {
        settings.tbd.SessionStart[0]!.timeout = 60;
      } else if (change === 'antigravity-matcher') {
        settings.tbd.PostToolUse[0]!.matcher = '^run_command$';
      } else if (change === 'gemini-timeout') {
        settings.hooks.SessionStart[0]!.hooks[0]!.timeout = 60000;
      } else {
        settings.hooks.SessionStart[0]!.matcher = 'startup';
      }
      const custom = JSON.stringify(settings, null, 2) + '\n';
      await writeFile(path, custom);
      const inspect = antigravity ? inspectAntigravityHooksSurface : inspectGeminiHooksSurface;
      const install = antigravity ? installAntigravityHooksSurface : installGeminiHooksSurface;
      expect((await inspect(root)).state).toBe('user-owned');
      await expect(install(root)).rejects.toThrow(/user-modified/u);
      expect(await readFile(path, 'utf8')).toBe(custom);

      const plan = await planHarnessHookUninstall(root);
      expect(plan.skipped.join('\n')).toContain('user-modified');
      await applyHarnessHookUninstall(root, plan);
      const after = JSON.parse(await readFile(path, 'utf8')) as HookSettings;
      if (antigravity) {
        expect(after).toEqual(settings);
        for (const script of ['session', 'post-tool', 'stop']) {
          expect(await readFile(join(root, `.agents/scripts/tbd-${script}.sh`), 'utf8')).toContain(
            '#!/bin/bash',
          );
        }
      } else {
        expect(after.hooks.SessionStart).toEqual(settings.hooks.SessionStart);
        expect(await readFile(join(root, '.gemini/scripts/tbd-session.sh'), 'utf8')).toContain(
          '#!/bin/bash',
        );
        await expect(
          readFile(join(root, '.gemini/scripts/tbd-closing-reminder.sh')),
        ).rejects.toThrow();
      }
    },
  );

  it.each(['.agents/scripts/tbd-session.sh', '.gemini/scripts/tbd-session.sh'])(
    'preserves a hand-edited launcher that retains its generated marker: %s',
    async (script) => {
      const path = join(root, script);
      const custom = (await readFile(path, 'utf8')) + '\n# local customization\n';
      await writeFile(path, custom);
      const install = script.startsWith('.agents')
        ? installAntigravityHooksSurface
        : installGeminiHooksSurface;
      await expect(install(root)).rejects.toThrow(/user-owned|user-modified/u);
      expect(await readFile(path, 'utf8')).toBe(custom);
      const plan = await planHarnessHookUninstall(root);
      expect(plan.ownedScripts).not.toContain(path);
      await applyHarnessHookUninstall(root, plan);
      expect(await readFile(path, 'utf8')).toBe(custom);
    },
  );

  it('updates intact generated launchers, adopts exact unsigned output, and stays idempotent', async () => {
    const session = join(root, '.agents/scripts/tbd-session.sh');
    const original = await readFile(session, 'utf8');
    const previousGenerated = buildJsonHookLauncherScript({
      kind: 'session',
      installSubdir: '.agents/scripts',
      hookArgs: ['hook', 'session-start', '--format=antigravity', '--brief'],
    });
    await writeFile(session, previousGenerated);
    expect((await inspectAntigravityHooksSurface(root)).state).toBe('stale');
    await installAntigravityHooksSurface(root);
    expect(await readFile(session, 'utf8')).toBe(original);

    await writeFile(session, original.replace(/^# tbd-generated-sha256: [a-f0-9]+\n/mu, ''));
    await installAntigravityHooksSurface(root);
    expect(await readFile(session, 'utf8')).toBe(original);

    const paths = [
      '.agents/hooks.json',
      '.agents/scripts/tbd-session.sh',
      '.agents/scripts/tbd-post-tool.sh',
      '.agents/scripts/tbd-stop.sh',
      '.gemini/settings.json',
      '.gemini/scripts/tbd-session.sh',
      '.gemini/scripts/tbd-closing-reminder.sh',
    ].map((path) => join(root, path));
    const before = await Promise.all(paths.map((path) => readFile(path, 'utf8')));
    await installAntigravityHooksSurface(root);
    await installGeminiHooksSurface(root);
    expect(await Promise.all(paths.map((path) => readFile(path, 'utf8')))).toEqual(before);
    expect((await inspectAntigravityHooksSurface(root)).state).toBe('current');
    expect((await inspectGeminiHooksSurface(root)).state).toBe('current');

    const plan = await planHarnessHookUninstall(root);
    expect(plan.skipped).toEqual([]);
    expect(plan.ownedScripts).toHaveLength(5);
    const result = await applyHarnessHookUninstall(root, plan);
    expect(result).toEqual({
      removedScripts: 5,
      updatedSettings: [paths[0], paths[4]],
      warnings: [],
    });
    expect(JSON.parse(await readFile(paths[4]!, 'utf8'))).toEqual({
      context: { fileName: ['GEMINI.md', 'AGENTS.md'] },
    });
    await expect(readFile(paths[0]!)).rejects.toThrow();
    expect((await planHarnessHookUninstall(root)).ownedScripts).toEqual([]);
  });

  it('preserves mixed groups and launchers referenced by custom hook names or wrapped commands', async () => {
    const agyPath = join(root, '.agents/hooks.json');
    const agy = JSON.parse(await readFile(agyPath, 'utf8')) as Record<string, unknown>;
    agy.custom = { Stop: [{ command: 'bash ./scripts/tbd-stop.sh && echo custom' }] };
    await writeFile(agyPath, JSON.stringify(agy));

    const gemPath = join(root, '.gemini/settings.json');
    const gem = JSON.parse(await readFile(gemPath, 'utf8')) as {
      hooks: { SessionStart: { hooks: unknown[] }[] };
    };
    gem.hooks.SessionStart[0]!.hooks.push({ type: 'command', command: './user.sh' });
    await writeFile(gemPath, JSON.stringify(gem));
    expect(mergeGeminiSettings(gem).hooks).toEqual(gem.hooks);
    expect(mergeGeminiSettings(mergeGeminiSettings(gem))).toEqual(mergeGeminiSettings(gem));

    const plan = await planHarnessHookUninstall(root);
    const result = await applyHarnessHookUninstall(root, plan);
    expect(result.removedScripts).toBe(3);
    expect(JSON.parse(await readFile(agyPath, 'utf8'))).toEqual({ custom: agy.custom });
    const gemAfter = JSON.parse(await readFile(gemPath, 'utf8')) as typeof gem;
    expect(gemAfter.hooks.SessionStart).toEqual(gem.hooks.SessionStart);
    for (const path of ['.agents/scripts/tbd-stop.sh', '.gemini/scripts/tbd-session.sh']) {
      expect(await readFile(join(root, path), 'utf8')).toContain('#!/bin/bash');
    }
  });

  it('rechecks customized settings and script content after the uninstall plan was made', async () => {
    const plan = await planHarnessHookUninstall(root);
    const agyPath = join(root, '.agents/hooks.json');
    const agy = JSON.parse(await readFile(agyPath, 'utf8')) as HookSettings;
    agy.tbd.SessionStart[0]!.timeout = 90;
    const customSettings = JSON.stringify(agy);
    await writeFile(agyPath, customSettings);
    const gemScript = join(root, '.gemini/scripts/tbd-session.sh');
    const customScript = (await readFile(gemScript, 'utf8')) + '# edited after planning\n';
    await writeFile(gemScript, customScript);

    const result = await applyHarnessHookUninstall(root, plan);
    expect(result.removedScripts).toBe(1);
    expect(result.warnings.join('\n')).toContain('user-modified');
    expect(await readFile(agyPath, 'utf8')).toBe(customSettings);
    expect(await readFile(gemScript, 'utf8')).toBe(customScript);
  });

  it('keeps referenced launchers when a shared-settings write fails', async () => {
    const plan = await planHarnessHookUninstall(root);
    const gemPath = join(root, '.gemini/settings.json');
    const gem = JSON.parse(await readFile(gemPath, 'utf8')) as Record<string, unknown>;
    const original = JSON.stringify({ ...gem, userPreference: 'keep' });
    await writeFile(gemPath, original);
    vi.mocked(atomically.writeFile).mockRejectedValue(new Error('injected settings write failure'));

    const result = await applyHarnessHookUninstall(root, plan);
    expect(result.removedScripts).toBe(3);
    expect(result.warnings.join('\n')).toContain('injected settings write failure');
    expect(await readFile(gemPath, 'utf8')).toBe(original);
    for (const path of ['tbd-session.sh', 'tbd-closing-reminder.sh']) {
      expect(await readFile(join(root, '.gemini/scripts', path), 'utf8')).toContain('#!/bin/bash');
    }
  });

  it.each(['antigravity', 'gemini'] as const)(
    'preserves a newer %s surface even when another launcher is user-owned',
    async (surface) => {
      const antigravity = surface === 'antigravity';
      const dir = antigravity ? '.agents' : '.gemini';
      const script = join(root, dir, 'scripts/tbd-session.sh');
      const newer = (await readFile(script, 'utf8')).replace(/format=f\d+/u, 'format=f999');
      await writeFile(script, newer);
      const sibling = join(
        root,
        dir,
        antigravity ? 'scripts/tbd-stop.sh' : 'scripts/tbd-closing-reminder.sh',
      );
      await writeFile(sibling, '#!/bin/bash\n# user script\n');
      const install = antigravity ? installAntigravityHooksSurface : installGeminiHooksSurface;
      const inspect = antigravity ? inspectAntigravityHooksSurface : inspectGeminiHooksSurface;
      expect((await inspect(root)).state).toBe('too-new');
      await expect(install(root)).rejects.toThrow(SetupHardStopError);
      const plan = await planHarnessHookUninstall(root);
      expect(plan.ownedScripts.some((path) => path.startsWith(join(root, dir)))).toBe(false);
      expect(plan.ownedSettingsUpdates.some((item) => item.kind === surface)).toBe(false);
      await applyHarnessHookUninstall(root, plan);
      expect(await readFile(script, 'utf8')).toBe(newer);
      expect(
        await readFile(join(root, dir, antigravity ? 'hooks.json' : 'settings.json'), 'utf8'),
      ).toContain('SessionStart');
    },
  );

  it.each(['{bad json', '{"hooks":{"SessionStart":{"custom":true}}}'])(
    'retains launchers when Gemini settings cannot establish their references: %s',
    async (content) => {
      const path = join(root, '.gemini/settings.json');
      await writeFile(path, content);
      const plan = await planHarnessHookUninstall(root);
      expect(plan.ownedScripts).toEqual([]);
      await applyHarnessHookUninstall(root, plan);
      expect(await readFile(path, 'utf8')).toBe(content);
      expect(await readFile(join(root, '.gemini/scripts/tbd-session.sh'), 'utf8')).toContain(
        '#!/bin/bash',
      );
    },
  );

  it('keeps unrelated similarly named Gemini hooks and deduplicates only exact generated groups', async () => {
    const path = join(root, '.gemini/settings.json');
    const settings = JSON.parse(await readFile(path, 'utf8')) as {
      hooks: { SessionStart: unknown[] };
    };
    settings.hooks.SessionStart.push(settings.hooks.SessionStart[0]);
    const unrelated = {
      matcher: '',
      hooks: [{ type: 'command', command: '/other/tbd-session.sh' }],
    };
    settings.hooks.SessionStart.push(unrelated);
    await writeFile(path, JSON.stringify(settings));
    expect((await inspectGeminiHooksSurface(root)).state).toBe('stale');
    await installGeminiHooksSurface(root);
    const after = JSON.parse(await readFile(path, 'utf8')) as typeof settings;
    expect(after.hooks.SessionStart).toHaveLength(2);
    expect(after.hooks.SessionStart[0]).toEqual(unrelated);
    expect((await inspectGeminiHooksSurface(root)).state).toBe('current');
  });

  it.each(['antigravity', 'gemini'] as const)(
    'preserves foreign launchers referenced by retained %s settings without confusing session basenames',
    async (surface) => {
      const antigravity = surface === 'antigravity';
      const source = antigravity ? '.agents' : '.gemini';
      const target = antigravity ? '.gemini' : '.agents';
      const path = join(root, source, antigravity ? 'hooks.json' : 'settings.json');
      const settings = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
      const targetNames = [
        'tbd-session.sh',
        antigravity ? 'tbd-closing-reminder.sh' : 'tbd-stop.sh',
      ];
      const custom = targetNames.map((name) => ({
        type: 'command',
        command: `bash ../${target}/scripts/${name}`,
      }));
      if (antigravity) {
        settings.custom = { Stop: custom };
      } else {
        settings.hooks = {
          ...(settings.hooks as Record<string, unknown>),
          AfterAgent: [{ hooks: custom }],
        };
      }
      await writeFile(path, JSON.stringify(settings));
      const plan = await planHarnessHookUninstall(root);
      for (const name of targetNames) {
        expect(plan.ownedScripts).not.toContain(join(root, target, 'scripts', name));
      }
      const result = await applyHarnessHookUninstall(root, plan);
      expect(result.removedScripts).toBe(3);
      for (const name of targetNames) {
        expect(await readFile(join(root, target, 'scripts', name), 'utf8')).toContain(
          '#!/bin/bash',
        );
      }
      await expect(readFile(join(root, source, 'scripts/tbd-session.sh'))).rejects.toThrow();
    },
  );

  it('re-reads foreign settings after settings updates introduce a launcher reference', async () => {
    const plan = await planHarnessHookUninstall(root);
    const agyPath = join(root, '.agents/hooks.json');
    const gemPath = join(root, '.gemini/settings.json');
    const realWrite = vi.mocked(atomically.writeFile).getMockImplementation()!;
    vi.mocked(atomically.writeFile).mockImplementation(async (...args) => {
      if (args[0] === gemPath) {
        await writeFile(
          agyPath,
          JSON.stringify({
            custom: { Stop: [{ command: 'bash ../.gemini/scripts/tbd-closing-reminder.sh' }] },
          }),
        );
      }
      return realWrite(...args);
    });
    const result = await applyHarnessHookUninstall(root, plan);
    expect(result.removedScripts).toBe(4);
    expect(result.warnings.join('\n')).toContain('retained settings reference it');
    expect(await readFile(join(root, '.gemini/scripts/tbd-closing-reminder.sh'), 'utf8')).toContain(
      '#!/bin/bash',
    );
  });

  it('uninstalls all unmodified launchers when Gemini settings include HOOKS_CONFIG_FIELDS (A1)', async () => {
    const gemPath = join(root, '.gemini/settings.json');
    const settings = JSON.parse(await readFile(gemPath, 'utf8')) as {
      hooks: Record<string, unknown>;
    };
    settings.hooks.enabled = true;
    settings.hooks.notifications = false;
    settings.hooks.disabled = ['other-hook'];
    await writeFile(gemPath, JSON.stringify(settings, null, 2) + '\n');

    const plan = await planHarnessHookUninstall(root);
    expect(plan.ownedScripts).toHaveLength(5);
    const result = await applyHarnessHookUninstall(root, plan);
    expect(result.removedScripts).toBe(5);
    expect(result.warnings).toEqual([]);
    const remaining = JSON.parse(await readFile(gemPath, 'utf8')) as {
      hooks: Record<string, unknown>;
    };
    expect(remaining.hooks).toEqual({
      enabled: true,
      notifications: false,
      disabled: ['other-hook'],
    });
  });

  it('retains launchers when Gemini or Antigravity enabled config key has invalid non-boolean type (A1)', async () => {
    const gemPath = join(root, '.gemini/settings.json');
    const settings = JSON.parse(await readFile(gemPath, 'utf8')) as {
      hooks: Record<string, unknown>;
    };
    settings.hooks.enabled = 'yes';
    await writeFile(gemPath, JSON.stringify(settings, null, 2) + '\n');
    const plan = await planHarnessHookUninstall(root);
    expect(plan.ownedScripts).toEqual([]);
  });
});
