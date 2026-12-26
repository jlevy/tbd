/**
 * `tbd sync` - Synchronization commands.
 *
 * See: tbd-design.md §4.7 Sync Commands
 */

import { Command } from 'commander';

import { BaseCommand } from '../lib/base-command.js';
import {
  requireInit,
  SyncError,
  UnrelatedHistoriesError,
  classifySyncError,
} from '../lib/errors.js';
import { listIssues, writeIssue, type InvalidIssueFile } from '../../file/storage.js';
import { serializeIssue } from '../../file/parser.js';
import { MAX_ISSUE_FILE_BYTES } from '../../lib/settings.js';
import { saveConflictToAttic } from '../../file/attic-entry.js';
import {
  describeGitFailure,
  git,
  gitCommit,
  gitUntrimmed,
  observeRemoteTip,
  mergeBeadAcrossRefs,
  resolveBridgeConflicts,
  pushWithRetry,
  ensureWorktreeAttachedToBranch,
  assertNoUnfinishedMerge,
  checkRemoteBranchHealth,
  ensureDataSyncMergeAttributes,
  type ConflictEntry,
  type PushResult,
  type WorktreeStatus,
  trackingRefspec,
} from '../../file/git.js';
import { DATA_SYNC_DIR } from '../../lib/paths.js';
import { antigravityConversationId } from '../../lib/agent-identity.js';
import { clearPendingPush } from '../lib/hook-state.js';
import {
  printDocSyncDryRun,
  printDocSyncResult,
  printDocSyncStatus,
  printForkDriftNotice,
  type DocSyncCounts,
} from '../lib/docs-sync-output.js';
import { basename, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import {
  type SyncSummary,
  type SyncTallies,
  emptySummary,
  emptyTallies,
  hasTallies,
  formatSyncSummary,
  formatSyncPhaseLine,
  parseGitStatus,
  parseGitDiff,
} from '../../lib/sync-summary.js';
import { syncDocsWithDefaults, type SyncDocsResult } from '../../file/doc-sync.js';
import { ValidationError } from '../lib/errors.js';
import {
  loadIdMapping,
  saveIdMapping,
  mergeIdMappings,
  parseIdMappingFromYaml,
  reconcileMappings,
  replaceRecoveredIdMapping,
  resolveIdMappingConflicts,
} from '../../file/id-mapping.js';
import {
  saveToWorkspace,
  workspaceExists,
  importFromWorkspace,
  deleteWorkspace,
} from '../../file/workspace.js';
import {
  inspectDataSyncState,
  previewDataSyncContext,
  withDataSyncContext,
} from '../lib/data-context.js';
import { runEnabledIntegrationPushes, runEnabledIntegrations } from '../lib/integration-runner.js';
import { integrationsInert } from '../../integrations/core/registry.js';
import { resolveSyncFoldMode, syncFoldPosture } from '../../integrations/core/provider-settings.js';
import { readConfig } from '../../file/config.js';
import type { Config } from '../../lib/types.js';
import type { MirrorReport } from '../../integrations/core/types.js';
import { EXIT_OPERATIONAL_ERROR } from '../lib/exit-codes.js';

/**
 * List bead files in a data-sync directory that fail to parse. Used as a
 * post-merge guard so sync never reports success over a corrupted store (e.g. a
 * bead left holding git conflict markers). See issue #155.
 */
export async function findInvalidBeads(dataSyncDir: string): Promise<InvalidIssueFile[]> {
  const invalid: InvalidIssueFile[] = [];
  await listIssues(dataSyncDir, {
    warnOnInvalid: false,
    onInvalidIssue: (entry) => invalid.push(entry),
  });
  return invalid;
}

interface SyncOptions {
  push?: boolean;
  pull?: boolean;
  status?: boolean;
  force?: boolean;
  fix?: boolean;
  issues?: boolean;
  docs?: boolean;
  integrations?: boolean;
  autoSave?: boolean; // Commander: --no-auto-save sets this to false (default: true)
  outbox?: boolean; // Commander: --no-outbox sets this to false (default: true)
}

/** Keep the remote observation until full sync knows whether it will publish. */
type FullSyncFetchResult = { status: 'ready' | 'absent' } | { status: 'unverified'; cause: string };

interface SyncStatus {
  /** True only when the remote's tip was counted against and nothing differs from it. */
  synced: boolean;
  localChanges: string[];
  remoteChanges: string[];
  syncBranch: string;
  remote: string;
  ahead: number;
  behind: number;
  /** Whether the remote answered with its branch tip, or that it has no such branch. */
  remoteChecked: boolean;
  /** The remote branch tip that was read, or null when none was (unreadable or absent). */
  remoteTip: string | null;
  /**
   * Whether `ahead` and `behind` compare with the remote as it was read. False when the
   * remote could not be read, or its tip was read but its commits could not be fetched:
   * the counts then compare with the last fetched remote-tracking ref, if there is one.
   */
  fetched: boolean;
  /** The data-sync worktree's health; local changes are listed only when `valid`. */
  worktree: WorktreeStatus;
}

/**
 * What `tbd sync --dry-run` found for each selected surface. Text mode prints each
 * surface's `[DRY-RUN]` line as it runs; under `--json` the plan is printed once, at
 * the end, as the single stdout result document.
 */
interface SyncDryRunPlan {
  docs?: DocSyncCounts;
  issues?: {
    syncBranch: string;
    remote: string;
    /** A real run would first prepare the worktree, layout, or config format. */
    prepareDataSyncState: boolean;
  };
  integrations?: {
    /** Whether `tbd sync` would run an external tracker at all. */
    runs: boolean;
    /** Always false: a dry run does not open the locked context the tracker needs. */
    evaluated: false;
  };
}

class SyncHandler extends BaseCommand {
  private dataSyncDir = '';
  private tbdRoot = '';
  private worktreePath = '';
  private syncBranch = '';
  private config?: Config;
  /** Whether this run should sync external trackers at all. */
  private syncIntegrations = false;
  /** Set once the in-position (inside fullSync) integration run has happened. */
  private integrationsRan = false;
  /**
   * Conflicts whose losing value could not be archived, across every merge in this run.
   *
   * Counted on the command rather than returned, because the two merges that can produce
   * conflicts (the pull merge and each push-retry merge) report through the same summary.
   */
  private conflictsNotArchived = 0;
  /** Captured so the issue surface can finish while the outer rollup still fails honestly. */
  private integrationFailure: unknown;
  /** Filled by each surface on a dry run. */
  private dryRunPlan: SyncDryRunPlan = {};
  /** The docs surface's dry-run line, the document's `action` when only docs run. */
  private docsDryRunAction = '';

  async run(options: SyncOptions): Promise<void> {
    const tbdRoot = await requireInit();
    this.tbdRoot = tbdRoot;

    // --push/--pull scope the issue Git surface and, only when explicitly selected,
    // integrations. Docs have no remote, so they cannot be scoped that way.
    if ((options.push || options.pull) && options.docs) {
      throw new ValidationError(
        '--push/--pull only work with issue and integration sync, not --docs',
      );
    }

    // Surface selection. With no selector, sync EVERYTHING — an agent closing
    // a session runs plain `tbd sync` and expects the whole repository to be
    // current. Selectors narrow it; --push/--pull always imply the issue surface.
    const hasDirectionFlag = Boolean(options.push) || Boolean(options.pull);
    const hasSurfaceFlag =
      Boolean(options.issues) || Boolean(options.docs) || Boolean(options.integrations);

    const syncDocs = Boolean(options.docs) || (!hasSurfaceFlag && !hasDirectionFlag);
    const syncIssues = Boolean(options.issues) || hasDirectionFlag || !hasSurfaceFlag;
    // A direction flag no longer drags the tracker along. `--push` used to reach
    // `runEnabledIntegrationPushes`, the outbound-only projection that `setup-linear`
    // warns joiners never to run — it writes local state over the tracker without
    // reconciling first. A natural-looking flag must not be the dangerous one, so
    // `--push` now narrows away from the tracker like any other surface flag, and the
    // projection stays behind the command that names it: `tbd integration sync --push`.
    //
    // `--push --integrations` still performs it: naming both the surface and the
    // direction is a deliberate request, not an accident.
    const syncIntegrations =
      Boolean(options.integrations) || (!hasSurfaceFlag && !hasDirectionFlag && !options.status);

    // Narrowing to a surface excludes the tracker, which is easy to do by
    // accident (`--issues` reads like "the issue surface", and the tracker IS
    // issues). Say so rather than letting the mirror go quietly stale.
    //
    // This must survive the default invocation: `info()` is verbose-only, so
    // reporting it there would leave the ordinary run exactly as silent as
    // before. `notice()` gives the default-visible text form and writes its
    // structured diagnostic to stderr under --json, preserving stdout's
    // single-result-document contract. Dry runs report it too — "what would
    // this do?" has to include "not the tracker".
    if (!syncIntegrations && !options.status) {
      const config = await readConfig(tbdRoot);
      if (
        !integrationsInert(config) &&
        syncFoldPosture(resolveSyncFoldMode(config.integrations)).runs
      ) {
        this.output.notice(
          hasDirectionFlag
            ? 'Skipping external trackers for this run (direction flag given). ' +
                'Run `tbd sync` to reconcile them, or `tbd integration sync --push` ' +
                'for the outbound-only projection.'
            : 'Skipping external trackers for this run (surface flag given). ' +
                'Run `tbd sync` or `tbd sync --integrations` to reconcile them.',
          { skippedSurfaces: ['integrations'] },
        );
      }
    }

    // Every surface runs independently and its failure is collected rather
    // than thrown: one surface failing (an expired tracker credential, say)
    // must never stop another from completing, and must never cost data that
    // a working surface would have persisted.
    const attempted: string[] = [];
    const failures: { surface: string; message: string; error: unknown }[] = [];
    const fail = (surface: string, error: unknown): void => {
      failures.push({
        surface,
        message: error instanceof Error ? error.message : String(error),
        error,
      });
    };

    // SURFACE 1: docs (local, fast). First, so docs land even if the network
    // surfaces fail entirely.
    if (syncDocs) {
      attempted.push('docs');
      try {
        await this.syncDocs(options.status);
      } catch (error) {
        fail('docs', error);
      }
    }

    // SURFACE 2: issues over git. Integrations run INSIDE this phase, between
    // the pull/merge and the push, so they reconcile current bead state and
    // their writes ride the same push (see fullSync).
    this.syncIntegrations = syncIntegrations;
    if (syncIssues) {
      attempted.push('issues');
      try {
        // `--status` and a dry run read the lock-free probe instead: preparing the
        // context takes the writer lock, which advances the data-sync epoch, and can
        // materialize the worktree or migrate the config.
        if (options.status) {
          await this.showIssueStatus();
        } else if (this.ctx.dryRun) {
          await this.previewIssueSync();
        } else {
          await withDataSyncContext(
            tbdRoot,
            { lock: true },
            async ({ dataSyncDir, config, sharedPaths, repairedWorktreeStatus }) => {
              this.dataSyncDir = dataSyncDir;
              this.worktreePath = sharedPaths.sharedWorktreePath;
              this.syncBranch = config.sync.branch;
              this.config = config;
              await assertNoUnfinishedMerge(this.worktreePath);

              const syncBranch = config.sync.branch;
              const remote = config.sync.remote;

              if (repairedWorktreeStatus) {
                this.output.success('Worktree repaired successfully');
              }

              if (options.pull) {
                const startMs = performance.now();
                await this.pullChanges(syncBranch, remote);
                this.emitPhaseTiming('issues (pull)', startMs);
              } else if (options.push) {
                await this.runIntegrationPushInPosition();
                const startMs = performance.now();
                await this.pushChanges(syncBranch, remote);
                this.emitPhaseTiming('issues (push)', startMs);
              } else {
                // Full sync: pull then push
                await this.fullSync(syncBranch, remote, {
                  force: options.force,
                  autoSave: options.autoSave,
                  outbox: options.outbox,
                });
              }
            },
          );
        }
        if (this.conflictsNotArchived > 0) {
          const plural = this.conflictsNotArchived === 1 ? '' : 's';
          throw new SyncError(
            `${this.conflictsNotArchived} conflict value${plural} could not be archived; ` +
              'the resolved issue sync completed, but its recovery data is incomplete',
          );
        }
      } catch (error) {
        fail('issues', error);
      }
    }

    if (this.integrationsRan) {
      attempted.push('integrations');
      if (this.integrationFailure !== undefined) {
        fail('integrations', this.integrationFailure);
      }
    }

    // SURFACE 3: external trackers, when they did not already run in position
    // above — because issues were not selected, or the issue phase failed
    // before reaching them. Running here still records everything on the sync
    // branch; those commits go out with the next successful push, so a git
    // problem delays tracker work rather than losing it.
    // A dry run does not open the locked data-sync context this surface needs, so it
    // cannot evaluate the tracker at all. Say so rather than returning quietly: the
    // silence is indistinguishable from "the tracker is settled", and this is the
    // command agents run to preview a sync. `tbd integration sync --dry-run` does
    // reach the tracker and is the one to use for a real preview.
    //
    // Gated on the same config the real run below consults, because a repository with
    // no tracker has nothing unevaluated to warn about — telling those users on every
    // dry run to go run a tracker command is noise, and both neighbours check first.
    if (syncIntegrations && !this.integrationsRan && !options.status && this.ctx.dryRun) {
      const preConfig = await readConfig(tbdRoot);
      const inert =
        !syncFoldPosture(resolveSyncFoldMode(preConfig.integrations)).runs ||
        integrationsInert(preConfig);
      this.dryRunPlan.integrations = { runs: !inert, evaluated: false };
      if (!inert) {
        // `notice()` with structured data, not `info()` and not a bare `notice()`:
        // info is verbose-only, and `notice()` without a payload emits NOTHING under
        // --json (`cli/lib/output.ts`), which is the mode agents run — so a bare call
        // would have left the defect exactly where it was. The payload is what carries
        // the fact to stderr as JSONL while stdout stays one result document, which is
        // why the surface-narrowing notice above passes one too.
        this.output.notice(
          'Dry run does not evaluate external trackers. ' +
            'Use `tbd integration sync --dry-run` to preview the tracker surface.',
          { skippedSurfaces: ['integrations'], reason: 'dry-run' },
        );
      }
    }

    if (syncIntegrations && !this.integrationsRan && !options.status && !this.ctx.dryRun) {
      try {
        // Decide from config alone first. Opening a locked data-sync context
        // is not free — it can repair the worktree and commit pending state —
        // so a repo with no enabled integration must not pay for one to learn
        // it has nothing to do.
        const preConfig = await readConfig(tbdRoot);
        // `tbd sync --integrations` is still a `tbd sync`, so the fold mode governs it
        // too. Otherwise scoping the sync would silently escape `report` and write.
        // `tbd integration sync` is the command that runs outside this posture.
        const posture = syncFoldPosture(resolveSyncFoldMode(preConfig.integrations));
        const inert = !posture.runs || integrationsInert(preConfig);
        if (!inert) {
          await withDataSyncContext(tbdRoot, { lock: true }, async (context) => {
            await assertNoUnfinishedMerge(context.sharedPaths.sharedWorktreePath);
            attempted.push('integrations');
            const integrationContext = {
              tbdRoot,
              config: context.config,
              dataSyncDir: context.dataSyncDir,
              worktreePath: context.sharedPaths.sharedWorktreePath,
            };
            if (options.push) {
              const startMs = performance.now();
              const reports = await runEnabledIntegrationPushes(integrationContext, {
                assumeYes: posture.assumeYes,
                interactive: false,
                dryRun: posture.dryRun,
              });
              this.reportIntegrationPush(reports, posture.dryRun);
              this.emitPhaseTiming(this.integrationPhaseLabel(reports), startMs);
              this.assertIntegrationReportsHealthy(reports);
            } else {
              const startMs = performance.now();
              const reports = await runEnabledIntegrations(integrationContext, {
                assumeYes: posture.assumeYes,
                interactive: false,
                dryRun: posture.dryRun,
                direction: options.pull ? 'inbound' : 'both',
              });
              this.reportIntegrationRun(reports, posture.dryRun);
              this.emitPhaseTiming(this.integrationPhaseLabel(reports), startMs);
              this.assertIntegrationReportsHealthy(reports);
            }
            if (syncIssues) {
              this.output.info(
                'Integration changes are committed locally; the next successful `tbd sync` pushes them.',
              );
            }
          });
        }
      } catch (error) {
        if (!attempted.includes('integrations')) {
          attempted.push('integrations');
        }
        fail('integrations', error);
      }
    }

    // A failed preview is reported as the real run reports its failure, below.
    if (this.ctx.dryRun && !options.status && failures.length === 0) {
      this.printDryRunPlan();
    }

    // Clear any pending Antigravity PostToolUse -> Stop push reminder once a real
    // push-capable sync completes cleanly.
    if (
      !this.ctx.dryRun &&
      !options.status &&
      failures.length === 0 &&
      syncIssues &&
      !options.pull
    ) {
      await clearPendingPush(tbdRoot, antigravityConversationId()).catch(() => {});
    }

    // Roll up: every failure, named by surface, in one place — so an agent
    // closing a session sees everything that went wrong without losing what
    // went right.
    if (failures.length > 0) {
      // With a single surface in play there is nothing to protect it from and
      // nothing to summarize: let the error out so the CLI reports it exactly
      // as it always has. Containment exists to stop one surface from taking
      // down another, not to reformat solitary failures.
      if (attempted.length === 1) {
        throw failures[0]!.error;
      }
      for (const failure of failures) {
        this.output.error(`${failure.surface} sync failed: ${failure.message}`);
      }
      const done = attempted.filter(
        (surface) => !failures.some((failure) => failure.surface === surface),
      );
      if (done.length > 0) {
        this.output.info(`Completed despite that: ${done.join(', ')}.`);
      }
      process.exitCode = EXIT_OPERATIONAL_ERROR;
    }
  }

  /**
   * Emit one concise per-phase elapsed timing line in text mode
   * (suppressed under `--quiet` and `--json`) so long syncs remain observable
   * without carriage-return spinner noise.
   */
  private emitPhaseTiming(phase: string, startMs: number): void {
    this.emitPhaseDuration(phase, performance.now() - startMs);
  }

  private emitPhaseDuration(phase: string, durationMs: number): void {
    if (this.ctx.json || this.ctx.quiet) {
      return;
    }
    const colors = this.output.getColors();
    console.log(colors.dim(formatSyncPhaseLine(phase, durationMs)));
  }

  /** Format the integrations phase label including active provider names when available. */
  private integrationPhaseLabel(reports: { provider: string }[]): string {
    const providers = [...new Set(reports.map((r) => r.provider))];
    return providers.length > 0 ? `integrations (${providers.join(', ')})` : 'integrations';
  }

  /** Print one line per provider for a folded integration run. */
  private reportIntegrationRun(
    reports: {
      provider: string;
      nothingToDo: boolean;
      pushed: string[];
      pulled: string[];
      createdOutbound: string[];
      conflicts: unknown[];
      failures: unknown[];
      warnings: unknown[];
    }[],
    dryRun = false,
  ): void {
    // `report` mode plans without writing, so the line has to say so. Printing
    // "pushed 5" for a run that touched nothing would be a false report of work.
    const verbs = dryRun
      ? { push: 'would push', pull: 'would pull', create: 'would create' }
      : { push: 'pushed', pull: 'pulled', create: 'created' };
    for (const report of reports) {
      // `notice`, not `info`. `info` is verbose-only (see cli/lib/output.ts), so every
      // tracker line this method produced was invisible on an ordinary `tbd sync` — the
      // command reconciled the tracker, wrote to it, and said nothing about it at all
      // (#265). The skip notice above already made exactly this choice, for exactly this
      // reason; the report path had not.
      if (report.nothingToDo) {
        // Still say so. A tracker that ran and had nothing to do is a different answer
        // from a tracker that did not run, and silence cannot distinguish them.
        const standing = report.warnings.length > 0 ? ` (warnings ${report.warnings.length})` : '';
        this.output.notice(`Integrations (${report.provider}): nothing to do${standing}`, {
          provider: report.provider,
          nothingToDo: true,
          warnings: report.warnings.length,
        });
        continue;
      }
      this.output.notice(
        `Integrations (${report.provider}): ${verbs.push} ${report.pushed.length}, ` +
          `${verbs.pull} ${report.pulled.length}, ${verbs.create} ${report.createdOutbound.length}, ` +
          `conflicts ${report.conflicts.length}, failures ${report.failures.length}`,
        {
          provider: report.provider,
          nothingToDo: false,
          pushed: report.pushed.length,
          pulled: report.pulled.length,
          created: report.createdOutbound.length,
          conflicts: report.conflicts.length,
          failures: report.failures.length,
        },
      );
    }
  }

  /** Print one line per provider for the outbound-only projection. */
  private reportIntegrationPush(reports: MirrorReport[], dryRun = false): void {
    const verbs = dryRun
      ? { create: 'would create', update: 'would update' }
      : { create: 'created', update: 'updated' };
    for (const report of reports) {
      // Default-visible, same reason as reportIntegrationRun above.
      this.output.notice(
        `Integrations (${report.provider}): ${verbs.create} ${report.created.length}, ` +
          `${verbs.update} ${report.updated.length}, skipped ${report.skipped.length}, ` +
          `failures ${report.failures.length}`,
        {
          provider: report.provider,
          created: report.created.length,
          updated: report.updated.length,
          skipped: report.skipped.length,
          failures: report.failures.length,
        },
      );
    }
  }

  /** Convert contained per-item failures into one surface-level failure. */
  private assertIntegrationReportsHealthy(
    reports: { provider: string; failures: { beadId: string; error: string }[] }[],
  ): void {
    const failed = reports.flatMap((report) =>
      report.failures.map((failure) => ({ provider: report.provider, ...failure })),
    );
    if (failed.length === 0) {
      return;
    }

    const first = failed[0]!;
    const suffix = failed.length === 1 ? '' : `; ${failed.length - 1} more failure(s)`;
    throw new Error(
      `${failed.length} integration item operation(s) failed: ` +
        `${first.provider}/${first.beadId}: ${first.error}${suffix}`,
    );
  }

  /**
   * Run an outbound-only tracker projection after the caller has taken the
   * data-sync lock and before `pushChanges` commits and sends the sync branch.
   * Failure is contained here so git still completes, then surfaced by the
   * outer multi-surface rollup with a non-zero exit.
   */
  private async runIntegrationPushInPosition(): Promise<void> {
    if (!this.syncIntegrations || !this.config || integrationsInert(this.config)) {
      return;
    }
    const posture = syncFoldPosture(resolveSyncFoldMode(this.config.integrations));
    if (!posture.runs) {
      return;
    }

    try {
      const startMs = performance.now();
      const reports = await runEnabledIntegrationPushes(
        {
          tbdRoot: this.tbdRoot,
          config: this.config,
          dataSyncDir: this.dataSyncDir,
          worktreePath: this.worktreePath,
        },
        // Non-interactive by construction: this runs inside `tbd sync`, so the bulk
        // guard either refuses an oversized run (`guarded`) or is affirmed, and the
        // fold mode is the only thing that decides which.
        { assumeYes: posture.assumeYes, interactive: false, dryRun: posture.dryRun },
      );
      this.reportIntegrationPush(reports, posture.dryRun);
      this.emitPhaseTiming(this.integrationPhaseLabel(reports), startMs);
      this.assertIntegrationReportsHealthy(reports);
    } catch (error) {
      this.integrationFailure = error;
      this.output.warn(
        `Integration push failed; continuing with git sync. ` +
          `Run \`tbd integration sync --push\` for details. ` +
          `(${error instanceof Error ? error.message : String(error)})`,
      );
    } finally {
      this.integrationsRan = true;
    }
  }

  /**
   * Sync docs from bundled sources and config.
   * This is a fast, local operation (no network required).
   */
  private async syncDocs(statusOnly?: boolean): Promise<SyncDocsResult> {
    if (statusOnly) {
      // Show status without making changes
      const result = await syncDocsWithDefaults(this.tbdRoot, { dryRun: true });
      printDocSyncStatus(this.output, result);
      return result;
    }
    if (this.ctx.dryRun) {
      const result = await syncDocsWithDefaults(this.tbdRoot, { dryRun: true });
      const preview = printDocSyncDryRun(this.output, result);
      this.dryRunPlan.docs = preview.counts;
      this.docsDryRunAction = preview.action;
      return result;
    }

    const docsStartMs = performance.now();
    const spinner = this.output.spinner('Syncing docs...');
    const result = await syncDocsWithDefaults(this.tbdRoot);
    spinner.stop();

    // Report results
    printDocSyncResult(this.output, result);
    this.emitPhaseTiming('docs', docsStartMs);
    await printForkDriftNotice(this.output, this.tbdRoot);
    return result;
  }

  /** Report what the issue surface would do, without touching shared state. */
  private async previewIssueSync(): Promise<void> {
    const { config, ready } = await previewDataSyncContext(this.tbdRoot);
    const syncBranch = config.sync.branch;
    const remote = config.sync.remote;
    this.dryRunPlan.issues = { syncBranch, remote, prepareDataSyncState: !ready };
    if (this.output.isJson) {
      return;
    }
    if (!ready) {
      this.output.dryRun(
        'Would prepare the shared data-sync state (worktree, layout, or config format) first',
      );
    }
    this.output.dryRun('Would sync repository', { syncBranch, remote });
  }

  /**
   * Under `--json`, print the dry-run plan as the one stdout document, keeping the
   * `action`, `syncBranch`, and `remote` keys earlier releases printed for the issue
   * surface. Text mode printed each surface's line as it ran.
   */
  private printDryRunPlan(): void {
    if (!this.output.isJson) {
      return;
    }
    const { docs, issues, integrations } = this.dryRunPlan;
    const action = issues
      ? 'Would sync repository'
      : docs
        ? this.docsDryRunAction
        : integrations?.runs
          ? 'Would sync external trackers'
          : 'Nothing to sync';
    this.output.dryRun(action, { ...issues, docs, integrations });
  }

  /**
   * Show the issue surface's sync status. An observer under tbd-design.md §3.7: it takes
   * no lock, prepares nothing (a missing worktree stays missing, a config that needs
   * migrating stays as it is), reads the worktree without optional locks, and fetches
   * the remote tip without writing a ref or `FETCH_HEAD`, so it cannot race a
   * concurrent sync or status.
   */
  private async showIssueStatus(): Promise<void> {
    const { config, sharedPaths, health } = await inspectDataSyncState(this.tbdRoot);
    const syncBranch = config.sync.branch;
    const remote = config.sync.remote;
    if (!health.valid) {
      this.output.notice(
        `The data-sync worktree is ${health.status}, so local changes are not shown; ` +
          'the next tbd command that reads issues re-creates it.',
        { worktree: health.status },
      );
    }
    const status = await this.getSyncStatus(
      syncBranch,
      remote,
      health.valid ? sharedPaths.sharedWorktreePath : null,
      health.status,
    );

    this.output.data(status, () => {
      const colors = this.output.getColors();

      if (status.synced) {
        this.output.success('Repository is in sync');
        return;
      }

      console.log(colors.bold(`Sync status: ${syncBranch} ↔ ${remote}/${syncBranch}`));
      console.log('');

      if (status.ahead > 0) {
        console.log(`  ${colors.id(`↑ ${status.ahead}`)} commit(s) ahead (to push)`);
      }
      if (status.behind > 0) {
        console.log(`  ${colors.dim(`↓ ${status.behind}`)} commit(s) behind (to pull)`);
      }
      // Not in sync, yet nothing counted: the remote's tip was not available to count.
      if (
        status.ahead === 0 &&
        status.behind === 0 &&
        status.localChanges.length === 0 &&
        status.remoteChanges.length === 0
      ) {
        console.log(`  No commits to push or pull against the last fetched copy`);
      }

      if (status.localChanges.length > 0) {
        console.log('');
        console.log(colors.bold('Local changes (not yet pushed):'));
        for (const change of status.localChanges) {
          console.log(`  ${change}`);
        }
      }

      if (status.remoteChanges.length > 0) {
        console.log('');
        console.log(colors.bold('Remote changes (not yet pulled):'));
        for (const change of status.remoteChanges) {
          console.log(`  ${change}`);
        }
      }
    });
  }

  /** @param worktreePath The sync worktree, or null when it is not there to read. */
  private async getSyncStatus(
    syncBranch: string,
    remote: string,
    worktreePath: string | null,
    worktree: WorktreeStatus,
  ): Promise<SyncStatus> {
    const localChanges: string[] = [];
    const remoteChanges: string[] = [];

    // Check for uncommitted changes in the worktree
    // FIX Bug 2: Previously ran git status on main branch where data-sync/ is gitignored.
    // Now check worktree status directly.
    // See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md
    try {
      // Untrimmed: the porcelain status columns are positional, and the first line
      // starts with a space when its entry is unstaged. Without optional locks: a
      // refreshing `git status` rewrites the index, and a writer's `git add` at that
      // instant would fail on `index.lock`.
      const status = worktreePath
        ? await gitUntrimmed('--no-optional-locks', '-C', worktreePath, 'status', '--porcelain')
        : '';
      if (status) {
        for (const line of status.split('\n')) {
          if (!line) {
            continue;
          }
          const statusCode = line.slice(0, 2).trim();
          const file = line.slice(3);
          if (statusCode === 'M') {
            localChanges.push(`modified: ${file}`);
          } else if (statusCode === 'A' || statusCode === '??') {
            localChanges.push(`new: ${file}`);
          } else if (statusCode === 'D') {
            localChanges.push(`deleted: ${file}`);
          }
        }
      }
    } catch {
      this.output.debug('Git worktree not available');
    }

    // Compare against the remote tip read without writing any ref. When the remote
    // cannot be read, say so and compare with the last fetched copy instead: reporting
    // "in sync" for a remote nobody checked is staleness that looks like success.
    const observed = await observeRemoteTip(this.tbdRoot, remote, syncBranch);
    const remoteChecked = observed.status !== 'check-failed';
    // Whether the counts below are against the remote's actual tip.
    const remoteCounted = observed.status === 'present' || observed.status === 'absent';
    let remoteTip: string | null = observed.status === 'present' ? observed.tip : null;
    if (observed.status === 'check-failed') {
      const reason = describeGitFailure(observed.error);
      this.output.notice(
        `Could not read ${remote}/${syncBranch} (${reason}); ahead and behind compare ` +
          'with the last fetched copy, if any.',
        { remoteChecked: false, reason },
      );
    } else if (observed.status === 'unfetched') {
      // The remote answered, so it is not "unreadable": it has commits this clone could
      // not store to count (a read-only object store, for one).
      const reason = describeGitFailure(observed.error);
      this.output.notice(
        `${remote}/${syncBranch} is at ${observed.tip.slice(0, 7)}, but its commits could ` +
          `not be fetched to count them (${reason}); ahead and behind compare with the ` +
          'last fetched copy, if any.',
        { remoteChecked: true, remoteTip: observed.tip, fetched: false, reason },
      );
    }
    if (!remoteCounted) {
      remoteTip = await this.resolveCommit(`refs/remotes/${remote}/${syncBranch}`);
    }
    const localTip = await this.resolveCommit(`refs/heads/${syncBranch}`);

    const count = async (range: string): Promise<number> =>
      parseInt(await git('-C', this.tbdRoot, 'rev-list', '--count', range), 10) || 0;
    const ahead = localTip ? await count(remoteTip ? `${remoteTip}..${localTip}` : localTip) : 0;
    const behind = remoteTip ? await count(localTip ? `${localTip}..${remoteTip}` : remoteTip) : 0;
    if (behind > 0 && remoteTip) {
      const logOutput = await git(
        '-C',
        this.tbdRoot,
        'log',
        '--oneline',
        '--max-count=10',
        localTip ? `${localTip}..${remoteTip}` : remoteTip,
      );
      for (const line of logOutput.split('\n')) {
        if (line) {
          remoteChanges.push(line);
        }
      }
    }

    return {
      synced:
        remoteCounted &&
        localChanges.length === 0 &&
        remoteChanges.length === 0 &&
        ahead === 0 &&
        behind === 0,
      localChanges,
      remoteChanges,
      syncBranch,
      remote,
      ahead,
      behind,
      remoteChecked,
      remoteTip:
        observed.status === 'present' || observed.status === 'unfetched' ? observed.tip : null,
      fetched: remoteCounted,
      worktree,
    };
  }

  /** The commit a ref points at, or null when it does not exist. */
  private async resolveCommit(ref: string): Promise<string | null> {
    try {
      return await git('-C', this.tbdRoot, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
    } catch {
      return null;
    }
  }

  private async pullChanges(syncBranch: string, remote: string): Promise<void> {
    const spinner = this.output.spinner('Pulling from remote...');
    try {
      await git('fetch', remote, trackingRefspec(remote, syncBranch));

      // Get list of changed files
      let behind = 0;
      try {
        const behindOutput = await git(
          'rev-list',
          '--count',
          `${syncBranch}..${remote}/${syncBranch}`,
        );
        behind = parseInt(behindOutput, 10) || 0;
      } catch {
        this.output.debug('Branch does not exist');
      }

      spinner.stop();
      if (behind === 0) {
        this.output.success('Already up to date');
        return;
      }

      await ensureWorktreeAttachedToBranch(this.worktreePath, syncBranch);
      await git('-C', this.worktreePath, 'merge', '--ff-only', `${remote}/${syncBranch}`);

      this.output.success(`Pulled ${behind} change(s) from ${remote}/${syncBranch}`);
    } catch (error) {
      spinner.stop();
      const msg = (error as Error).message;
      if (msg.includes('not found') || msg.includes('does not exist')) {
        this.output.info(`Remote branch ${remote}/${syncBranch} does not exist yet`);
      } else {
        throw new SyncError(`Failed to pull: ${msg}`);
      }
    }
  }

  /**
   * Commit any uncommitted changes in the worktree to the sync branch.
   * This must be called before pushing to ensure changes are captured.
   *
   * @returns Tallies of new/updated/deleted files committed
   */
  private async commitWorktreeChanges(): Promise<SyncTallies> {
    // Use tbdRoot to derive worktree path consistently
    // FIX Bug 1: Previously used process.cwd() which fails if not in repo root
    // See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md
    const worktreePath = this.worktreePath;

    try {
      await assertNoUnfinishedMerge(worktreePath);
      // Ensure worktree is attached to sync branch (repair old tbd repos)
      await ensureWorktreeAttachedToBranch(worktreePath, this.syncBranch);

      // Check for uncommitted changes (untracked, modified, or deleted)
      const status = await git('-C', worktreePath, 'status', '--porcelain');
      if (!status || status.trim() === '') {
        return emptyTallies(); // Nothing to commit
      }

      // Parse status to get tallies
      const tallies = parseGitStatus(status);
      const fileCount = tallies.new + tallies.updated + tallies.deleted;

      // Stage all changes
      await git('-C', worktreePath, 'add', '-A');

      // Commit the changes
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      await gitCommit(
        worktreePath,
        '-m',
        `tbd sync: ${timestamp} (${fileCount} file${fileCount === 1 ? '' : 's'})`,
      );

      return tallies;
    } catch (error) {
      // If commit fails (e.g., nothing to commit after staging), that's ok
      const msg = (error as Error).message;
      if (msg.includes('nothing to commit')) {
        return emptyTallies();
      }
      throw error;
    }
  }

  /**
   * Abort the sync if any bead file fails to parse, naming the offending
   * file(s). Prevents the silent "received N updated" success over a store left
   * corrupted by a merge. See issue #155.
   */
  private async assertNoCorruptBeads(): Promise<void> {
    const invalid = await findInvalidBeads(this.dataSyncDir);
    if (invalid.length > 0) {
      throw new SyncError(
        `Sync left ${invalid.length} unreadable bead file(s):\n` +
          invalid.map((i) => `  - ${i.file}: ${i.reason}`).join('\n') +
          `\n\nThis is a bug in tbd sync. Please report it and resolve the file(s) in:\n` +
          `  ${this.worktreePath}`,
      );
    }
  }

  private async pushChanges(syncBranch: string, remote: string): Promise<void> {
    const spinner = this.output.spinner('Pushing to remote...');
    try {
      // Commit any uncommitted changes in the worktree before pushing
      const committedTallies = await this.commitWorktreeChanges();
      const committedCount =
        committedTallies.new + committedTallies.updated + committedTallies.deleted;
      if (committedCount > 0) {
        this.output.info(`Committed ${committedCount} file(s) to sync branch`);
      }

      // Check how many commits we're ahead of remote
      let ahead = 0;
      try {
        await git('fetch', remote, trackingRefspec(remote, syncBranch));
        const aheadOutput = await git(
          'rev-list',
          '--count',
          `${remote}/${syncBranch}..${syncBranch}`,
        );
        ahead = parseInt(aheadOutput, 10) || 0;
        this.output.debug(`Ahead of remote by ${ahead} commit(s)`);
      } catch {
        // Remote branch doesn't exist - count all local commits
        try {
          const countOutput = await git('rev-list', '--count', syncBranch);
          ahead = parseInt(countOutput, 10) || 0;
          this.output.debug(`Remote branch not found, ${ahead} local commit(s) to push`);
        } catch {
          ahead = 0;
          this.output.debug('Could not count local commits');
        }
      }

      if (ahead === 0) {
        spinner.stop();
        this.output.success('Already up to date');
        return;
      }

      // Use push with retry
      const result = await this.doPushWithRetry(syncBranch, remote);
      spinner.stop();

      if (result.success) {
        if (result.conflicts && result.conflicts.length > 0) {
          // Same rule as the sync summary: only claim the attic when the attic has it.
          const unarchived = this.conflictsNotArchived;
          this.output.success(
            `Pushed to ${remote}/${syncBranch} (${result.conflicts.length} conflict(s)` +
              (unarchived > 0
                ? `, ${unarchived} NOT preserved in attic — see warnings)`
                : ' preserved in attic)'),
          );
        } else {
          this.output.success(`Pushed ${ahead} commit(s) to ${remote}/${syncBranch}`);
        }
      } else {
        throw new SyncError(`Failed to push: ${result.error}`);
      }
    } catch (error) {
      spinner.stop();
      if (error instanceof SyncError) {
        throw error;
      }
      throw new SyncError(`Failed to push: ${(error as Error).message}`);
    }
  }

  /**
   * Integrate the remote sync branch into the local worktree with a real git
   * merge, resolving bead conflicts through the structured field-level engine
   * (never git's line-based text merge), reconciling ID mappings, committing the
   * result, and asserting no bead was left corrupt.
   *
   * Shared by the pull/full-sync path and the push-retry path so both integrate
   * the remote identically, and so a rejected push actually advances local
   * `tbd-sync` to include the remote before retrying, instead of looping on the
   * same non-fast-forward commit. See issue #155.
   *
   * @returns field-level conflict entries (the caller preserves them in attic).
   */
  /**
   * Write one attic entry per value the bead merge discarded.
   *
   * Same writer, same directory, same entry format as a workspace import
   * (`file/attic-entry.ts`), so `tbd attic list`, `show` and `restore` work on a sync
   * conflict exactly as they do on an import conflict, and a client on an older release
   * reads these entries too — its `AtticEntrySchema` and attic commands are unchanged.
   *
   * Archiving is best effort per entry: a merge that has already been resolved must not
   * fail because a recovery copy could not be written. But a failure is counted as well as
   * warned about, because the per-entry lines are `info` — invisible without `--verbose` —
   * and the summary line every run prints would otherwise go on saying the values are
   * recoverable when they are not.
   */
  private async archiveConflicts(conflicts: ConflictEntry[]): Promise<void> {
    if (conflicts.length === 0) {
      return;
    }
    const atticDir = join(this.dataSyncDir, 'attic');
    const archived: string[] = [];
    for (const conflict of conflicts) {
      try {
        archived.push(await saveConflictToAttic(atticDir, conflict));
      } catch (error) {
        this.conflictsNotArchived += 1;
        this.output.warn(
          `Could not archive the ${conflict.field} value dropped from ${conflict.issue_id}: ` +
            (error as Error).message,
        );
      }
    }
    if (archived.length > 0) {
      // One line, not one per entry: a large merge archives dozens, and a --verbose log
      // that scrolls the rest of the run off the screen is not more informative.
      this.output.info(`Archived ${archived.length} conflict(s): ${archived.join(', ')}`);
    }
  }

  private async mergeRemoteIntoSyncBranch(
    syncBranch: string,
    remote: string,
  ): Promise<ConflictEntry[]> {
    const worktreePath = this.worktreePath;
    const conflicts: ConflictEntry[] = [];

    // Git takes merge attributes from this worktree, not from the branch merged in, so a
    // bead file two clones both changed reaches the structured merge below only if
    // `issues/.gitattributes` is here first. Checked here as well as in fullSync because
    // a rejected `tbd sync --push` merges through this function without passing there.
    await this.ensureMergeAttributes(syncBranch, remote);

    // Track HEAD before merge for debug log
    let headBeforeMerge = '';
    try {
      headBeforeMerge = (await git('-C', worktreePath, 'rev-parse', 'HEAD')).trim();
    } catch {
      // Ignore - just won't show debug log
    }

    // Merge remote into local using worktree
    // This is a proper git merge that preserves both local and remote changes
    try {
      await git(
        '-C',
        worktreePath,
        'merge',
        `${remote}/${syncBranch}`,
        '-m',
        'tbd sync: merge remote changes',
      );
      this.output.debug('Merged remote changes');

      // Show received commits in debug mode
      // Use syncBranch explicitly; bare `HEAD` would resolve to the user's
      // current working branch, not the tbd-sync branch in the worktree.
      if (headBeforeMerge) {
        await this.showGitLogDebug('Commits received', `${headBeforeMerge}..${syncBranch}`);
      }

      // Reconcile ID mappings after clean merge.
      // A git merge may add issue files without corresponding ids.yml entries
      // (e.g., when outbox issues were committed to a feature branch).
      // Try to recover original short IDs from the remote's mapping to preserve
      // ID stability (so existing references in docs/PRs remain valid).
      const postMergeIssues = await listIssues(this.dataSyncDir);
      const postMergeMapping = await loadIdMapping(this.dataSyncDir);

      // Load historical mapping from remote to recover original short IDs
      let historicalMapping: Awaited<ReturnType<typeof loadIdMapping>> | undefined;
      try {
        const remoteIdsContent = await git(
          'show',
          `${remote}/${syncBranch}:${DATA_SYNC_DIR}/mappings/ids.yml`,
        );
        if (remoteIdsContent) {
          historicalMapping = parseIdMappingFromYaml(remoteIdsContent);
        }
      } catch {
        // Remote mapping not available - will generate new IDs
      }

      const reconcileResult = reconcileMappings(
        postMergeIssues.map((i) => i.id),
        postMergeMapping,
        historicalMapping,
      );
      const totalReconciled = reconcileResult.created.length + reconcileResult.recovered.length;
      if (totalReconciled > 0) {
        await saveIdMapping(this.dataSyncDir, postMergeMapping);
        // Commit the updated mapping so it's included in the push
        await git('-C', worktreePath, 'add', '-A');
        try {
          await gitCommit(
            worktreePath,
            '--no-verify',
            '-m',
            `tbd sync: reconcile ${totalReconciled} missing ID mapping(s)`,
          );
        } catch {
          // Nothing to commit if mapping file was unchanged
        }
        if (reconcileResult.recovered.length > 0) {
          this.output.debug(
            `Recovered ${reconcileResult.recovered.length} ID mapping(s) from history`,
          );
        }
        if (reconcileResult.created.length > 0) {
          this.output.debug(
            `Created ${reconcileResult.created.length} new ID mapping(s) (no history available)`,
          );
        }
      }
    } catch (error) {
      const mergeRef = await git(
        '-C',
        worktreePath,
        'rev-parse',
        '--quiet',
        '--verify',
        'MERGE_HEAD',
      ).catch(() => '');
      if (!mergeRef) {
        throw new SyncError(`Could not merge ${remote}/${syncBranch}: ${(error as Error).message}`);
      }
      // Merge conflict - try to resolve at file level
      this.output.info(`Merge conflict, attempting file-level resolution`);

      // Resolve each conflicted bead with a structured three-way merge read
      // from git refs (HEAD = ours, MERGE_HEAD = theirs). Reading committed
      // blobs means a marker-corrupted working file is never parsed, and the
      // real merge-base lets union fields (e.g. child_order_hints) combine
      // both sides instead of one winning. See issue #155.
      const conflictedList = await git(
        '-C',
        worktreePath,
        'diff',
        '--name-only',
        '--diff-filter=U',
        '--',
        `${DATA_SYNC_DIR}/issues`,
      );
      const conflictedIds = conflictedList
        .split('\n')
        .map((f) => f.trim())
        .filter((f) => f.endsWith('.md'))
        .map((f) => basename(f, '.md'));
      // Resolve every conflicted bead in memory before writing any file.
      // Parse/merge failures (e.g. corrupt remote YAML) intentionally preserve
      // MERGE_HEAD so sync refuses lossy retries until repaired (see
      // sync-lifecycle-recovery.test.ts). Whole-file size overflows (>8 MiB) or
      // write failures abort MERGE_HEAD cleanly so sync is never wedged.
      const resolvedMerges: {
        id: string;
        result: NonNullable<Awaited<ReturnType<typeof mergeBeadAcrossRefs>>>;
      }[] = [];
      for (const id of conflictedIds) {
        // The helper returns null only for a legitimately absent bead. Any
        // thrown error is corruption (e.g. a committed bead that fails to
        // parse) or an unexpected git failure; fail loudly rather than
        // skip, so we never silently drop a conflicted bead. (#155 review)
        let result: Awaited<ReturnType<typeof mergeBeadAcrossRefs>>;
        try {
          result = await mergeBeadAcrossRefs(worktreePath, id, 'HEAD', 'MERGE_HEAD');
        } catch (error) {
          throw new SyncError(
            `Failed to merge bead ${id} during sync: ${(error as Error).message}`,
          );
        }
        if (result) {
          resolvedMerges.push({ id, result });
        }
      }

      try {
        for (const { id, result } of resolvedMerges) {
          const serializedBytes = Buffer.byteLength(serializeIssue(result.merged), 'utf8');
          if (serializedBytes > MAX_ISSUE_FILE_BYTES) {
            throw new SyncError(
              `Failed to merge bead ${id} during sync: Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`,
            );
          }
        }
        for (const { result } of resolvedMerges) {
          await writeIssue(this.dataSyncDir, result.merged);
          conflicts.push(...result.conflicts);
        }
      } catch (error) {
        await git('-C', worktreePath, 'merge', '--abort').catch(() => undefined);
        if (error instanceof SyncError) {
          throw error;
        }
        throw new SyncError(
          `Failed to write resolved merge conflicts during sync: ${(error as Error).message}`,
        );
      }

      // Resolve conflicted bridge state (integration link records, intents,
      // meta cache) by the newest-observation rule. Without this, a bridge
      // conflict would trip the conflict-marker safety check below and fail
      // the whole sync.
      const bridgeResolution = await resolveBridgeConflicts(worktreePath);
      if (bridgeResolution.resolved + bridgeResolution.deleted > 0) {
        this.output.debug(
          `Resolved ${bridgeResolution.resolved} bridge record(s), ` +
            `${bridgeResolution.deleted} deletion(s) honored`,
        );
      }

      // Merge ids.yml (ID mappings are always additive, so we union both sides)
      // Also capture the remote mapping for recovery of original short IDs.
      // The on-disk ids.yml may contain conflict markers after a failed git merge,
      // so we resolve conflicts by extracting both sides and merging.
      let conflictRemoteMapping: Awaited<ReturnType<typeof loadIdMapping>> | undefined;
      try {
        const remoteIdsContent = await git(
          'show',
          `${remote}/${syncBranch}:${DATA_SYNC_DIR}/mappings/ids.yml`,
        );
        if (remoteIdsContent) {
          conflictRemoteMapping = parseIdMappingFromYaml(remoteIdsContent);
          // Read the on-disk file (which may have conflict markers) and resolve
          const idsPath = join(this.dataSyncDir, 'mappings', 'ids.yml');
          const rawContent = await readFile(idsPath, 'utf-8');
          const localMapping = resolveIdMappingConflicts(rawContent);
          const mergedMapping = mergeIdMappings(localMapping, conflictRemoteMapping);
          await replaceRecoveredIdMapping(this.dataSyncDir, mergedMapping);
          this.output.debug(
            `Merged ID mappings: ${localMapping.shortToUlid.size} local + ${conflictRemoteMapping.shortToUlid.size} remote = ${mergedMapping.shortToUlid.size} total`,
          );
        }
      } catch (error) {
        // Remote ids.yml doesn't exist or can't be parsed - keep local
        this.output.debug(`Could not merge ids.yml: ${(error as Error).message}`);
      }

      // Reconcile any remaining issues without mappings after conflict resolution.
      // Use the remote mapping as historical source to recover original short IDs.
      {
        const allIssues = await listIssues(this.dataSyncDir);
        const currentMapping = await loadIdMapping(this.dataSyncDir);
        const reconcileResult = reconcileMappings(
          allIssues.map((i) => i.id),
          currentMapping,
          conflictRemoteMapping,
        );
        const totalReconciled = reconcileResult.created.length + reconcileResult.recovered.length;
        if (totalReconciled > 0) {
          await saveIdMapping(this.dataSyncDir, currentMapping);
          if (reconcileResult.recovered.length > 0) {
            this.output.debug(
              `Recovered ${reconcileResult.recovered.length} ID mapping(s) from remote`,
            );
          }
          if (reconcileResult.created.length > 0) {
            this.output.debug(
              `Created ${reconcileResult.created.length} new ID mapping(s) after conflict resolution`,
            );
          }
        }
      }

      // Archive every value the merge had to drop, BEFORE staging, so the entries ride
      // the same commit as the resolution that produced them and reach every clone.
      //
      // Without this the losing value existed only in git history: the sync reported
      // "conflict(s) preserved in attic" and nothing had been written there. The attic
      // is append-only and never read back into live bead state — it exists so a merge
      // that discarded the wrong side can be undone — so writing here cannot change
      // what the merge decided.
      await this.archiveConflicts(conflicts);

      // Stage resolved files and complete merge
      // Use --no-verify to bypass parent repo hooks (lefthook, husky, etc.)
      await git('-C', worktreePath, 'add', '-A');

      // SAFETY CHECK: Never commit files with unresolved merge conflict markers
      // This prevents the bug where ids.yml or other files get committed with
      // <<<<<<< HEAD markers still present
      const conflictCheck = await git(
        '-C',
        worktreePath,
        'diff',
        '--cached',
        '-S<<<<<<< ',
        '--name-only',
      );
      if (conflictCheck.trim()) {
        const conflictedFiles = conflictCheck.trim().split('\n');
        throw new SyncError(
          `Cannot commit: ${conflictedFiles.length} file(s) still have merge conflict markers:\n` +
            conflictedFiles.map((f) => `  - ${f}`).join('\n') +
            `\n\nThis is a bug in tbd sync. Please report it and manually resolve conflicts in:\n` +
            `  ${worktreePath}`,
        );
      }

      try {
        await gitCommit(worktreePath, '--no-verify', '-m', 'tbd sync: resolved merge conflicts');
      } catch (error) {
        throw new SyncError(
          `Could not commit the resolved sync merge in ${worktreePath}: ${(error as Error).message}`,
        );
      }
    }

    // Never report a successful sync over a corrupted store: if the merge
    // left any bead unparseable, fail loudly and name it. See issue #155.
    await this.assertNoCorruptBeads();
    return conflicts;
  }

  /**
   * Put the merge attributes on the sync branch before a merge, taking the fetched remote's
   * copy of a file it already publishes (see `ensureDataSyncMergeAttributes`).
   *
   * A failure is raised as a SyncError on purpose. Both callers run inside the full sync's
   * `try`, whose `catch` reads any other error as a first-sync fetch failure and carries
   * on, so a plain error here would skip the merge and still report the sync as done.
   */
  private async ensureMergeAttributes(syncBranch: string, remote: string): Promise<void> {
    try {
      await ensureDataSyncMergeAttributes(this.worktreePath, `${remote}/${syncBranch}`);
    } catch (error) {
      throw new SyncError(
        `Could not add the tbd-sync merge attributes before merging: ${(error as Error).message}`,
      );
    }
  }

  private async doPushWithRetry(syncBranch: string, remote: string): Promise<PushResult> {
    return pushWithRetry(
      syncBranch,
      remote,
      async () => {
        // Merge callback, invoked when a push is rejected because the remote
        // advanced after our fetch. Do a REAL merge of the remote into the local
        // sync branch (committing the integration) via the same path the pull
        // uses, so the retried push fast-forwards instead of being rejected
        // again on the same non-fast-forward commit. See issue #155.
        return this.mergeRemoteIntoSyncBranch(syncBranch, remote);
      },
      this.tbdRoot,
    );
  }

  /**
   * Show git log --stat output in debug mode.
   * Used to display commits that were synced.
   *
   * @param label - Label for the debug output (e.g., "Commits sent")
   * @param args - Arguments to pass to `git log` after `--stat --oneline`
   *   Must include explicit branch/ref to avoid showing commits from the wrong branch.
   */
  private async showGitLogDebug(label: string, ...args: string[]): Promise<void> {
    try {
      const logOutput = await git('log', '--stat', '--oneline', ...args);
      if (logOutput.trim()) {
        this.output.debug(`${label}:`);
        for (const line of logOutput.split('\n')) {
          this.output.debug(`  ${line}`);
        }
      }
    } catch {
      // Ignore errors - log is just for debugging
    }
  }

  /**
   * Recover when another fetch installed the advertised tip. Carry an unverified
   * failure back to full sync so it can still try to publish queued local work.
   */
  private async fetchForFullSync(syncBranch: string, remote: string): Promise<FullSyncFetchResult> {
    try {
      await git('fetch', remote, trackingRefspec(remote, syncBranch));
    } catch (error) {
      const observed = await observeRemoteTip(this.tbdRoot, remote, syncBranch);
      if (observed.status === 'absent') {
        return { status: 'absent' };
      }
      if (observed.status === 'check-failed') {
        return { status: 'unverified', cause: describeGitFailure(error) };
      }
      const trackedTip = await this.resolveCommit(`refs/remotes/${remote}/${syncBranch}`);
      if (trackedTip !== observed.tip) {
        throw new SyncError(
          `Failed to fetch ${remote}/${syncBranch}: ${describeGitFailure(error)}\nRun tbd sync again to retry.`,
        );
      }
    }
    return { status: 'ready' };
  }

  private async fullSync(
    syncBranch: string,
    remote: string,
    options: { force?: boolean; autoSave?: boolean; outbox?: boolean } = {},
  ): Promise<void> {
    const fullSyncStartMs = performance.now();
    const spinner = this.output.spinner('Syncing with remote...');
    const summary: SyncSummary = emptySummary();
    const conflicts: ConflictEntry[] = [];
    let fetchResult: FullSyncFetchResult | undefined;

    try {
      // STEP 1: Commit local changes FIRST (before pulling)
      // This ensures local work is preserved before we incorporate remote changes.
      const committedTallies = await this.commitWorktreeChanges();
      // Add committed changes to sent tallies
      summary.sent.new += committedTallies.new;
      summary.sent.updated += committedTallies.updated;
      summary.sent.deleted += committedTallies.deleted;
      if (hasTallies(committedTallies)) {
        const count = committedTallies.new + committedTallies.updated + committedTallies.deleted;
        this.output.debug(`Committed ${count} file(s) to sync branch`);
      }

      // STEP 2: Fetch remote
      fetchResult = await this.fetchForFullSync(syncBranch, remote);
      if (fetchResult.status === 'unverified') {
        this.output.debug(`Could not verify remote after fetch failed: ${fetchResult.cause}`);
      }

      if (fetchResult.status === 'ready') {
        // Detect unrelated histories UP FRONT (post-fetch), before any merge or
        // conflict/retry work, so sync does no misleading work, diagnostics
        // point at the right phase, and pushWithRetry is never run against an
        // unrelated remote (no wasted retries). The rescue is `tbd doctor --fix`.
        if ((await checkRemoteBranchHealth(remote, syncBranch)).unrelated) {
          throw new UnrelatedHistoriesError(remote, syncBranch);
        }

        // Get file-level changes from remote using git diff
        let behindCommits = 0;
        try {
          const behindOutput = await git(
            'rev-list',
            '--count',
            `${syncBranch}..${remote}/${syncBranch}`,
          );
          behindCommits = parseInt(behindOutput, 10) || 0;
          this.output.debug(`Behind remote by ${behindCommits} commit(s)`);

          // Get file-level tallies for received changes
          if (behindCommits > 0) {
            try {
              const diffOutput = await git(
                'diff',
                '--name-status',
                `${syncBranch}..${remote}/${syncBranch}`,
              );
              const receivedTallies = parseGitDiff(diffOutput);
              summary.received.new += receivedTallies.new;
              summary.received.updated += receivedTallies.updated;
              summary.received.deleted += receivedTallies.deleted;
            } catch {
              // If we can't get detailed diff, just track commit count
              this.output.debug('Could not get detailed diff for received changes');
            }
          }
        } catch {
          // Branch doesn't exist on remote
          this.output.debug('Remote sync branch does not exist yet');
        }

        // Ensure the merge attributes (bead files merge=binary, ids.yml merge=union) are on
        // this branch, so a repository initialized by an older tbd gets them on its next
        // sync. The merge below checks again; this call is here so every full sync publishes
        // them, even from a clone that never has to merge, because an older client applies
        // them only once they reach its own branch.
        await this.ensureMergeAttributes(syncBranch, remote);

        // STEP 3: If remote has changes, merge them in
        if (behindCommits > 0) {
          const mergeConflicts = await this.mergeRemoteIntoSyncBranch(syncBranch, remote);
          conflicts.push(...mergeConflicts);
        }
      }
    } catch (error) {
      if (error instanceof SyncError) {
        spinner.stop();
        throw error;
      }
      this.output.debug(`Could not prepare issue sync: ${(error as Error).message}`);
    }

    // Integration fold, on by default (`on_tbd_sync` defaults to `guarded`;
    // enabling a provider is the opt-in to a bounded fold, while `auto`
    // explicitly waives the bulk thresholds). This is the one correct moment
    // for it: AFTER pull/merge (so reconciliation sees other machines' bead
    // changes instead of pushing stale state to the tracker) and BEFORE the
    // push (so the beads and bridge records it writes ride this very push).
    // A failure is contained until git sync finishes, then the outer surface
    // rollup returns a non-zero exit.
    //
    // `auto` affirms the bulk thresholds, which is why `guarded` exists: the
    // fold is non-interactive, so under `guarded` the bulk guard refuses an
    // oversized run and reports it rather than writing it, leaving
    // `tbd integration sync` for the reviewed pass.
    let integrationElapsedMs = 0;
    const foldPosture = this.config
      ? syncFoldPosture(resolveSyncFoldMode(this.config.integrations))
      : undefined;
    if (
      this.syncIntegrations &&
      this.config &&
      !integrationsInert(this.config) &&
      foldPosture?.runs
    ) {
      const startMs = performance.now();
      try {
        const reports = await runEnabledIntegrations(
          {
            tbdRoot: this.tbdRoot,
            config: this.config,
            dataSyncDir: this.dataSyncDir,
            worktreePath: this.worktreePath,
          },
          {
            assumeYes: foldPosture.assumeYes,
            interactive: false,
            dryRun: foldPosture.dryRun,
          },
        );
        this.reportIntegrationRun(reports, foldPosture.dryRun);
        this.emitPhaseTiming(this.integrationPhaseLabel(reports), startMs);
        this.assertIntegrationReportsHealthy(reports);
      } catch (error) {
        // Contained: git sync continues and completes. Reported here, and the
        // surface rollup names it at the end.
        this.integrationFailure = error;
        this.output.warn(
          `Integration sync failed; continuing with git sync. ` +
            `Run \`tbd integration sync\` for details. ` +
            `(${error instanceof Error ? error.message : String(error)})`,
        );
      } finally {
        integrationElapsedMs = performance.now() - startMs;
        this.integrationsRan = true;
      }
    }

    // Check how many commits we're ahead of remote (if any)
    let aheadCommits = 0;
    try {
      const aheadOutput = await git(
        'rev-list',
        '--count',
        `${remote}/${syncBranch}..${syncBranch}`,
      );
      aheadCommits = parseInt(aheadOutput, 10) || 0;
      this.output.debug(`Ahead of remote by ${aheadCommits} commit(s)`);
    } catch {
      // Remote branch doesn't exist - count all local commits on sync branch
      try {
        const countOutput = await git('rev-list', '--count', syncBranch);
        aheadCommits = parseInt(countOutput, 10) || 0;
        this.output.debug(`Remote branch not found, ${aheadCommits} local commit(s) to push`);
      } catch {
        aheadCommits = 0;
        this.output.debug('Could not count local commits');
      }
    }

    // Push if we have commits ahead of remote
    let pushFailed = false;
    let pushError = '';
    if (aheadCommits > 0) {
      this.output.debug(`Pushing ${aheadCommits} commit(s) to remote`);
      const result = await this.doPushWithRetry(syncBranch, remote);
      if (result.conflicts) {
        conflicts.push(...result.conflicts);
      }
      if (!result.success) {
        pushFailed = true;
        pushError = result.error ?? 'Unknown push error';
        this.output.debug(`Push failed: ${pushError}`);
      } else {
        // Show pushed commits in debug mode
        // Use syncBranch explicitly; bare `-N` would resolve against the user's
        // current working branch (HEAD), not the tbd-sync branch.
        await this.showGitLogDebug('Commits sent', syncBranch, `-${aheadCommits}`);
      }
    } else if (fetchResult?.status === 'unverified') {
      spinner.stop();
      throw new SyncError(
        `Failed to fetch ${remote}/${syncBranch}: ${fetchResult.cause}\nRun tbd sync again to retry.`,
      );
    } else if (fetchResult?.status === 'absent') {
      spinner.stop();
      throw new SyncError(
        `Remote branch ${remote}/${syncBranch} does not exist.\nRun tbd sync --push to publish the local sync branch.`,
      );
    } else {
      this.output.debug('No commits to push');
    }

    summary.conflicts = conflicts.length;
    if (this.conflictsNotArchived > 0) {
      summary.conflictsNotArchived = this.conflictsNotArchived;
    }
    spinner.stop();

    // Report push failure - classify error and take appropriate action
    if (pushFailed) {
      // Defense in depth: a push can still fail with unrelated histories if the
      // remote became unrelated after our up-front check. Surface the dedicated
      // remediation rather than the generic "Remote has conflicting changes".
      if ((await checkRemoteBranchHealth(remote, syncBranch)).unrelated) {
        throw new UnrelatedHistoriesError(remote, syncBranch);
      }

      // Extract meaningful error display string
      let displayError = pushError;
      const httpMatch = /HTTP (\d+)/.exec(pushError);
      const curlMatch = /curl \d+ (.+?)(?:\n|$)/.exec(pushError);
      if (httpMatch) {
        displayError = `HTTP ${httpMatch[1]}${curlMatch ? ` - ${curlMatch[1]}` : ''}`;
      } else {
        // Fall back to first meaningful line (skip "Command failed: git push...")
        const lines = pushError.split('\n').filter((l) => l && !l.startsWith('Command failed'));
        displayError = lines[0] ?? pushError;
      }

      // Classify the error to determine recovery action
      const errorType = classifySyncError(pushError);

      this.output.data(
        {
          summary,
          conflicts: conflicts.length,
          pushFailed,
          pushError,
          unpushedCommits: aheadCommits,
          errorType,
        },
        () => {
          this.output.error(`Push failed: ${displayError}`);
          console.log(`  ${aheadCommits} commit(s) not pushed to remote.`);
        },
      );

      // Handle recovery based on error type (after output.data to avoid async callback)
      // Only show options in non-JSON mode
      let recovered = false;
      if (errorType === 'permanent' && options.autoSave !== false) {
        // Auto-save to outbox on permanent failure (data durably preserved).
        recovered = await this.handlePermanentFailure();
      } else if (!this.ctx.json) {
        if (errorType === 'transient') {
          // Suggest retry for transient failures
          console.log('');
          console.log('  This appears to be a temporary issue. Options:');
          console.log('    • Retry:  tbd sync');
          console.log('    • Save for later:  tbd save --outbox');
        } else {
          // Unknown error - suggest both options
          console.log('');
          console.log('  Options:');
          console.log('    • Retry:  tbd sync');
          console.log("    • Run 'tbd sync --status' to check status");
          console.log('    • Save for later:  tbd save --outbox');
        }
      }

      // A push failure is a hard failure that CI/scripts must be able to detect,
      // UNLESS the changes were durably saved to the outbox (the soft-fail
      // recovery path). Local commits remain on tbd-sync either way, but the
      // remote was not updated. (#158)
      if (!recovered) {
        process.exitCode = EXIT_OPERATIONAL_ERROR;
      }
      return;
    }

    // After successful push, import from outbox if it has data
    if (options.outbox !== false) {
      await this.maybeImportOutbox(syncBranch, remote);
    }

    this.output.data({ summary, conflicts: conflicts.length }, () => {
      const summaryText = formatSyncSummary(summary);
      if (!summaryText) {
        this.output.success('Already in sync');
      } else {
        this.output.success(`Synced: ${summaryText}`);
      }
    });
    this.emitPhaseDuration(
      'issues (fetch/merge/push)',
      Math.max(0, performance.now() - fullSyncStartMs - integrationElapsedMs),
    );
  }

  /**
   * Handle permanent push failure by auto-saving to outbox.
   * Called when push fails with a permanent error (e.g., HTTP 403).
   *
   * @returns true if the local changes are durably safe (saved to the outbox, or
   *   nothing needed saving); false if the auto-save itself failed. The caller
   *   uses this to decide the process exit code. (#158)
   */
  private async handlePermanentFailure(): Promise<boolean> {
    // Count issues in worktree to see if there's anything to save
    const worktreeIssues = await listIssues(this.dataSyncDir);
    if (worktreeIssues.length === 0) {
      console.log('');
      console.log('  No unsynced issues to save (already in sync with remote).');
      return true;
    }

    // Check existing outbox count before save
    let existingOutboxCount = 0;
    if (await workspaceExists(this.tbdRoot, 'outbox')) {
      const outboxPath = join(this.tbdRoot, '.tbd', 'workspaces', 'outbox');
      try {
        const existingIssues = await listIssues(outboxPath);
        existingOutboxCount = existingIssues.length;
      } catch {
        // Outbox exists but couldn't read - will be handled by saveToWorkspace
      }
    }

    try {
      // Auto-save to outbox (merges with existing outbox data via updatesOnly)
      const result = await saveToWorkspace(this.tbdRoot, this.dataSyncDir, { outbox: true });

      if (result.saved === 0) {
        // Nothing new to save - issues already in outbox from previous failure
        console.log('');
        console.log('  Issues already saved to outbox from previous sync attempt.');
        console.log('');
        console.log('  Your issues are safe. To recover later:');
        console.log("    1. Commit:  git add .tbd/workspaces && git commit -m 'tbd: save outbox'");
        console.log('    2. Push your working branch:  git push');
        console.log("    3. Run 'tbd sync' when push access is available");
        console.log('');
        console.log(
          '  WARNING: Do NOT add .tbd/workspaces/ to .gitignore -- that would cause data loss.',
        );
      } else {
        // Show saved count and total in outbox
        const totalInOutbox = existingOutboxCount + result.saved;
        if (existingOutboxCount > 0) {
          console.log('');
          this.output.success(
            `Saved ${result.saved} issue(s) to outbox (${totalInOutbox} total in outbox)`,
          );
        } else {
          console.log('');
          this.output.success(`Saved ${result.saved} issue(s) to outbox (automatic backup)`);
        }
        console.log('');
        console.log('  Your issues are safe. To recover later:');
        console.log("    1. Commit:  git add .tbd/workspaces && git commit -m 'tbd: save outbox'");
        console.log('    2. Push your working branch:  git push');
        console.log("    3. Run 'tbd sync' when push access is available");
        console.log('       (outbox will be imported automatically on successful sync)');
        console.log('');
        console.log(
          '  WARNING: Do NOT add .tbd/workspaces/ to .gitignore -- that would cause data loss.',
        );
      }
      return true;
    } catch (saveError) {
      // Auto-save failed - report both errors
      const saveErrorMsg = saveError instanceof Error ? saveError.message : String(saveError);
      console.log('');
      this.output.error(`Auto-save to outbox also failed: ${saveErrorMsg}`);
      console.log('');
      console.log("  Run 'tbd save --outbox' manually, or 'tbd doctor' to diagnose.");
      return false;
    }
  }

  /**
   * Import pending issues from outbox after a successful push.
   * Uses two-phase sync: import → commit → push → clear.
   * Only clears the outbox if all steps succeed.
   *
   * @param syncBranch - The sync branch name
   * @param remote - The remote name
   */
  private async maybeImportOutbox(syncBranch: string, remote: string): Promise<void> {
    // Check if outbox exists and has issues
    if (!(await workspaceExists(this.tbdRoot, 'outbox'))) {
      return; // No outbox - nothing to import
    }

    const outboxPath = join(this.tbdRoot, '.tbd', 'workspaces', 'outbox');
    let outboxIssues: Awaited<ReturnType<typeof listIssues>> = [];
    try {
      outboxIssues = await listIssues(outboxPath);
    } catch {
      return; // Can't read outbox - skip silently
    }

    if (outboxIssues.length === 0) {
      return; // Outbox is empty - nothing to import
    }

    try {
      // Step 1: Import from outbox (don't clear yet)
      const importResult = await importFromWorkspace(this.tbdRoot, this.dataSyncDir, {
        outbox: true,
        clearOnSuccess: false, // We'll clear manually after push succeeds
      });

      if (importResult.imported === 0) {
        return; // Nothing was actually imported
      }

      // Step 2: Commit the imported issues
      const committedTallies = await this.commitWorktreeChanges();
      if (committedTallies.new + committedTallies.updated + committedTallies.deleted === 0) {
        // Nothing to commit - issues were already in worktree
        // This can happen if outbox data was identical to worktree
        // Still clear the outbox since the data is already synced
        await deleteWorkspace(this.tbdRoot, 'outbox');
        return;
      }

      // Step 3: Push the imported issues
      const pushResult = await this.doPushWithRetry(syncBranch, remote);
      if (!pushResult.success) {
        // Secondary push failed - DON'T clear outbox
        // The issues are now in the worktree, so they'll be synced next time
        this.output.warn(
          `Could not push imported outbox issues: ${pushResult.error ?? 'unknown error'}`,
        );
        console.log('  Outbox preserved. Issues are in worktree and will sync next time.');
        return;
      }

      // Step 4: All succeeded - now clear the outbox
      await deleteWorkspace(this.tbdRoot, 'outbox');

      this.output.success(`Imported ${importResult.imported} issue(s) from outbox (also synced)`);
    } catch (err) {
      // Don't fail the whole sync - primary sync already succeeded
      const errMsg = err instanceof Error ? err.message : String(err);
      this.output.warn(`Could not sync outbox: ${errMsg}`);
      console.log('  Outbox preserved. Will retry on next sync.');
    }
  }
}

export const syncCommand = new Command('sync')
  .description('Synchronize issues and docs (both by default)')
  .option('--issues', 'Sync only issues (not docs or integrations)')
  .option('--docs', 'Sync only docs (not issues or integrations)')
  .option('--integrations', 'Sync only external trackers (not issues or docs)')
  .option('--push', 'Push local issue changes only')
  .option('--pull', 'Pull remote issue changes only')
  .option('--status', 'Show sync status')
  .option('--force', 'Force sync (overwrite conflicts)')
  .option('--fix', 'Attempt to repair unhealthy worktree before syncing')
  .option('--no-auto-save', 'Skip auto-save to outbox on permanent failure')
  .option('--no-outbox', 'Skip auto-import from outbox on success')
  .action(async (options, command) => {
    const handler = new SyncHandler(command);
    await handler.run(options);
  });
