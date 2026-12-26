/**
 * Integration tests for tbd setup flows.
 * Tests fresh setup, beads migration, already initialized, and outside git repo scenarios.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm, mkdir, writeFile, readFile, access, realpath, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { subprocessTestTimeout } from './test-helpers.js';
import { CURRENT_FORMAT } from '../src/lib/tbd-format.js';
import { DEFAULT_MAX_BODY_BYTES } from '../src/lib/settings.js';
import { AGENT_INTEGRATION_FORMAT } from '../src/lib/integration-paths.js';
import { TBD_INSTALL_COMMAND } from '../src/lib/install-advice.js';
import { refreshSetupConfig } from '../src/cli/commands/setup.js';
import { PINNED_NPM_VERSION, VERSION } from '../src/cli/lib/version.js';
import * as dataContext from '../src/cli/lib/data-context.js';
import * as configFile from '../src/file/config.js';
import * as commonDirLayout from '../src/file/common-dir-layout.js';
import * as paths from '../src/lib/paths.js';

const itUnix = process.platform === 'win32' ? it.skip : it;

describe('setup flows', { timeout: subprocessTestTimeout() }, () => {
  let tempDir: string;
  const tbdBin = join(__dirname, '..', 'dist', 'bin.mjs');

  beforeEach(async () => {
    // Use realpath to resolve any symlinks (important for macOS where /tmp is symlinked)
    const rawTempDir = await mkdtemp(join(tmpdir(), 'tbd-setup-test-'));
    tempDir = await realpath(rawTempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  /**
   * Helper to run tbd command in temp directory.
   */
  function runTbd(
    args: string[],
    cwd = tempDir,
    extraEnv: Record<string, string> = {},
  ): { stdout: string; stderr: string; status: number } {
    const result = spawnSync('node', [tbdBin, ...args], {
      cwd,
      encoding: 'utf-8',
      env: { ...process.env, FORCE_COLOR: '0', CLAUDE_CODE: '1', ...extraEnv },
    });
    return {
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      status: result.status ?? 1,
    };
  }

  /**
   * Initialize git repo in temp directory.
   */
  function initGitRepo(): void {
    execSync('git init --initial-branch=main', { cwd: tempDir });
    execSync('git config user.email "test@example.com"', { cwd: tempDir });
    execSync('git config user.name "Test"', { cwd: tempDir });
  }

  describe('tbd setup without flags', () => {
    it('shows help message with mode requirement', () => {
      initGitRepo();
      const result = runTbd(['setup']);

      expect(result.stdout).toContain('--auto');
      expect(result.stdout).toContain('--from-beads');
      // The --interactive flag was removed (never had prompts; agents are the operators).
      expect(result.stdout).not.toContain('--interactive');
    });

    it('rejects the removed --interactive flag', () => {
      initGitRepo();
      const result = runTbd(['setup', '--interactive']);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("unknown option '--interactive'");
    });
  });

  describe('fresh repo setup', () => {
    it('tbd setup --auto requires --prefix flag', () => {
      initGitRepo();

      // No --prefix provided, no beads to migrate from
      const result = runTbd(['setup', '--auto']);

      // Should fail with helpful error message
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('--prefix');
      expect(result.stderr).toContain('required');
    });

    it('tbd setup --auto --prefix=custom uses provided prefix', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=custom']);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('custom');

      // Verify prefix in config
      const { readConfig } = await import('../src/file/config.js');
      const config = await readConfig(tempDir);
      expect(config.display.id_prefix).toBe('custom');
    });

    itUnix('keeps post-setup commands on the running CLI version', async () => {
      initGitRepo();
      const fakeBin = join(tempDir, 'foreign-bin');
      const marker = join(tempDir, 'foreign-tbd-was-run');
      await mkdir(fakeBin);
      await writeFile(
        join(fakeBin, 'tbd'),
        '#!/bin/bash\nprintf "invoked\\n" > "$TBD_FOREIGN_MARKER"\nexit 99\n',
      );
      await chmod(join(fakeBin, 'tbd'), 0o755);

      const result = runTbd(['setup', '--auto', '--prefix=test'], tempDir, {
        PATH: `${fakeBin}${delimiter}${process.env.PATH ?? ''}`,
        TBD_FOREIGN_MARKER: marker,
      });

      expect(result.status).toBe(0);
      await expect(access(marker)).rejects.toThrow();
      const config = await readFile(join(tempDir, '.tbd', 'config.yml'), 'utf8');
      expect(config).toContain(`tbd_format: ${CURRENT_FORMAT}`);
    });

    it('bootstraps from prime, then offers the setup shortcut', () => {
      initGitRepo();

      const beforeSetupShortcut = runTbd(['shortcut', 'setup-tbd']);
      expect(beforeSetupShortcut.status).not.toBe(0);
      expect(beforeSetupShortcut.stderr).toContain("run 'tbd setup --auto --prefix=<name>' first");

      const prime = runTbd(['prime']);
      expect(prime.status).toBe(0);
      expect(prime.stdout).toContain('```bash\ntbd setup --auto --prefix=<name>\n```');
      expect(prime.stdout).toContain('Never guess a prefix');
      expect(prime.stdout).toContain('After setup, run `tbd shortcut setup-tbd`');

      const result = runTbd(['setup', '--auto', '--prefix=test']);

      expect(result.status).toBe(0);
      // Should show What's Next guidance with natural language framing
      expect(result.stdout).toContain("WHAT'S NEXT");
      expect(result.stdout).toContain('Try saying things like:');
      expect(result.stdout).toContain("There's a bug where");
      expect(result.stdout).toContain("Let's plan a new feature");
      expect(result.stdout).toContain('Show my beads in a browser');
      expect(result.stdout).toContain('Commit this code');
      expect(result.stdout).toContain('Set up Linear');
      expect(result.stdout).toContain('Add my Linear key');
      expect(result.stdout).toContain('"Set up tbd"');
      expect(result.stdout).toContain('"Make sure PR #12 is reviewed and merged"');
      // The agent is routed to the setup process, which asks about every unanswered policy.
      expect(result.stdout).toContain(
        'Agent: run `tbd shortcut setup-tbd` to finish setting up tbd with the user.',
      );
      expect(result.stdout).toContain(
        '9 policies are unanswered; setup-tbd asks the user about them.',
      );

      const setupShortcut = runTbd(['shortcut', 'setup-tbd']);
      expect(setupShortcut.status).toBe(0);
      expect(setupShortcut.stdout).toContain('## 1. Check the CLI, and Install Only If Needed');

      const integrationStatus = runTbd(['integration', 'status', '--offline']);
      expect(integrationStatus.status).toBe(0);
      expect(integrationStatus.stdout).toContain('tbd shortcut setup-linear');
    });

    it('installs portable Agent Skill without Claude allowed-tools and Claude mirror with it', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      const portablePath = join(tempDir, '.agents/skills/tbd/SKILL.md');
      const mirrorPath = join(tempDir, '.claude/skills/tbd/SKILL.md');

      const portable = await readFile(portablePath, 'utf-8');
      expect(portable).toContain('name:');
      expect(portable).not.toContain('allowed-tools:');
      expect(portable).toContain('DO NOT EDIT');
      expect(portable).toContain('viewing beads in a live browser');
      expect(portable).toContain('Show my beads in a browser');
      expect(portable).toContain('tbd web --open');
      expect(portable).toContain('tbd web <path> --open');
      expect(portable).toContain('viewer, not an editor');
      expect(portable).toContain('tbd shortcut setup-linear');
      expect(portable).toContain('Add my Linear key');

      // The Claude mirror keeps Claude-specific allowed-tools while sharing the exact same body.
      const mirror = await readFile(mirrorPath, 'utf-8');
      expect(mirror).toContain('allowed-tools: Bash(tbd:*) Read Write');
      const stripFm = (s: string) => s.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
      expect(stripFm(portable)).toBe(stripFm(mirror));

      // Repeated setup and doctor both stay clean with split frontmatter.
      const rerun = runTbd(['setup', '--auto']);
      expect(rerun.status, rerun.stderr).toBe(0);
      const doctor = runTbd(['doctor', '--json']);
      expect(doctor.status, doctor.stderr).toBe(0);
      const report = JSON.parse(doctor.stdout) as {
        integrationChecks: { name: string; status: string }[];
      };
      expect(report.integrationChecks.find((c) => c.name === 'Portable Agent Skill')?.status).toBe(
        'ok',
      );
      expect(report.integrationChecks.find((c) => c.name === 'Claude Code skill')?.status).toBe(
        'ok',
      );
    });

    it('refuses to overwrite a generated skill written by a newer tbd', async () => {
      initGitRepo();

      // Plant a skill stamped with a future integration format.
      const portablePath = join(tempDir, '.agents/skills/tbd/SKILL.md');
      await mkdir(join(tempDir, '.agents/skills/tbd'), { recursive: true });
      await writeFile(
        portablePath,
        '---\nname: tbd\n---\n' +
          "<!-- DO NOT EDIT: Generated by tbd setup (format=f999).\nRun 'tbd setup' to update.\n-->\n\nFuture skill.\n",
      );

      const result = runTbd(['setup', '--auto', '--prefix=test']);

      // Hard stop with an actionable upgrade message; the newer skill is preserved.
      expect(result.status).not.toBe(0);
      expect(result.stderr + result.stdout).toContain('newer tbd');
      expect(result.stderr + result.stdout).toContain(TBD_INSTALL_COMMAND);

      const preserved = await readFile(portablePath, 'utf-8');
      expect(preserved).toContain('format=f999');
      expect(preserved).toContain('Future skill.');
    });
  });

  describe('AGENTS.md compact managed block', () => {
    it('writes a compact, format-stamped block instead of the full skill', async () => {
      initGitRepo();

      // CODEX_* env makes setup write the AGENTS.md managed block.
      const result = runTbd(['setup', '--auto', '--prefix=test'], tempDir, {
        CODEX_HOME: tempDir,
      });
      expect(result.status).toBe(0);

      const agents = await readFile(join(tempDir, 'AGENTS.md'), 'utf-8');
      // The block carries the generated integration format, not the repository format.
      expect(agents).toContain(
        `<!-- BEGIN TBD INTEGRATION format=${AGENT_INTEGRATION_FORMAT} surface=agents-md -->`,
      );
      expect(agents).not.toContain(`format=${CURRENT_FORMAT} `);
      expect(agents).toContain('tbd prime');
      expect(agents).toContain(
        'To create or update a pull request, run `tbd shortcut create-or-update-pr-simple`',
      );
      // Stacks are created only under the grant; the block states the condition,
      // says what to do without it, and links the policy guideline.
      expect(agents).toMatch(
        /`tbd shortcut stacked-prs` only when\s+`github-stacked-prs` is granted/u,
      );
      expect(agents).toContain('otherwise propose separate PRs');
      expect(agents).toContain('already stacked keeps its stack handling');
      expect(agents).toContain('not a formal stack');
      expect(agents).toContain('check the project’s\n  policy grants with `tbd policy show`');
      expect(agents).toContain('tbd guidelines agent-policy-grants');
      expect(agents).not.toContain(
        'For pull requests, run `tbd shortcut create-or-update-pr-simple`',
      );

      const block = agents.slice(
        agents.indexOf('<!-- BEGIN TBD INTEGRATION'),
        agents.indexOf('<!-- END TBD INTEGRATION -->'),
      );
      // The compact block must NOT embed the full skill body (which the old
      // pre-versioning block did — e.g. the Session Closing Protocol section).
      expect(block).not.toContain('Session Closing Protocol');
      // Compact: the managed block stays well under the AGENTS.md budget.
      expect(block.split('\n').length).toBeLessThan(80);
    });
  });

  describe('Codex hooks install', () => {
    it('installs .codex/hooks.json and scripts that never reference .claude', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test'], tempDir, {
        CODEX_HOME: tempDir,
      });
      expect(result.status).toBe(0);

      const hooksRaw = await readFile(join(tempDir, '.codex/hooks.json'), 'utf-8');
      const hooks = JSON.parse(hooksRaw) as {
        hooks: Record<string, { hooks: { command: string }[] }[]>;
      };

      const allCommands = Object.values(hooks.hooks)
        .flat()
        .flatMap((entry) => entry.hooks.map((h) => h.command));

      // SessionStart runs the session script; PreCompact passes --brief.
      expect(allCommands.some((c) => c.includes('.codex/tbd-session.sh'))).toBe(true);
      expect(allCommands.some((c) => c.includes('--brief'))).toBe(true);
      expect(allCommands.some((c) => c.includes('tbd-closing-reminder.sh'))).toBe(true);

      // Codex hooks must never reach into the Claude install.
      for (const command of allCommands) {
        expect(command).not.toContain('.claude/');
      }

      // The referenced scripts exist.
      await access(join(tempDir, '.codex/tbd-session.sh'));
      await access(join(tempDir, '.codex/tbd-closing-reminder.sh'));

      const ghScript = await readFile(join(tempDir, '.codex/ensure-gh-cli.sh'), 'utf-8');
      expect(ghScript).toContain('GH_SKILL_AGENT="${GH_SKILL_AGENT:-codex}"');
      expect(ghScript).not.toContain('GH_SKILL_AGENT="${GH_SKILL_AGENT:-claude-code}"');
    });

    it('does not duplicate Codex hook entries on repeated setup', async () => {
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test'], tempDir, { CODEX_HOME: tempDir });
      runTbd(['setup', '--auto'], tempDir, { CODEX_HOME: tempDir });

      const hooks = JSON.parse(await readFile(join(tempDir, '.codex/hooks.json'), 'utf-8')) as {
        hooks: Record<string, { hooks: { command: string }[] }[]>;
      };
      const sessionTbdEntries = (hooks.hooks.SessionStart ?? []).filter((entry) =>
        entry.hooks.some((h) => h.command.includes('tbd-session.sh')),
      );
      expect(sessionTbdEntries.length).toBe(1);
    });
  });

  describe('upgrade of an older .claude-only install', () => {
    it('adds the portable skill while preserving the Claude mirror', async () => {
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test']);

      // Simulate an old install that only has the Claude surface by removing the
      // portable skill, then re-running setup.
      await rm(join(tempDir, '.agents'), { recursive: true, force: true });
      await access(join(tempDir, '.claude/skills/tbd/SKILL.md'));

      const result = runTbd(['setup', '--auto']);
      expect(result.status).toBe(0);

      // Portable skill is restored and the Claude mirror is still present.
      await access(join(tempDir, '.agents/skills/tbd/SKILL.md'));
      await access(join(tempDir, '.claude/skills/tbd/SKILL.md'));
    });
  });

  describe('integration format guard (self-upgrade safety)', () => {
    it('self-upgrades a legacy unversioned AGENTS.md block in place', async () => {
      initGitRepo();
      // Simulate an old generated block with no integration-format metadata.
      await writeFile(
        join(tempDir, 'AGENTS.md'),
        '# Project Instructions for AI Agents\n\n' +
          '<!-- BEGIN TBD INTEGRATION -->\n## tbd\n\nOld full block content here.\n' +
          '<!-- END TBD INTEGRATION -->\n\n## My Notes\n\nKeep me.\n',
      );

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      const agents = await readFile(join(tempDir, 'AGENTS.md'), 'utf-8');
      // Upgraded to the versioned compact block...
      expect(agents).toContain(`format=${AGENT_INTEGRATION_FORMAT}`);
      // ...while preserving user content outside the managed region.
      expect(agents).toContain('## My Notes');
      expect(agents).toContain('Keep me.');
    });

    it('upgrades an AGENTS.md block stamped by the last pre-split release in place', async () => {
      initGitRepo();
      // tbd 0.9.0 stamped the repository format (f08) into the block. That is below the
      // integration format, so this release rewrites the block rather than refusing.
      await writeFile(
        join(tempDir, 'AGENTS.md'),
        '# Project Instructions for AI Agents\n\n' +
          `<!-- BEGIN TBD INTEGRATION format=${CURRENT_FORMAT} surface=agents-md -->\n` +
          '## tbd\n\nBlock written by tbd 0.9.0.\n' +
          '<!-- END TBD INTEGRATION -->\n\n## My Notes\n\nKeep me.\n',
      );

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      const agents = await readFile(join(tempDir, 'AGENTS.md'), 'utf-8');
      expect(agents).toContain(`format=${AGENT_INTEGRATION_FORMAT}`);
      expect(agents).not.toContain(`format=${CURRENT_FORMAT} `);
      expect(agents).not.toContain('Block written by tbd 0.9.0.');
      expect(agents).toContain('## My Notes');
      expect(agents).toContain('Keep me.');
    });

    it('upgrades an f100 AGENTS.md block in place and keeps its grants', async () => {
      initGitRepo();
      // tbd 0.10.0 and 0.11.0 stamped f100. That is below the integration format, so this
      // release restamps the block and carries the recorded grants over unchanged.
      expect(runTbd(['setup', '--auto', '--prefix=test', '--policies=recommended']).status).toBe(0);
      const current = await readFile(join(tempDir, 'AGENTS.md'), 'utf-8');
      const grants = current.slice(current.indexOf('<!-- BEGIN TBD POLICY GRANTS'));
      expect(grants).toContain('<!-- END TBD POLICY GRANTS -->');
      await writeFile(
        join(tempDir, 'AGENTS.md'),
        current.replace(`format=${AGENT_INTEGRATION_FORMAT} `, 'format=f100 '),
      );

      const result = runTbd(['setup', '--auto']);
      expect(result.status, result.stderr).toBe(0);
      expect(await readFile(join(tempDir, 'AGENTS.md'), 'utf-8')).toBe(current);
    });

    it('refuses to overwrite an AGENTS.md written by a newer tbd', async () => {
      initGitRepo();
      await writeFile(
        join(tempDir, 'AGENTS.md'),
        '# Project Instructions for AI Agents\n\n' +
          '<!-- BEGIN TBD INTEGRATION format=f999 surface=agents-md -->\n' +
          '## tbd\n\nFuture block.\n' +
          '<!-- END TBD INTEGRATION -->\n',
      );

      const result = runTbd(['setup', '--auto', '--prefix=test']);

      // Hard stop with an actionable upgrade message; the newer block is preserved.
      expect(result.status).not.toBe(0);
      expect(result.stderr + result.stdout).toContain('newer tbd');
      expect(result.stderr + result.stdout).toContain(TBD_INSTALL_COMMAND);

      const agents = await readFile(join(tempDir, 'AGENTS.md'), 'utf-8');
      expect(agents).toContain('format=f999');
      expect(agents).toContain('Future block.');
    });
  });

  describe('--surfaces selector', () => {
    it('default (no --surfaces) installs all seven default surfaces (without opt-in gemini)', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      await access(join(tempDir, '.agents/skills/tbd/SKILL.md'));
      await access(join(tempDir, 'AGENTS.md'));
      await access(join(tempDir, '.claude/settings.json'));
      await access(join(tempDir, '.claude/agents/tbd-strong.md'));
      await access(join(tempDir, '.codex/hooks.json'));
      await access(join(tempDir, '.codex/agents/tbd-strong.toml'));
      await access(join(tempDir, '.agents/hooks.json'));
      await expect(access(join(tempDir, '.gemini/settings.json'))).rejects.toThrow();
    });

    it('--surfaces=portable keeps formal stack guidance without AGENTS.md', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=portable']);
      expect(result.status).toBe(0);

      const skill = await readFile(join(tempDir, '.agents/skills/tbd/SKILL.md'), 'utf-8');
      expect(skill).toContain('tbd shortcut create-or-update-pr-simple');
      expect(skill).toContain('tbd shortcut stacked-prs');
      expect(skill).toContain('Chained branch bases alone are not a formal GitHub stack');
      expect(skill).toMatch(/link and verify the PRs with\s+`gh stack`/u);
      await expect(access(join(tempDir, 'AGENTS.md'))).rejects.toThrow();
    });

    it('--surfaces=codex installs only the Codex hooks surface', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=codex']);
      expect(result.status).toBe(0);

      // Codex hooks present; every other surface suppressed, including the
      // Codex tier agents, which are a separate surface.
      await access(join(tempDir, '.codex/hooks.json'));
      await expect(access(join(tempDir, '.codex/agents'))).rejects.toThrow();
      await expect(access(join(tempDir, 'AGENTS.md'))).rejects.toThrow();
      await expect(access(join(tempDir, '.claude/settings.json'))).rejects.toThrow();
      await expect(access(join(tempDir, '.agents/skills/tbd/SKILL.md'))).rejects.toThrow();
    });

    it('--surfaces=agents-md,portable installs only those two (codex hooks split off)', async () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=agents-md,portable']);
      expect(result.status).toBe(0);

      await access(join(tempDir, 'AGENTS.md'));
      await access(join(tempDir, '.agents/skills/tbd/SKILL.md'));
      // agents-md is independent of the codex hooks surface.
      await expect(access(join(tempDir, '.codex/hooks.json'))).rejects.toThrow();
      await expect(access(join(tempDir, '.claude/settings.json'))).rejects.toThrow();
    });

    it('rejects an unknown surface id', () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test', '--surfaces=bogus']);
      expect(result.status).not.toBe(0);
      expect(result.stderr + result.stdout).toContain('Unknown surface');
    });
  });

  describe('already initialized repo', () => {
    it('reports existing initialization status', () => {
      initGitRepo();

      // First initialize
      runTbd(['setup', '--auto', '--prefix=test']);

      // Try to setup again
      const result = runTbd(['setup', '--auto']);

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('tbd initialized');
    });

    it('reports a same-format setup version upgrade once with the commit action', async () => {
      initGitRepo();
      expect(runTbd(['setup', '--auto', '--prefix=test']).status).toBe(0);

      const configPath = join(tempDir, '.tbd', 'config.yml');
      const initialConfig = await readFile(configPath, 'utf-8');
      const runningVersion = /^tbd_version:\s+(.+)$/mu.exec(initialConfig)?.[1];
      expect(runningVersion).toBeDefined();
      await writeFile(configPath, initialConfig.split(runningVersion!).join('0.0.0'));

      const upgraded = runTbd(['setup', '--auto']);
      expect(upgraded.status).toBe(0);
      expect(upgraded.stdout).toContain(`Recorded tbd setup version 0.0.0 → ${runningVersion}`);
      expect(upgraded.stdout).toContain('Review and commit the generated repository changes.');
      // The upgrade routes the agent to the setup process and counts unanswered policies.
      expect(upgraded.stdout).toContain(
        [
          'All set!',
          '',
          "WHAT'S NEXT",
          '',
          '  Agent: run `tbd shortcut setup-tbd` to review this upgrade with the user.',
          '  9 policies are unanswered; setup-tbd asks the user about them.',
        ].join('\n'),
      );

      const repeated = runTbd(['setup', '--auto']);
      expect(repeated.status).toBe(0);
      expect(repeated.stdout).not.toContain('Recorded tbd setup version');
      expect(repeated.stdout).not.toContain('setup-tbd');
    });
  });

  describe('docs summary', () => {
    // The zero-fork menu, verbatim. Wording is shared with the bare `tbd docs`
    // overview (src/cli/lib/docs-menu.ts); the count is masked because the
    // bundled-doc inventory grows over time.
    const zeroForkMenu = [
      'Docs: [N] docs available in the cache (.tbd/docs/, gitignored); none forked into the repo.',
      '  Guidelines are active from the cache. Three postures, all serving the same docs:',
      '  Hidden (default):  keep the cache as-is; zero repo footprint',
      '  Curated:           tbd docs fork <name> [...]  fork chosen docs into docs/tbd/',
      '                     tbd docs fork --category=<name>  (general, typescript, python, rust, convex, desktop)',
      '  Everything:        tbd docs fork --all         all docs, visible and editable',
      '  Browse / read: tbd docs list / tbd docs show <name>',
    ].join('\n');

    it('shows the three-posture menu when nothing is forked', () => {
      initGitRepo();

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      const masked = result.stdout.replace(/Docs: \d+ docs available/, 'Docs: [N] docs available');
      expect(masked).toContain(zeroForkMenu);
    });

    it('reports fork count and pending updates instead of the menu', async () => {
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test']);

      const forkResult = runTbd(['docs', 'fork', 'python-rules']);
      expect(forkResult.status).toBe(0);

      // Forks current: one line, no update nudge, no posture menu.
      const current = runTbd(['setup', '--auto']);
      expect(current.status).toBe(0);
      expect(current.stdout).toContain('Docs: 1 forked into docs/tbd/.');
      expect(current.stdout).not.toContain('upstream updates');
      expect(current.stdout).not.toContain('Three postures');

      // Mark the fork stale (as after a tbd upgrade): its recorded base no
      // longer matches the cache content.
      const manifestPath = join(tempDir, '.tbd', 'doc-forks', 'forks.yml');
      const manifest = await readFile(manifestPath, 'utf-8');
      await writeFile(
        manifestPath,
        manifest.replace(/base_hash: sha256:[0-9a-f]+/, `base_hash: sha256:${'0'.repeat(64)}`),
      );

      const stale = runTbd(['setup', '--auto']);
      expect(stale.status).toBe(0);
      expect(stale.stdout).toContain(
        "Docs: 1 forked into docs/tbd/. 1 have upstream updates; run 'tbd docs update'.",
      );

      // Reporting only: setup must never write the fork dir or its manifest.
      expect(await readFile(manifestPath, 'utf-8')).toContain(`sha256:${'0'.repeat(64)}`);
    });
  });

  describe('beads migration', { timeout: subprocessTestTimeout() }, () => {
    it('detects beads and offers migration', async () => {
      initGitRepo();

      // Create mock beads structure
      const beadsDir = join(tempDir, '.beads');
      await mkdir(beadsDir, { recursive: true });
      await writeFile(join(beadsDir, 'config.yaml'), 'display:\n  id_prefix: oldproj\n');
      await writeFile(join(beadsDir, 'issues.jsonl'), '');

      const result = runTbd(['setup', '--auto']);

      expect(result.status).toBe(0);
      // Should detect and migrate from beads
      expect(result.stdout).toContain('Beads detected');
    });

    it('uses beads prefix during migration', async () => {
      initGitRepo();

      // Create mock beads structure with prefix
      const beadsDir = join(tempDir, '.beads');
      await mkdir(beadsDir, { recursive: true });
      await writeFile(join(beadsDir, 'config.yaml'), 'display:\n  id_prefix: mylegacy\n');
      await writeFile(join(beadsDir, 'issues.jsonl'), '');

      const result = runTbd(['setup', '--auto']);

      expect(result.status).toBe(0);

      // Verify prefix from beads was used
      const { readConfig } = await import('../src/file/config.js');
      const config = await readConfig(tempDir);
      expect(config.display.id_prefix).toBe('mylegacy');
    });

    it.each([
      ['missing', undefined],
      ['malformed', '{not json}'],
      [
        'unsupported kind',
        JSON.stringify({ id: 'oldproj-deci', title: 'Decision', type: 'decision' }),
      ],
      ['oversized title', JSON.stringify({ id: 'oldproj-work', title: 'x'.repeat(501) })],
      [
        'oversized body',
        JSON.stringify({
          id: 'oldproj-work',
          title: 'Work',
          description: 'x'.repeat(DEFAULT_MAX_BODY_BYTES + 1),
        }),
      ],
    ])(
      'keeps Beads active and avoids initialization for a %s export',
      async (_problem, contents) => {
        initGitRepo();
        const beadsDir = join(tempDir, '.beads');
        await mkdir(beadsDir);
        await writeFile(join(beadsDir, 'config.yaml'), 'display:\n  id_prefix: oldproj\n');
        if (contents !== undefined) {
          await writeFile(join(beadsDir, 'issues.jsonl'), contents + '\n');
        }
        const result = runTbd(['setup', '--from-beads']);
        expect(result.status).not.toBe(0);
        expect(result.stdout).not.toContain('Setup complete');
        await expect(access(beadsDir)).resolves.toBeUndefined();
        await expect(access(join(tempDir, '.beads-disabled'))).rejects.toThrow();
        await expect(access(join(tempDir, '.tbd/config.yml'))).rejects.toThrow();
      },
    );

    it('keeps Beads active after a required setup write fails and resumes on retry', async () => {
      initGitRepo();
      const beadsDir = join(tempDir, '.beads');
      await mkdir(beadsDir);
      await writeFile(join(beadsDir, 'config.yaml'), 'display:\n  id_prefix: oldproj\n');
      await writeFile(
        join(beadsDir, 'issues.jsonl'),
        JSON.stringify({
          id: 'oldproj-work',
          title: 'Survives the failed migration',
          status: 'open',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        }) + '\n',
      );
      // Portable skill installation cannot create directories through this file.
      await writeFile(join(tempDir, '.agents'), 'occupied');
      const failed = runTbd(['setup', '--from-beads', '--surfaces=portable']);
      expect(failed.status).not.toBe(0);
      expect(failed.stdout).not.toContain('Setup complete');
      await expect(access(beadsDir)).resolves.toBeUndefined();
      await expect(access(join(tempDir, '.beads-disabled'))).rejects.toThrow();
      const before = runTbd(['list', '--all', '--json']);
      expect(before.status).toBe(0);
      expect(JSON.parse(before.stdout)).toHaveLength(1);

      await rm(join(tempDir, '.agents'));
      const retried = runTbd(['setup', '--from-beads', '--surfaces=portable']);
      expect(retried.status).toBe(0);
      await expect(access(beadsDir)).rejects.toThrow();
      await expect(access(join(tempDir, '.beads-disabled'))).resolves.toBeUndefined();
      const after = runTbd(['list', '--all', '--json']);
      expect(after.status).toBe(0);
      expect(JSON.parse(after.stdout)).toEqual(JSON.parse(before.stdout));
    });

    it('does not replace an existing Beads archive or report successful migration', async () => {
      initGitRepo();
      await mkdir(join(tempDir, '.beads'));
      await writeFile(join(tempDir, '.beads/config.yaml'), 'display:\n  id_prefix: oldproj\n');
      await writeFile(join(tempDir, '.beads/issues.jsonl'), '');
      await mkdir(join(tempDir, '.beads-disabled'));
      await writeFile(join(tempDir, '.beads-disabled/prior'), 'previous export');
      const result = runTbd(['setup', '--from-beads', '--surfaces=agents-md']);
      expect(result.status).not.toBe(0);
      expect(result.stdout).not.toContain('Setup complete');
      await expect(access(join(tempDir, '.beads'))).resolves.toBeUndefined();
      expect(await readFile(join(tempDir, '.beads-disabled/prior'), 'utf8')).toBe(
        'previous export',
      );
    });

    itUnix('keeps import and dashboard commands on the running CLI version', async () => {
      initGitRepo();
      const beadsDir = join(tempDir, '.beads');
      await mkdir(beadsDir, { recursive: true });
      await writeFile(join(beadsDir, 'config.yaml'), 'display:\n  id_prefix: oldproj\n');
      await writeFile(join(beadsDir, 'issues.jsonl'), '');

      const fakeBin = join(tempDir, 'foreign-bin');
      const marker = join(tempDir, 'foreign-tbd-was-run');
      await mkdir(fakeBin);
      await writeFile(
        join(fakeBin, 'tbd'),
        '#!/bin/bash\nprintf "invoked\\n" > "$TBD_FOREIGN_MARKER"\nexit 99\n',
      );
      await chmod(join(fakeBin, 'tbd'), 0o755);

      const result = runTbd(['setup', '--auto'], tempDir, {
        PATH: `${fakeBin}${delimiter}${process.env.PATH ?? ''}`,
        TBD_FOREIGN_MARKER: marker,
      });

      expect(result.status).toBe(0);
      await expect(access(marker)).rejects.toThrow();
      await expect(access(join(tempDir, '.beads-disabled'))).resolves.not.toThrow();
    });
  });

  describe('outside git repo', () => {
    it('fails with helpful error when not in git repo', () => {
      // Don't initialize git
      const result = runTbd(['setup', '--auto', '--prefix=test']);

      expect(result.status).not.toBe(0);
      // Should show error about git
    });
  });

  describe('surgical init', () => {
    it('tbd init creates only .tbd directory', async () => {
      initGitRepo();

      const result = runTbd(['init', '--prefix=surgical']);

      expect(result.status).toBe(0);

      // Should have created .tbd directory
      await expect(access(join(tempDir, '.tbd'))).resolves.not.toThrow();
    });

    it('tbd init requires --prefix', () => {
      initGitRepo();

      const result = runTbd(['init']);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('--prefix');
    });

    it('tbd init from subdirectory creates .tbd at git root', async () => {
      initGitRepo();

      // Create a nested subdirectory
      const subdir = join(tempDir, 'src', 'components');
      await mkdir(subdir, { recursive: true });

      // Run tbd init from subdirectory
      const result = runTbd(['init', '--prefix=subtest'], subdir);

      expect(result.status).toBe(0);

      // .tbd should be at git root, NOT in subdirectory
      await expect(access(join(tempDir, '.tbd'))).resolves.not.toThrow();

      // Verify .tbd is NOT in subdirectory
      await expect(access(join(subdir, '.tbd'))).rejects.toThrow();
    });

    it('tbd init fails outside git repository', () => {
      // Don't init git repo - just use bare temp dir
      const result = runTbd(['init', '--prefix=nogit']);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Not a git repository');
    });
  });

  describe('legacy cleanup', { timeout: subprocessTestTimeout(30_000) }, () => {
    it('removes legacy tbd scripts from .claude/scripts/', async () => {
      initGitRepo();

      // Create legacy script structure
      const scriptsDir = join(tempDir, '.claude', 'scripts');
      await mkdir(scriptsDir, { recursive: true });
      await writeFile(join(scriptsDir, 'setup-tbd.sh'), '#!/bin/bash\necho "legacy"');
      await writeFile(join(scriptsDir, 'ensure-tbd-cli.sh'), '#!/bin/bash\necho "legacy"');
      await writeFile(join(scriptsDir, 'other-script.sh'), '#!/bin/bash\necho "keep"');

      // Initialize first (needed for setup to work)
      runTbd(['init', '--prefix=test']);

      // Run setup which should clean up legacy scripts
      const result = runTbd(['setup', '--auto']);

      expect(result.status).toBe(0);

      // Legacy scripts should be removed
      await expect(access(join(scriptsDir, 'setup-tbd.sh'))).rejects.toThrow();
      await expect(access(join(scriptsDir, 'ensure-tbd-cli.sh'))).rejects.toThrow();

      // Non-tbd scripts should remain
      await expect(access(join(scriptsDir, 'other-script.sh'))).resolves.not.toThrow();
    });

    it('removes legacy hook entries from project settings.json', async () => {
      const { readFile } = await import('node:fs/promises');
      initGitRepo();

      // Create legacy project settings with old hook entries
      const settingsDir = join(tempDir, '.claude');
      await mkdir(settingsDir, { recursive: true });
      await writeFile(
        join(settingsDir, 'settings.json'),
        JSON.stringify(
          {
            hooks: {
              SessionStart: [
                {
                  matcher: '',
                  hooks: [
                    {
                      type: 'command',
                      command: 'bash .claude/scripts/ensure-tbd-cli.sh',
                    },
                  ],
                },
                {
                  matcher: '',
                  hooks: [
                    {
                      type: 'command',
                      command: 'bash .claude/scripts/ensure-gh-cli.sh',
                    },
                  ],
                },
              ],
            },
          },
          null,
          2,
        ),
      );

      // Initialize first
      runTbd(['init', '--prefix=test']);

      // Run setup which should clean up legacy hooks
      const result = runTbd(['setup', '--auto']);

      expect(result.status).toBe(0);

      // Check settings.json was cleaned up
      const settingsContent = await readFile(join(settingsDir, 'settings.json'), 'utf-8');
      const settings = JSON.parse(settingsContent);

      // Legacy tbd hooks should be removed but gh-cli hook should remain
      const sessionStartHooks = settings.hooks?.SessionStart ?? [];
      const hasLegacyTbdHook = sessionStartHooks.some((h: { hooks?: { command?: string }[] }) =>
        h.hooks?.some((hook) => hook.command?.includes('ensure-tbd')),
      );
      expect(hasLegacyTbdHook).toBe(false);

      // gh-cli hook should still be there
      const hasGhCliHook = sessionStartHooks.some((h: { hooks?: { command?: string }[] }) =>
        h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
      );
      expect(hasGhCliHook).toBe(true);
    });

    it('cleans up legacy scripts during fresh setup', async () => {
      initGitRepo();

      // Create legacy script
      const scriptsDir = join(tempDir, '.claude', 'scripts');
      await mkdir(scriptsDir, { recursive: true });
      await writeFile(join(scriptsDir, 'setup-tbd.sh'), '#!/bin/bash\necho "legacy"');

      // Verify script exists before setup
      await expect(access(join(scriptsDir, 'setup-tbd.sh'))).resolves.not.toThrow();

      // Run fresh setup (not already initialized) to trigger cleanup
      const result = runTbd(['setup', '--auto', '--prefix=test']);

      expect(result.status).toBe(0);

      // Verify script was removed during setup
      await expect(access(join(scriptsDir, 'setup-tbd.sh'))).rejects.toThrow();
    });
  });

  describe('closing-reminder hook', () => {
    it('invokes the hook via bash and hardens the generated script', async () => {
      initGitRepo();
      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      // The PostToolUse entry must invoke via bash so the hook still runs
      // when a checkout drops the script's executable bit.
      const settings = JSON.parse(
        await readFile(join(tempDir, '.claude', 'settings.json'), 'utf-8'),
      );
      const postToolUse = settings.hooks?.PostToolUse ?? [];
      const commands = postToolUse.flatMap((h: { hooks?: { command?: string }[] }) =>
        (h.hooks ?? []).map((hook) => hook.command),
      );
      expect(commands).toContain(
        'bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/tbd-closing-reminder.sh',
      );

      // Both generated scripts resolve the repo root from their own location (no git,
      // no jq), probe the local CLI's format compatibility, and read an exact fallback
      // from config without embedding a release number. hook-scripts.test.ts runs them.
      for (const rel of [
        '.claude/hooks/tbd-closing-reminder.sh',
        '.codex/tbd-closing-reminder.sh',
      ]) {
        const script = await readFile(join(tempDir, rel), 'utf-8');
        expect(script).toContain('script_path=${BASH_SOURCE[0]}');
        expect(script).not.toContain('git rev-parse --show-toplevel');
        expect(script).not.toContain('jq');
        expect(script).toContain('tbd config get tbd_format');
        expect(script).toContain('tbd_run_configured_fallback closing');
        expect(script).not.toMatch(/get-tbd@\d+\.\d+\.\d+/u);
      }
    });

    it('upgrades a stale un-prefixed PostToolUse entry on repeated setup', async () => {
      initGitRepo();

      // Simulate a repo configured by an older tbd: direct-exec command plus a
      // user-authored PostToolUse hook that must survive the upgrade.
      const settingsDir = join(tempDir, '.claude');
      await mkdir(settingsDir, { recursive: true });
      await writeFile(
        join(settingsDir, 'settings.json'),
        JSON.stringify(
          {
            hooks: {
              PostToolUse: [
                {
                  matcher: 'Bash',
                  hooks: [
                    {
                      type: 'command',
                      command: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/tbd-closing-reminder.sh',
                    },
                  ],
                },
                {
                  matcher: 'Bash',
                  hooks: [{ type: 'command', command: 'echo custom-post-hook' }],
                },
              ],
            },
          },
          null,
          2,
        ),
      );

      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      const settings = JSON.parse(await readFile(join(settingsDir, 'settings.json'), 'utf-8'));
      const postToolUse = settings.hooks?.PostToolUse ?? [];
      const reminderCommands = postToolUse
        .flatMap((h: { hooks?: { command?: string }[] }) =>
          (h.hooks ?? []).map((hook) => hook.command),
        )
        .filter((c: string | undefined) => c?.includes('tbd-closing-reminder'));

      // Exactly one entry, upgraded to the bash-prefixed command.
      expect(reminderCommands).toEqual([
        'bash "$CLAUDE_PROJECT_DIR"/.claude/hooks/tbd-closing-reminder.sh',
      ]);

      // The user's own PostToolUse hook is preserved.
      expect(
        postToolUse.some((h: { hooks?: { command?: string }[] }) =>
          h.hooks?.some((hook) => hook.command === 'echo custom-post-hook'),
        ),
      ).toBe(true);
    });
  });

  describe('gh CLI setup', () => {
    it('installs ensure-gh-cli.sh script and SessionStart hook by default', async () => {
      initGitRepo();
      const result = runTbd(['setup', '--auto', '--prefix=test']);
      expect(result.status).toBe(0);

      // Script file should exist
      const scriptPath = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      await expect(access(scriptPath)).resolves.not.toThrow();
      const scriptContent = await readFile(scriptPath, 'utf-8');
      expect(scriptContent).toContain('#!/bin/bash');
      expect(scriptContent).toContain('gh');

      // Project settings.json should have SessionStart hook for gh CLI
      const settingsPath = join(tempDir, '.claude', 'settings.json');
      const settings = JSON.parse(await readFile(settingsPath, 'utf-8'));
      const sessionStart = settings.hooks?.SessionStart ?? [];
      const hasGhHook = sessionStart.some((h: { hooks?: { command?: string }[] }) =>
        h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
      );
      expect(hasGhHook).toBe(true);
    });

    it('does not duplicate SessionStart hook on repeated setup', async () => {
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test']);
      runTbd(['setup', '--auto']); // second run

      const settingsPath = join(tempDir, '.claude', 'settings.json');
      const settings = JSON.parse(await readFile(settingsPath, 'utf-8'));
      const sessionStart = settings.hooks?.SessionStart ?? [];
      const ghHookCount = sessionStart.filter((h: { hooks?: { command?: string }[] }) =>
        h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
      ).length;
      expect(ghHookCount).toBe(1);
    });

    it('--no-gh-cli removes ensure-gh-cli.sh and SessionStart hook', async () => {
      initGitRepo();

      // First setup with gh CLI enabled (default)
      runTbd(['setup', '--auto', '--prefix=test']);
      const scriptPath = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      await expect(access(scriptPath)).resolves.not.toThrow();

      // Now disable
      const result = runTbd(['setup', '--auto', '--no-gh-cli']);
      expect(result.status).toBe(0);

      // Script should be removed
      await expect(access(scriptPath)).rejects.toThrow();

      // Hook should be removed from settings.json
      const settingsPath = join(tempDir, '.claude', 'settings.json');
      const settings = JSON.parse(await readFile(settingsPath, 'utf-8'));
      const sessionStart = settings.hooks?.SessionStart ?? [];
      const hasGhHook = sessionStart.some((h: { hooks?: { command?: string }[] }) =>
        h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
      );
      expect(hasGhHook).toBe(false);
    });

    it('respects use_gh_cli: false in config', async () => {
      initGitRepo();
      runTbd(['init', '--prefix=test']);

      // Manually set use_gh_cli: false in config
      const configPath = join(tempDir, '.tbd', 'config.yml');
      let configContent = await readFile(configPath, 'utf-8');
      configContent = configContent.replace(/settings:/, 'settings:\n  use_gh_cli: false');
      await writeFile(configPath, configContent);

      // Run setup — should NOT install gh CLI script
      runTbd(['setup', '--auto']);

      const scriptPath = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      await expect(access(scriptPath)).rejects.toThrow();
    });

    it('preserves use_gh_cli: false across setup runs', async () => {
      initGitRepo();

      // Setup with --no-gh-cli
      runTbd(['setup', '--auto', '--prefix=test', '--no-gh-cli']);

      // Verify config has use_gh_cli: false
      const configPath = join(tempDir, '.tbd', 'config.yml');
      const configContent = await readFile(configPath, 'utf-8');
      expect(configContent).toContain('use_gh_cli: false');

      // Run setup again without --no-gh-cli — should preserve false
      runTbd(['setup', '--auto']);

      const configContent2 = await readFile(configPath, 'utf-8');
      expect(configContent2).toContain('use_gh_cli: false');

      // Script should still not exist
      const scriptPath = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      await expect(access(scriptPath)).rejects.toThrow();
    });

    // Two full `setup --auto` runs. Windows CI under parallel load has exceeded
    // the previous 60s floor here; give this case its own budget.
    it(
      'preserves non-gh SessionStart hooks when adding/removing gh hook',
      async () => {
        initGitRepo();

        // Pre-create settings with a custom SessionStart hook
        const settingsDir = join(tempDir, '.claude');
        await mkdir(settingsDir, { recursive: true });
        await writeFile(
          join(settingsDir, 'settings.json'),
          JSON.stringify(
            {
              hooks: {
                SessionStart: [
                  {
                    matcher: '',
                    hooks: [{ type: 'command', command: 'echo custom-hook' }],
                  },
                ],
              },
            },
            null,
            2,
          ),
        );

        // Setup should add gh hook alongside custom hook
        runTbd(['init', '--prefix=test']);
        runTbd(['setup', '--auto']);

        const settings1 = JSON.parse(await readFile(join(settingsDir, 'settings.json'), 'utf-8'));
        const sessionStart1 = settings1.hooks?.SessionStart ?? [];
        expect(
          sessionStart1.some((h: { hooks?: { command?: string }[] }) =>
            h.hooks?.some((hook) => hook.command === 'echo custom-hook'),
          ),
        ).toBe(true);
        expect(
          sessionStart1.some((h: { hooks?: { command?: string }[] }) =>
            h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
          ),
        ).toBe(true);

        // Disable gh CLI — custom hook should remain
        runTbd(['setup', '--auto', '--no-gh-cli']);

        const settings2 = JSON.parse(await readFile(join(settingsDir, 'settings.json'), 'utf-8'));
        const sessionStart2 = settings2.hooks?.SessionStart ?? [];
        expect(
          sessionStart2.some((h: { hooks?: { command?: string }[] }) =>
            h.hooks?.some((hook) => hook.command === 'echo custom-hook'),
          ),
        ).toBe(true);
        expect(
          sessionStart2.some((h: { hooks?: { command?: string }[] }) =>
            h.hooks?.some((hook) => hook.command?.includes('ensure-gh-cli')),
          ),
        ).toBe(false);
      },
      subprocessTestTimeout(120_000),
    );

    it('installed script matches bundled ensure-gh-cli.sh', async () => {
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test']);

      // Read installed script
      const scriptPath = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      const installed = await readFile(scriptPath, 'utf-8');

      // Read bundled source (dev path)
      const bundledPath = join(__dirname, '..', 'docs', 'install', 'ensure-gh-cli.sh');
      const bundled = await readFile(bundledPath, 'utf-8');

      expect(installed).toBe(bundled);
    });

    it('isolates installer files and replaces the destination atomically', async () => {
      const bundledPath = join(__dirname, '..', 'docs', 'install', 'ensure-gh-cli.sh');
      const bundled = await readFile(bundledPath, 'utf-8');

      expect(bundled).toContain('# Automated GitHub CLI setup for agent sessions');
      expect(bundled).toContain('INSTALL_TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/tbd-gh.XXXXXX")');
      expect(bundled).toContain('trap cleanup EXIT');
      expect(bundled).toContain('ARCHIVE_PATH="${INSTALL_TMP_DIR}/${ASSET}"');
      expect(bundled).toContain('INSTALL_STAGING=$(mktemp "$HOME/.local/bin/.gh.XXXXXX")');
      expect(bundled).toContain('mv -f "$INSTALL_STAGING" "$HOME/.local/bin/gh"');
      expect(bundled).not.toContain('EXTRACT_DIR="/tmp/');
      expect(bundled).not.toContain('curl -fsSL -o "/tmp/${ASSET}"');
    });

    it('refreshes stale ensure-gh-cli.sh copies on re-run (upgrade path)', async () => {
      // A repo that installed the script with an older tbd must get the current
      // bundled script when `tbd setup --auto` runs again after an upgrade.
      // Regression guard for jlevy/tbd#195: a stale downstream copy of this
      // script confirmed a wrong "gh cannot work here" conclusion.
      initGitRepo();
      runTbd(['setup', '--auto', '--prefix=test']);

      const claudeScript = join(tempDir, '.claude', 'scripts', 'ensure-gh-cli.sh');
      const codexScript = join(tempDir, '.codex', 'ensure-gh-cli.sh');
      const stale = '#!/bin/bash\n# stale pre-upgrade ensure-gh-cli.sh\n';
      await writeFile(claudeScript, stale);
      await writeFile(codexScript, stale);

      const result = runTbd(['setup', '--auto']);
      expect(result.status).toBe(0);

      const bundledPath = join(__dirname, '..', 'docs', 'install', 'ensure-gh-cli.sh');
      const bundled = await readFile(bundledPath, 'utf-8');
      expect(await readFile(claudeScript, 'utf-8')).toBe(bundled);
      expect(await readFile(codexScript, 'utf-8')).toBe(
        bundled.replace(
          'GH_SKILL_AGENT="${GH_SKILL_AGENT:-claude-code}"',
          'GH_SKILL_AGENT="${GH_SKILL_AGENT:-codex}"',
        ),
      );
    });
  });
});

