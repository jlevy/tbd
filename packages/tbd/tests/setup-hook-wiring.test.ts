/**
 * Setup and doctor treat an equivalent spelling of a generated hook command as tbd's
 * own wiring: a command that runs the same tbd script with the same arguments and only
 * locates the project root differently.
 *
 * - An anchored spelling (`"$CLAUDE_PROJECT_DIR"`) in a `command` handler under the
 *   generated matcher is kept as written, with no duplicate beside it, and reported.
 * - A spelling relative to the working directory or its Git checkout (`./`,
 *   `git rev-parse --show-toplevel`), or one under another matcher or handler type, is
 *   replaced with the generated command; doctor reports such a Codex file as stale.
 */

import { execSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir, platform } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { subprocessTestTimeout } from './test-helpers.js';

const tbdBin = join(__dirname, '..', 'dist', 'bin.mjs');

const GIT_ROOT = '$(git rev-parse --show-toplevel)';

/** The Codex closing command fsqlite has committed, from an earlier revision of the wrapper. */
const FSQLITE_CODEX_CLOSING_COMMAND =
  `bash -c 'repo_root=$(pwd -P); while [ "$repo_root" != "/" ] && [ ! -e "$repo_root/.git" ] && ` +
  `[ ! -f "$repo_root/.codex/hooks.json" ]; do repo_root=\${repo_root%/*}; [ -n "$repo_root" ] || ` +
  `repo_root=/; done; if [ ! -f "$repo_root/.codex/hooks.json" ]; then exit 0; fi; if [ ! -f ` +
  `"$repo_root/.codex/tbd-closing-reminder.sh" ]; then echo "[tbd] Cannot locate the Codex closing ` +
  `hook." >&2; exit 1; fi; exec bash "$repo_root/.codex/tbd-closing-reminder.sh"'`;

/** The line setup prints when it changes a Codex hook command tbd had installed. */
const CODEX_REVIEW_NOTICE = 'Codex will ask you to review the updated tbd hooks: run /hooks';

/** fsqlite's validated Claude wiring: every script resolved through CLAUDE_PROJECT_DIR. */
const CUSTOMIZED_CLAUDE_SETTINGS = {
  hooks: {
    SessionStart: [
      {
        matcher: '',
        hooks: [
          { type: 'command', command: 'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh' },
        ],
      },
      {
        matcher: '',
        hooks: [
          {
            type: 'command',
            command: 'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/ensure-gh-cli.sh',
            timeout: 120,
          },
        ],
      },
    ],
    PreCompact: [
      {
        matcher: '',
        hooks: [
          {
            type: 'command',
            command: 'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh --brief',
          },
        ],
      },
    ],
    PostToolUse: [
      {
        matcher: 'Bash',
        hooks: [
          {
            type: 'command',
            command: 'bash "$CLAUDE_PROJECT_DIR/.claude/hooks/tbd-closing-reminder.sh"',
          },
        ],
      },
    ],
  },
};

interface HookEntry {
  matcher?: string;
  hooks: { type?: string; command?: string; commandWindows?: string; timeout?: number }[];
}

type HooksFile = { hooks: Record<string, HookEntry[]> } & Record<string, unknown>;

function commands(file: HooksFile, event: string): (string | undefined)[] {
  return (file.hooks[event] ?? []).flatMap((entry) => entry.hooks.map((hook) => hook.command));
}

