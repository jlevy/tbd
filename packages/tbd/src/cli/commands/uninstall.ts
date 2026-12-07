/**
 * `tbd uninstall` - Remove tbd from a repository.
 *
 * Removes the .tbd directory, worktree, and optionally the sync branch.
 */

import { Command } from 'commander';
import { rm, rmdir, access, readdir, stat } from 'node:fs/promises';
import { execSync } from 'node:child_process';

import { gitSafeEnv } from '../../lib/git-env.js';
import { dirname, join, relative } from 'node:path';

import { BaseCommand } from '../lib/base-command.js';
import { NotInitializedError, CLIError } from '../lib/errors.js';
import { findTbdRoot, readConfig } from '../../file/config.js';
import { TIER_AGENTS_DISPLAY } from '../../lib/integration-paths.js';
import { SYNC_BRANCH, resolveSharedTbdPaths } from '../../lib/paths.js';
import { listGeneratedTierAgentFiles } from './setup.js';
import { applyHarnessHookUninstall, planHarnessHookUninstall } from '../lib/harness-hooks.js';
import {
  ManagedArtifactTargetError,
  assertSafeManagedArtifactTarget,
} from '../lib/managed-artifact.js';

interface UninstallOptions {
  confirm?: boolean;
  keepBranch?: boolean;
  removeRemote?: boolean;
}