describe('setup config writer serialization', () => {
  let state: Awaited<ReturnType<typeof configFile.readConfigWithMigration>>;
  let layoutFormat: string;
  let locked: boolean;
  let onAcquire: () => void;

  beforeEach(() => {
    state = {
      config: {
        tbd_format: 'f08',
        tbd_version: VERSION,
        tbd_fallback_version: PINNED_NPM_VERSION,
        tbd_upgrades: [{ version: VERSION }],
        sync: { branch: 'tbd-sync', remote: 'origin', storage: 'git-common-dir-v1' },
        display: { id_prefix: 'test' },
        settings: { auto_sync: false, doc_auto_sync_hours: 24, use_gh_cli: true },
        limits: { max_body_bytes: 262_144, body_warn_bytes: 65_536 },
      },
      migrated: false,
      changes: [],
      fromFormat: 'f08',
    };
    layoutFormat = 'f08';
    locked = false;
    onAcquire = () => undefined;
    vi.spyOn(configFile, 'readConfigWithMigration').mockImplementation(() =>
      Promise.resolve(structuredClone(state)),
    );
    vi.spyOn(paths, 'resolveSharedTbdPaths').mockResolvedValue({
      sharedLayoutPath: '/fixture/common/tbd/layout.yml',
    } as Awaited<ReturnType<typeof paths.resolveSharedTbdPaths>>);
    vi.spyOn(commonDirLayout, 'readEffectiveFormat').mockImplementation(() =>
      Promise.resolve(layoutFormat),
    );
    vi.spyOn(commonDirLayout, 'withSharedDataSyncLock').mockImplementation(async (_root, fn) => {
      expect(locked).toBe(false);
      onAcquire();
      locked = true;
      try {
        return await fn();
      } finally {
        locked = false;
      }
    });
    vi.spyOn(configFile, 'writeConfig').mockImplementation((_root, config) => {
      expect(locked).toBe(true);
      state.config = structuredClone(config);
      return Promise.resolve();
    });
    vi.spyOn(dataContext, 'prepareDataSyncContext').mockImplementation(() => {
      expect(locked).toBe(true);
      state.migrated = false;
      state.changes = [];
      return Promise.resolve({} as dataContext.TbdDataContext);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function unwritableLock(): commonDirLayout.SharedLockUnwritableError {
    return new commonDirLayout.SharedLockUnwritableError(
      'EACCES',
      {
        gitCommonDir: '/fixture/.git',
        sharedTbdDir: '/fixture/.git/tbd',
        sharedLockPath: '/fixture/.git/tbd/locks/data-sync.lock',
      } as Awaited<ReturnType<typeof paths.resolveSharedTbdPaths>>,
      '/fixture',
    );
  }

  it('skips only optional metadata for an agents-md-only refresh with an unwritable lock', async () => {
    state.config.tbd_version = '0.0.0';
    const before = structuredClone(state);
    vi.mocked(commonDirLayout.withSharedDataSyncLock).mockRejectedValue(unwritableLock());

    const result = await refreshSetupConfig('/fixture', { allowUnwritableMetadata: true });

    expect(state).toEqual(before);
    expect(result.config).toEqual(before.config);
    expect(result).toMatchObject({ configChanged: false, setupVersionChanged: false });
    expect(configFile.writeConfig).not.toHaveBeenCalled();
    expect(dataContext.prepareDataSyncContext).not.toHaveBeenCalled();
  });

  it('keeps the latest activated config when optional bookkeeping cannot acquire its lock', async () => {
    state.config.tbd_version = '0.0.0';
    vi.mocked(commonDirLayout.withSharedDataSyncLock).mockImplementation(() => {
      state.config.tbd_format = 'f09';
      state.config.tbd_fallback_version = '0.13.0';
      layoutFormat = 'f09';
      return Promise.reject(unwritableLock());
    });

    const result = await refreshSetupConfig('/fixture', { allowUnwritableMetadata: true });

    expect(result.config).toEqual(state.config);
    expect(result.config.tbd_format).toBe('f09');
    expect(result.config.tbd_fallback_version).toBe('0.13.0');
    expect(configFile.writeConfig).not.toHaveBeenCalled();
  });

  it.each(['migration', 'settings', 'ordinary setup', 'migration after preview'])(
    'still requires a writable lock for %s',
    async (reason) => {
      state.config.tbd_version = '0.0.0';
      state.migrated = reason === 'migration';
      const denied = unwritableLock();
      vi.mocked(commonDirLayout.withSharedDataSyncLock).mockImplementation(() => {
        state.migrated ||= reason === 'migration after preview';
        return Promise.reject(denied);
      });

      await expect(
        refreshSetupConfig('/fixture', {
          allowUnwritableMetadata: reason !== 'ordinary setup',
          ...(reason === 'settings' ? { ghCli: false } : {}),
        }),
      ).rejects.toBe(denied);
      expect(configFile.writeConfig).not.toHaveBeenCalled();
    },
  );

  it('propagates unrelated lock failures during a checkout-only refresh', async () => {
    state.config.tbd_version = '0.0.0';
    const failure = new Error('lock ownership lost');
    vi.mocked(commonDirLayout.withSharedDataSyncLock).mockRejectedValue(failure);

    await expect(refreshSetupConfig('/fixture', { allowUnwritableMetadata: true })).rejects.toBe(
      failure,
    );
    expect(configFile.writeConfig).not.toHaveBeenCalled();
  });

  it('does not suppress failures after the writer critical section starts', async () => {
    state.config.tbd_version = '0.0.0';
    const failure = unwritableLock();
    vi.mocked(configFile.writeConfig).mockRejectedValue(failure);

    await expect(refreshSetupConfig('/fixture', { allowUnwritableMetadata: true })).rejects.toBe(
      failure,
    );
  });

  it('preserves activation and concurrent settings when applying --no-gh-cli', async () => {
    // Only the flag needs a write at the probe; activation wins the lock first.
    onAcquire = () => {
      state.config.tbd_format = 'f09';
      state.config.tbd_fallback_version = '0.13.0';
      state.config.display.id_prefix = 'latest';
      state.config.settings.doc_auto_sync_hours = 72;
      layoutFormat = 'f09';
    };

    const result = await refreshSetupConfig('/fixture', { ghCli: false });

    expect(configFile.writeConfig).toHaveBeenCalledOnce();
    expect(result.config).toMatchObject({
      tbd_format: 'f09',
      tbd_fallback_version: '0.13.0',
      display: { id_prefix: 'latest' },
      settings: { doc_auto_sync_hours: 72, use_gh_cli: false },
    });
    expect(commonDirLayout.readEffectiveFormat).toHaveBeenCalledTimes(2);
    expect(dataContext.prepareDataSyncContext).not.toHaveBeenCalled();
  });

  it('rechecks an advanced shared layout without activating an older checkout config', async () => {
    state.config.tbd_version = '0.0.0';
    onAcquire = () => {
      layoutFormat = 'f09';
    };

    const result = await refreshSetupConfig('/fixture');

    expect(result.config.tbd_format).toBe('f08');
    expect(result.config.tbd_fallback_version).toBe('0.13.0');
    expect(state.config.tbd_fallback_version).toBe('0.13.0');
    expect(result.setupVersionChanged).toBe(true);
  });

  it('does not rewrite or report a version upgrade completed by another setup', async () => {
    state.config.tbd_version = '0.0.0';
    onAcquire = () => {
      state.config.tbd_version = VERSION;
    };

    const result = await refreshSetupConfig('/fixture');

    expect(result.configChanged).toBe(false);
    expect(result.setupVersionChanged).toBe(false);
    expect(configFile.writeConfig).not.toHaveBeenCalled();
  });

  it('leaves a no-op setup lock-free', async () => {
    const result = await refreshSetupConfig('/fixture');

    expect(result.configChanged).toBe(false);
    expect(commonDirLayout.withSharedDataSyncLock).not.toHaveBeenCalled();
    expect(configFile.writeConfig).not.toHaveBeenCalled();
  });

  it('previews migration, version and flag changes without a lock or write', async () => {
    state.config.tbd_version = '0.0.0';
    state.migrated = true;
    state.changes = ['Updated tbd_format: f08'];
    const before = structuredClone(state);

    const result = await refreshSetupConfig('/fixture', { dryRun: true, ghCli: false });

    expect(result).toMatchObject({ migrated: true, configChanged: true, ghCliChanged: true });
    expect(state).toEqual(before);
    expect(commonDirLayout.withSharedDataSyncLock).not.toHaveBeenCalled();
    expect(dataContext.prepareDataSyncContext).not.toHaveBeenCalled();
    expect(configFile.writeConfig).not.toHaveBeenCalled();
  });

  it('prepares migration inside the existing lock and retains its notices', async () => {
    state.config.tbd_version = '0.0.0';
    state.migrated = true;
    state.changes = ['Updated tbd_format: f08'];

    const result = await refreshSetupConfig('/fixture');

    expect(commonDirLayout.withSharedDataSyncLock).toHaveBeenCalledOnce();
    expect(dataContext.prepareDataSyncContext).toHaveBeenCalledOnce();
    expect(configFile.writeConfig).toHaveBeenCalledOnce();
    expect(result.migrated).toBe(true);
    expect(result.changes).toEqual(['Updated tbd_format: f08']);
    expect(result.config.tbd_version).toBe(VERSION);
    expect(locked).toBe(false);
  });
});