describe('setup keeps equivalent hook wiring', { timeout: subprocessTestTimeout(60_000) }, () => {
  let projectDir: string;
  let fakeHome: string;

  beforeEach(async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'tbd-hook-wiring-')));
    projectDir = join(root, 'project');
    fakeHome = join(root, 'home');
    await mkdir(projectDir);
    await mkdir(fakeHome);
    execSync('git init --initial-branch=main', { cwd: projectDir, stdio: 'ignore' });
    execSync('git config user.email "test@example.com"', { cwd: projectDir });
    execSync('git config user.name "Test"', { cwd: projectDir });
  });

  afterEach(async () => {
    await rm(join(projectDir, '..'), { recursive: true, force: true });
  });

  function runTbd(args: string[]): { stdout: string; stderr: string; status: number } {
    const result = spawnSync('node', [tbdBin, ...args], {
      cwd: projectDir,
      encoding: 'utf-8',
      env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome, FORCE_COLOR: '0' },
    });
    return { stdout: result.stdout ?? '', stderr: result.stderr ?? '', status: result.status ?? 1 };
  }

  async function readJson(rel: string): Promise<HooksFile> {
    return JSON.parse(await readFile(join(projectDir, rel), 'utf-8')) as HooksFile;
  }

  async function writeJson(rel: string, value: unknown): Promise<string> {
    const text = JSON.stringify(value, null, 2) + '\n';
    await mkdir(join(projectDir, rel, '..'), { recursive: true });
    await writeFile(join(projectDir, rel), text);
    return text;
  }

  function codexCheck(): { status: string; message?: string } | undefined {
    const doctor = runTbd(['doctor', '--json']);
    const report = JSON.parse(doctor.stdout) as {
      integrationChecks: { name: string; status: string; message?: string }[];
    };
    return report.integrationChecks.find((check) => check.name === 'Codex hooks');
  }

  it('leaves customized Claude commands byte for byte across repeated setup', async () => {
    const initial = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=claude']);
    expect(initial.status, initial.stderr).toBe(0);
    const customized = await writeJson('.claude/settings.json', CUSTOMIZED_CLAUDE_SETTINGS);

    for (let run = 0; run < 2; run++) {
      const result = runTbd(['setup', '--auto', '--surfaces=claude']);
      expect(result.status, result.stderr).toBe(0);
      const output = result.stdout + result.stderr;
      expect(output).not.toContain('Cleaned up legacy');
      expect(output).toContain('Claude Code (1 customized hook command kept)');
      expect(await readFile(join(projectDir, '.claude/settings.json'), 'utf-8')).toBe(customized);
    }
  });

  it('removes the duplicate an earlier setup appended beside a customized Claude command', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=claude']);
    const duplicated = structuredClone(CUSTOMIZED_CLAUDE_SETTINGS);
    duplicated.hooks.SessionStart.push({
      matcher: '',
      hooks: [{ type: 'command', command: 'bash .claude/scripts/tbd-session.sh' }],
    });
    duplicated.hooks.PreCompact.push({
      matcher: '',
      hooks: [
        { type: 'command', command: 'bash .claude/scripts/tbd-session.sh --brief' },
        { type: 'command', command: 'echo user-hook' },
      ],
    });
    await writeJson('.claude/settings.json', duplicated);

    const result = runTbd(['setup', '--auto', '--surfaces=claude']);
    expect(result.status, result.stderr).toBe(0);
    const settings = await readJson('.claude/settings.json');
    expect(commands(settings, 'SessionStart')).toEqual([
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh',
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/ensure-gh-cli.sh',
    ]);
    // The user's handler in the duplicate's entry survives with that entry.
    expect(commands(settings, 'PreCompact')).toEqual([
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh --brief',
      'echo user-hook',
    ]);
  });

  it('still replaces a Claude command that wraps the script in other commands', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=claude']);
    await writeJson('.claude/settings.json', {
      hooks: {
        PostToolUse: [
          {
            matcher: 'Bash',
            hooks: [
              {
                type: 'command',
                command: 'bash .claude/hooks/tbd-closing-reminder.sh && echo wrapped',
              },
            ],
          },
        ],
      },
    });
    expect(runTbd(['setup', '--auto', '--surfaces=claude']).status).toBe(0);
    expect(commands(await readJson('.claude/settings.json'), 'PostToolUse')).toEqual([
      'bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/tbd-closing-reminder.sh',
    ]);
  });

  const CLAUDE_CLOSING = 'bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/tbd-closing-reminder.sh';

  /** Write one PostToolUse handler, run Claude setup, and return the resulting entries. */
  async function setupWithClaudeClosing(
    entry: HookEntry,
  ): Promise<{ output: string; postToolUse: HookEntry[] }> {
    await writeJson('.claude/settings.json', { hooks: { PostToolUse: [entry] } });
    const result = runTbd(['setup', '--auto', '--surfaces=claude']);
    expect(result.status, result.stderr).toBe(0);
    const settings = await readJson('.claude/settings.json');
    return { output: result.stdout + result.stderr, postToolUse: settings.hooks.PostToolUse ?? [] };
  }

  it('replaces an anchored Claude closing command that would not fire on Bash', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=claude']);
    const anchored = 'bash "${CLAUDE_PROJECT_DIR}"/.claude/hooks/tbd-closing-reminder.sh';
    for (const entry of [
      { matcher: 'Edit', hooks: [{ type: 'command', command: anchored }] },
      { matcher: 'Bash', hooks: [{ type: 'prompt', command: anchored }] },
      { hooks: [{ type: 'command', command: anchored }] },
    ]) {
      const { output, postToolUse } = await setupWithClaudeClosing(entry);
      expect(output, JSON.stringify(entry)).not.toContain('customized hook command');
      expect(postToolUse, JSON.stringify(entry)).toEqual([
        { matcher: 'Bash', hooks: [{ type: 'command', command: CLAUDE_CLOSING }] },
      ]);
    }
  });

  it('replaces Claude spellings that find the script from the working directory', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=claude']);
    for (const command of [
      'bash .claude/hooks/tbd-closing-reminder.sh',
      'bash ./.claude/hooks/tbd-closing-reminder.sh',
      `bash "${GIT_ROOT}/.claude/hooks/tbd-closing-reminder.sh"`,
      `bash "${GIT_ROOT}"/.claude/hooks/tbd-closing-reminder.sh`,
    ]) {
      const { output, postToolUse } = await setupWithClaudeClosing({
        matcher: 'Bash',
        hooks: [{ type: 'command', command }],
      });
      expect(output, command).not.toContain('customized hook command');
      expect(postToolUse, command).toEqual([
        { matcher: 'Bash', hooks: [{ type: 'command', command: CLAUDE_CLOSING }] },
      ]);
    }

    await writeJson('.claude/settings.json', {
      hooks: {
        SessionStart: [
          {
            matcher: '',
            hooks: [
              { type: 'command', command: `bash "${GIT_ROOT}/.claude/scripts/tbd-session.sh"` },
              { type: 'command', command: 'echo user-hook' },
            ],
          },
        ],
        PreCompact: [
          {
            matcher: '',
            hooks: [{ type: 'command', command: 'bash ./.claude/scripts/tbd-session.sh --brief' }],
          },
        ],
      },
    });
    const result = runTbd(['setup', '--auto', '--surfaces=claude']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toContain('Cleaned up legacy');
    const settings = await readJson('.claude/settings.json');
    expect(commands(settings, 'SessionStart')).toEqual([
      'echo user-hook',
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh',
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/ensure-gh-cli.sh',
    ]);
    expect(commands(settings, 'PreCompact')).toEqual([
      'bash "$CLAUDE_PROJECT_DIR"/.claude/scripts/tbd-session.sh --brief',
    ]);
  });

  /** fsqlite's validated Codex wiring: git-root session hooks plus tbd's closing wrapper. */
  async function customizedCodexHooks(): Promise<HooksFile> {
    const generated = await readJson('.codex/hooks.json');
    const wrapper = commands(generated, 'PostToolUse')[0];
    expect(wrapper).toMatch(/^bash -c 'repo_root=\$\(pwd -P\);/u);
    return {
      hooks: {
        SessionStart: [
          {
            matcher: '',
            hooks: [{ type: 'command', command: `bash "${GIT_ROOT}/.codex/tbd-session.sh"` }],
          },
          {
            matcher: '',
            hooks: [
              {
                type: 'command',
                command: `bash "${GIT_ROOT}/.codex/ensure-gh-cli.sh"`,
                timeout: 120,
              },
            ],
          },
        ],
        PreCompact: [
          {
            matcher: '',
            hooks: [
              { type: 'command', command: `bash "${GIT_ROOT}/.codex/tbd-session.sh" --brief` },
            ],
          },
        ],
        PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: wrapper }] }],
      },
    };
  }

  it("replaces fsqlite's git-root Codex commands with the generated boundary wrappers", async () => {
    const initial = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    expect(initial.status, initial.stderr).toBe(0);
    const generated = await readFile(join(projectDir, '.codex/hooks.json'), 'utf-8');
    for (const command of [
      ...commands(JSON.parse(generated) as HooksFile, 'SessionStart'),
      ...commands(JSON.parse(generated) as HooksFile, 'PreCompact'),
    ]) {
      expect(command).toMatch(/^bash -c 'repo_root=\$\(pwd -P\);/u);
    }
    await writeJson('.codex/hooks.json', await customizedCodexHooks());
    expect(codexCheck()?.status).toBe('warn');

    for (let run = 0; run < 2; run++) {
      const result = runTbd(['setup', '--auto', '--surfaces=codex']);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout + result.stderr).not.toContain('customized hook command');
      expect(await readFile(join(projectDir, '.codex/hooks.json'), 'utf-8')).toBe(generated);
    }
    expect(codexCheck()).toMatchObject({ status: 'ok', message: 'current' });
  });

  it('replaces Codex closing spellings that are not the boundary wrapper', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    const generated = await readJson('.codex/hooks.json');
    for (const entry of [
      { matcher: 'Bash', command: 'bash ./.codex/tbd-closing-reminder.sh' },
      { matcher: 'Bash', command: `bash "${GIT_ROOT}/.codex/tbd-closing-reminder.sh"` },
      { matcher: 'Bash', command: `bash "${GIT_ROOT}"/.codex/tbd-closing-reminder.sh` },
      { matcher: 'Edit', command: `bash "${GIT_ROOT}/.codex/tbd-closing-reminder.sh"` },
      { matcher: 'Edit', command: commands(generated, 'PostToolUse')[0]! },
    ]) {
      const edited = structuredClone(generated);
      edited.hooks.PostToolUse = [
        { matcher: entry.matcher, hooks: [{ type: 'command', command: entry.command }] },
      ];
      await writeJson('.codex/hooks.json', edited);
      expect(codexCheck()?.status, JSON.stringify(entry)).toBe('warn');

      const result = runTbd(['setup', '--auto', '--surfaces=codex']);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout + result.stderr).not.toContain('customized hook command');
      expect(await readJson('.codex/hooks.json'), JSON.stringify(entry)).toEqual(generated);
      expect(codexCheck()?.status).toBe('ok');
    }
  });

  it('removes duplicates an earlier setup appended beside git-root Codex commands', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    const generated = await readJson('.codex/hooks.json');
    const duplicated = await customizedCodexHooks();
    duplicated.hooks.SessionStart!.push(
      { matcher: '', hooks: [{ type: 'command', command: 'bash .codex/tbd-session.sh' }] },
      {
        matcher: '',
        hooks: [{ type: 'command', command: 'bash .codex/ensure-gh-cli.sh', timeout: 120 }],
      },
    );
    duplicated.hooks.PreCompact!.push({
      matcher: '',
      hooks: [{ type: 'command', command: `bash "${GIT_ROOT}"/.codex/tbd-session.sh --brief` }],
    });
    duplicated.hooks.PostToolUse!.push({
      matcher: 'Bash',
      hooks: [{ type: 'command', command: 'bash .codex/tbd-closing-reminder.sh' }],
    });
    await writeJson('.codex/hooks.json', duplicated);
    expect(codexCheck()?.status).toBe('warn');

    const result = runTbd(['setup', '--auto', '--surfaces=codex']);
    expect(result.status, result.stderr).toBe(0);
    expect(await readJson('.codex/hooks.json')).toEqual(generated);
    expect(codexCheck()?.status).toBe('ok');
  });

  it('upgrades the legacy working-directory-relative Codex commands', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    const generated = await readJson('.codex/hooks.json');
    await writeJson('.codex/hooks.json', {
      hooks: {
        SessionStart: [
          { matcher: '', hooks: [{ type: 'command', command: 'bash .codex/tbd-session.sh' }] },
          {
            matcher: '',
            hooks: [{ type: 'command', command: 'bash .codex/ensure-gh-cli.sh', timeout: 120 }],
          },
        ],
        PreCompact: [
          {
            matcher: '',
            hooks: [{ type: 'command', command: 'bash .codex/tbd-session.sh --brief' }],
          },
        ],
        PostToolUse: [
          {
            matcher: 'Bash',
            hooks: [{ type: 'command', command: 'bash .codex/tbd-closing-reminder.sh' }],
          },
        ],
      },
    });
    expect(codexCheck()?.status).toBe('warn');

    const upgrade = runTbd(['setup', '--auto', '--surfaces=codex']);
    expect(upgrade.status, upgrade.stderr).toBe(0);
    expect(upgrade.stdout).toContain(CODEX_REVIEW_NOTICE);
    expect(await readJson('.codex/hooks.json')).toEqual(generated);
  });

  it('asks for a Codex hook review only when setup changes a tbd hook command', async () => {
    const fresh = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    expect(fresh.status, fresh.stderr).toBe(0);
    expect(fresh.stdout + fresh.stderr).not.toContain(CODEX_REVIEW_NOTICE);

    // A user hook beside tbd's, and a script refresh, leave tbd's commands as they are.
    const generated = await readJson('.codex/hooks.json');
    generated.hooks.PostToolUse!.unshift({
      matcher: 'Edit',
      hooks: [{ type: 'command', command: 'echo user-hook' }],
    });
    await writeJson('.codex/hooks.json', generated);
    await writeFile(join(projectDir, '.codex/tbd-session.sh'), '#!/bin/bash\n');
    const refresh = runTbd(['setup', '--auto', '--surfaces=codex']);
    expect(refresh.status, refresh.stderr).toBe(0);
    expect(refresh.stdout + refresh.stderr).toContain('Installed Codex hooks');
    expect(refresh.stdout + refresh.stderr).not.toContain(CODEX_REVIEW_NOTICE);
    expect(await readJson('.codex/hooks.json')).toEqual(generated);

    // tbd's closing command under another matcher is a changed hook to Codex.
    const moved = structuredClone(generated);
    moved.hooks.PostToolUse = [
      { matcher: 'Edit', hooks: [{ type: 'command', command: 'echo user-hook' }] },
      { matcher: '', hooks: moved.hooks.PostToolUse![1]!.hooks },
    ];
    await writeJson('.codex/hooks.json', moved);
    const rewired = runTbd(['setup', '--auto', '--surfaces=codex']);
    expect(rewired.status, rewired.stderr).toBe(0);
    expect(rewired.stdout).toContain(CODEX_REVIEW_NOTICE);
    expect(await readJson('.codex/hooks.json')).toEqual(generated);
  });

  it.skipIf(platform() !== 'win32')(
    'runs native Windows Codex overrides from a subdirectory with spaces',
    async () => {
      runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
      const generated = await readJson('.codex/hooks.json');
      const nested = join(projectDir, 'nested space');
      await mkdir(join(nested, '.codex'), { recursive: true });
      await writeFile(join(nested, '.codex/hooks.json'), '{}');
      await writeFile(join(nested, '.codex/tbd-session.sh'), 'echo NESTED_SHOULD_NOT_RUN\n');
      for (const script of ['tbd-session.sh', 'tbd-closing-reminder.sh', 'ensure-gh-cli.sh']) {
        await writeFile(join(projectDir, '.codex', script), `printf 'ROOT:%s\\n' "$*"\n`);
      }
      for (const [event, expectedArgs] of [
        ['SessionStart', ''],
        ['PreCompact', '--brief'],
        ['PostToolUse', ''],
      ]) {
        const handlers = (generated.hooks[event!] ?? []).flatMap((entry) => entry.hooks);
        for (const handler of handlers) {
          const result = spawnSync(handler.commandWindows!, {
            cwd: nested,
            shell: true,
            encoding: 'utf8',
          });
          expect(result.status, result.stderr).toBe(0);
          expect(result.stdout.trim()).toBe(`ROOT:${expectedArgs}`);
        }
      }
    },
  );

  it('upgrades the earlier boundary wrappers that also stopped at .codex/hooks.json', async () => {
    runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
    const generated = await readJson('.codex/hooks.json');
    // The earlier walk, whose closing command fsqlite runs byte for byte.
    const earlier = structuredClone(generated);
    for (const entries of Object.values(earlier.hooks)) {
      for (const hook of entries.flatMap((entry) => entry.hooks)) {
        const walk = '[ ! -e "$repo_root/.git" ];';
        expect(hook.command).toContain(walk);
        hook.command = hook.command!.replace(
          walk,
          '[ ! -e "$repo_root/.git" ] && [ ! -f "$repo_root/.codex/hooks.json" ];',
        );
      }
    }
    expect(commands(earlier, 'PostToolUse')).toEqual([FSQLITE_CODEX_CLOSING_COMMAND]);
    await writeJson('.codex/hooks.json', earlier);
    expect(codexCheck()?.status).toBe('warn');

    const result = runTbd(['setup', '--auto', '--surfaces=codex']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(CODEX_REVIEW_NOTICE);
    expect(await readJson('.codex/hooks.json')).toEqual(generated);
    expect(codexCheck()?.status).toBe('ok');
  });
});