class UninstallHandler extends BaseCommand {
  async run(options: UninstallOptions): Promise<void> {
    const colors = this.output.getColors();

    // Resolve tbd root (walks up from cwd)
    const tbdRoot = await findTbdRoot(process.cwd());
    if (!tbdRoot) {
      throw new NotInitializedError('No .tbd directory found. Nothing to uninstall.');
    }

    // Read config to get branch info
    let config;
    try {
      config = await readConfig(tbdRoot);
    } catch {
      config = null;
    }

    const syncBranch = config?.sync.branch ?? SYNC_BRANCH;
    const remote = config?.sync.remote ?? 'origin';
    const tbdDir = join(tbdRoot, '.tbd');
    const sharedPaths = await resolveSharedTbdPaths(tbdRoot).catch((error: unknown) => {
      // Most often this is "not in a git repo" or git is unavailable; either way we
      // can still uninstall, but surface the real cause when --debug is set so the
      // operator can investigate later "Could not remove shared common-dir metadata".
      this.output.debug(
        `resolveSharedTbdPaths failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    });
    const worktreePath = sharedPaths?.sharedWorktreePath ?? join(tbdDir, 'data-sync-worktree');
    const legacyWorktreePath = join(tbdDir, 'data-sync-worktree');

    // Display paths relative to cwd for readability
    const displayPath = (p: string) => relative(process.cwd(), p) || p;

    // Check what exists
    const items: string[] = [];

    // Check worktree
    let worktreeExists = false;
    try {
      await access(worktreePath);
      worktreeExists = true;
      const worktreeStats = await this.getDirectoryStats(worktreePath);
      items.push(`  - Worktree: ${displayPath(worktreePath)} (${worktreeStats.files} files)`);
    } catch {
      // Worktree doesn't exist
    }

    let legacyWorktreeExists = false;
    if (legacyWorktreePath !== worktreePath) {
      try {
        await access(legacyWorktreePath);
        legacyWorktreeExists = true;
        const legacyStats = await this.getDirectoryStats(legacyWorktreePath);
        items.push(
          `  - Legacy worktree: ${displayPath(legacyWorktreePath)} (${legacyStats.files} files)`,
        );
      } catch {
        // Legacy worktree doesn't exist
      }
    }

    // Check local sync branch
    let localBranchExists = false;
    try {
      execSync(`git rev-parse --verify ${syncBranch}`, {
        env: gitSafeEnv(),
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      localBranchExists = true;
      if (!options.keepBranch) {
        items.push(`  - Local branch: ${syncBranch}`);
      }
    } catch {
      // Branch doesn't exist
    }

    // Check remote sync branch
    let remoteBranchExists = false;
    if (options.removeRemote) {
      try {
        execSync(`git rev-parse --verify ${remote}/${syncBranch}`, {
          env: gitSafeEnv(),
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        remoteBranchExists = true;
        items.push(`  - Remote branch: ${remote}/${syncBranch}`);
      } catch {
        // Remote branch doesn't exist
      }
    }

    // Count .tbd contents
    const tbdStats = await this.getDirectoryStats(tbdDir);
    items.push(`  - Directory: ${displayPath(tbdDir)}/ (${tbdStats.files} files)`);

    // Generated tier agent definitions. Only files carrying tbd's marker: a
    // user-owned file under a tbd name is the user's override and stays. The
    // other generated surfaces (skills, hooks, the AGENTS.md block) are not
    // removed here today. A path tbd cannot safely touch (a linked `.claude`, a
    // linked agents directory or leaf, a regular file where a directory belongs)
    // is not tbd's to remove either: refusing the whole command over one left
    // `.tbd` in place with no supported way to finish, so each is listed and
    // skipped. Several definitions share a parent, so a refusal repeats.
    const skipped: string[] = [];
    const tierAgentFiles = await listGeneratedTierAgentFiles(tbdRoot, {
      operation: 'remove',
      onRefused: (refusal) => {
        const message = `Skipped ${displayPath(refusal.targetPath)}: ${refusal.reason}; leaving it alone.`;
        if (!skipped.includes(message)) {
          skipped.push(message);
        }
      },
    });
    if (tierAgentFiles.length > 0) {
      items.push(
        `  - Tier agent definitions: ${tierAgentFiles.length} files ` +
          `(${TIER_AGENTS_DISPLAY.claude}, ${TIER_AGENTS_DISPLAY.codex})`,
      );
    }

    // Ownership-checked Antigravity & Gemini CLI hook scripts and managed entries.
    const harnessHookPlan = await planHarnessHookUninstall(tbdRoot);
    if (harnessHookPlan.ownedScripts.length > 0) {
      items.push(
        `  - Managed hook launcher scripts: ${harnessHookPlan.ownedScripts.length} file(s)`,
      );
    }
    for (const update of harnessHookPlan.ownedSettingsUpdates) {
      items.push(
        `  - Managed hook entries in ${displayPath(update.path)} (user entries preserved)`,
      );
    }
    for (const message of harnessHookPlan.skipped) {
      if (!skipped.includes(message)) {
        skipped.push(message);
      }
    }

    // Show what will be removed
    console.log(colors.bold('The following will be removed:'));
    console.log('');
    for (const item of items) {
      console.log(colors.warn(item));
    }
    for (const message of skipped) {
      console.log(colors.warn(`  ⚠ ${message}`));
    }
    console.log('');

    if (!options.confirm) {
      console.log(`This action is ${colors.bold('irreversible')}.`);
      console.log('');
      console.log(`To confirm, run: ${colors.dim('tbd uninstall --confirm')}`);
      if (!options.keepBranch && localBranchExists) {
        console.log(
          `To keep the sync branch: ${colors.dim('tbd uninstall --confirm --keep-branch')}`,
        );
      }
      if (!options.removeRemote) {
        console.log(
          `To also remove from remote: ${colors.dim('tbd uninstall --confirm --remove-remote')}`,
        );
      }
      return;
    }

    // Check dry-run
    if (this.checkDryRun('Would remove tbd from repository', { items })) {
      return;
    }

    // Perform uninstall
    this.output.info('Uninstalling tbd...');

    // 1. Remove worktree first (git worktree remove)
    if (worktreeExists) {
      try {
        // First try to remove the worktree through git
        execSync(`git worktree remove --force "${worktreePath}"`, {
          env: gitSafeEnv(),
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        console.log(`  ${colors.success('✓')} Removed git worktree`);
      } catch {
        // If git worktree remove fails, force delete the directory
        try {
          await rm(worktreePath, { recursive: true, force: true });
          console.log(`  ${colors.success('✓')} Removed worktree directory`);
        } catch {
          console.log(`  ${colors.warn('⚠')} Could not remove worktree directory`);
        }
      }
    }

    if (legacyWorktreeExists) {
      try {
        execSync(`git worktree remove --force "${legacyWorktreePath}"`, {
          env: gitSafeEnv(),
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        console.log(`  ${colors.success('✓')} Removed legacy git worktree`);
      } catch {
        await rm(legacyWorktreePath, { recursive: true, force: true });
        console.log(`  ${colors.success('✓')} Removed legacy worktree directory`);
      }
    }

    // 2. Remove local sync branch
    if (localBranchExists && !options.keepBranch) {
      try {
        execSync(`git branch -D ${syncBranch}`, {
          env: gitSafeEnv(),
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        console.log(`  ${colors.success('✓')} Removed local branch: ${syncBranch}`);
      } catch {
        console.log(`  ${colors.warn('⚠')} Could not remove local branch: ${syncBranch}`);
      }
    }

    // 3. Remove remote sync branch
    if (remoteBranchExists && options.removeRemote) {
      try {
        execSync(`git push ${remote} --delete ${syncBranch}`, {
          env: gitSafeEnv(),
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        console.log(`  ${colors.success('✓')} Removed remote branch: ${remote}/${syncBranch}`);
      } catch {
        console.log(
          `  ${colors.warn('⚠')} Could not remove remote branch: ${remote}/${syncBranch}`,
        );
      }
    }

    // 4. Clean up orphaned worktree references
    try {
      execSync('git worktree prune', {
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // Ignore errors
    }

    // 5. Remove .tbd directory
    try {
      await rm(tbdDir, { recursive: true, force: true });
      console.log(`  ${colors.success('✓')} Removed .tbd directory`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new CLIError(`Failed to remove .tbd directory: ${message}`);
    }

    if (sharedPaths) {
      try {
        await rm(sharedPaths.sharedTbdDir, { recursive: true, force: true });
        console.log(`  ${colors.success('✓')} Removed shared common-dir metadata`);
      } catch {
        console.log(`  ${colors.warn('⚠')} Could not remove shared common-dir metadata`);
      }
    }

    // 6. Remove the generated tier agent definitions, then any agents directory
    // this emptied (rmdir is not recursive, so one holding other files stays).
    if (tierAgentFiles.length > 0) {
      let removed = 0;
      for (const file of tierAgentFiles) {
        try {
          // Re-checked here: the listing ran before the preview and the
          // confirmation, so the path may have changed since.
          await assertSafeManagedArtifactTarget(file.path, {
            projectRoot: tbdRoot,
            allowMissing: true,
            operation: 'remove',
          });
        } catch (error) {
          if (!(error instanceof ManagedArtifactTargetError)) {
            throw error;
          }
          console.log(
            `  ${colors.warn('⚠')} Skipped ${file.rel}: ${error.reason}; leaving it alone.`,
          );
          continue;
        }
        try {
          await rm(file.path, { force: true });
          removed++;
        } catch {
          console.log(`  ${colors.warn('⚠')} Could not remove ${file.rel}`);
        }
      }
      for (const dir of new Set(tierAgentFiles.map((file) => dirname(file.path)))) {
        try {
          await rmdir(dir);
        } catch {
          // Not empty, or already gone.
        }
      }
      console.log(`  ${colors.success('✓')} Removed ${removed} tier agent definitions`);
    }

    // 7. Remove ownership-verified Antigravity & Gemini CLI hook scripts and managed entries
    if (
      harnessHookPlan.ownedScripts.length > 0 ||
      harnessHookPlan.ownedSettingsUpdates.length > 0
    ) {
      const cleaned = await applyHarnessHookUninstall(tbdRoot, harnessHookPlan);
      if (cleaned.removedScripts > 0) {
        console.log(
          `  ${colors.success('✓')} Removed ${cleaned.removedScripts} managed hook launcher script(s)`,
        );
      }
      for (const settingsPath of cleaned.updatedSettings) {
        console.log(
          `  ${colors.success('✓')} Removed tbd-owned hook entries from ${displayPath(settingsPath)}`,
        );
      }
      for (const warning of cleaned.warnings) {
        console.log(`  ${colors.warn('⚠')} ${warning}`);
      }
    }

    console.log('');
    this.output.success('tbd has been uninstalled from this repository.');

    if (options.keepBranch && localBranchExists) {
      console.log('');
      console.log(colors.dim(`Note: The ${syncBranch} branch was preserved. Delete it with:`));
      console.log(colors.dim(`  git branch -D ${syncBranch}`));
    }

    if (!options.removeRemote && remoteBranchExists) {
      console.log('');
      console.log(
        colors.dim(
          `Note: The remote ${remote}/${syncBranch} branch was preserved. Delete it with:`,
        ),
      );
      console.log(colors.dim(`  git push ${remote} --delete ${syncBranch}`));
    }
  }

  /**
   * Get stats about a directory (file count, size).
   */
  private async getDirectoryStats(dirPath: string): Promise<{ files: number; size: number }> {
    let files = 0;
    let size = 0;

    const walk = async (dir: string): Promise<void> => {
      try {
        const entries = await readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = join(dir, entry.name);
          if (entry.isDirectory()) {
            await walk(fullPath);
          } else {
            files++;
            try {
              const stats = await stat(fullPath);
              size += stats.size;
            } catch {
              // Ignore stat errors
            }
          }
        }
      } catch {
        // Ignore errors
      }
    };

    await walk(dirPath);
    return { files, size };
  }
}

export const uninstallCommand = new Command('uninstall')
  .description('Remove tbd from this repository')
  .option('--confirm', 'Confirm removal (required to proceed)')
  .option('--keep-branch', 'Keep the local sync branch')
  .option('--remove-remote', 'Also remove the remote sync branch')
  .action(async (options, command) => {
    const handler = new UninstallHandler(command);
    await handler.run(options);
  });
