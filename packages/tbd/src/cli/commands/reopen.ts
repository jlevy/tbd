/**
 * `tbd reopen` - Reopen one or more closed issues.
 *
 * A single ID preserves the legacy output exactly, including the hard error when
 * the issue is not closed. Two or more IDs are a bulk operation: processed under
 * one lock, with a one-line summary, a structured `--json` results array, and a
 * visible unsynced-changes hint. Already-open issues are a reported skip in the
 * bulk path only (single-ID keeps erroring for backward compatibility).
 *
 * Reopening closed work blocks its dependents again, so the command names any reachable
 * work that already moved on the closed outcome (`at_risk` in JSON, when present).
 *
 * See: tbd-design.md §4.4 Reopen and
 * docs/project/specs/active/plan-2026-06-13-agent-cli-ergonomics.md
 */

import { Command } from 'commander';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, NotFoundError, CLIError } from '../lib/errors.js';
import { writeIssue } from '../../file/storage.js';
import { formatDisplayId, formatDebugId } from '../../lib/ids.js';
import { now } from '../../utils/time-utils.js';
import { reblocksDependents, recordReviewTransition } from '../../lib/issue-review.js';
import { withDataSyncContext } from '../lib/data-context.js';
import {
  resolveAllIds,
  loadAllIssues,
  orderedResults,
  emitBulkSummary,
  throwOnWriteFailures,
  type BulkItemResult,
} from '../lib/bulk.js';
import { resolveBodyInput } from '../lib/body-input.js';
import { resolveIssueBodyLimits } from '../../lib/issue-body-limits.js';
import { emitIssueBodyWarnings, validateIssueBodyFields } from '../lib/issue-input-validation.js';
import { issueNotFoundHint } from '../lib/id-suggestions.js';
import {
  impactJson,
  impactReport,
  loadDuplicateChains,
  NO_IMPACT,
  readImpactClosure,
  renderImpact,
  scanDuplicates,
  type ImpactReport,
} from '../lib/review-impact.js';

interface ReopenOptions {
  reason?: string;
  reasonFile?: string;
  ignoreMissing?: boolean;
}

class ReopenHandler extends BaseCommand {
  async run(ids: string[], options: ReopenOptions): Promise<void> {
    const tbdRoot = await requireInit();
    const isBulk = ids.length > 1;
    const outcomes = new Map<string, BulkItemResult>();
    let results: BulkItemResult[] = [];
    let impact: ImpactReport = NO_IMPACT;
    let wasDryRun = false;

    await this.execute(async () => {
      const reason = await resolveBodyInput(
        {
          name: '--reason',
          value: options.reason,
          fileName: '--reason-file',
          file: options.reasonFile,
        },
        {},
      );
      await withDataSyncContext(
        tbdRoot,
        { lock: true },
        async ({ dataSyncDir, mapping, config }) => {
          const { resolved, missing, orderedInputs } = resolveAllIds(ids, mapping);

          // Fail closed: any unknown ID aborts before writing anything, unless
          // the caller opted into best-effort with --ignore-missing.
          if (missing.length > 0 && !options.ignoreMissing) {
            throw new NotFoundError(
              'Issue',
              missing.join(', '),
              issueNotFoundHint(missing, mapping, config.display.id_prefix),
            );
          }
          for (const m of missing) {
            outcomes.set(m, { id: m, action: 'missing', ok: false, skippedReason: 'not found' });
          }

          // Read every issue before writing anything, so stale mappings and
          // unreadable files abort (or become skips) before any mutation.
          const loaded = await loadAllIssues(
            dataSyncDir,
            resolved,
            options.ignoreMissing ?? false,
            outcomes,
          );

          // Classify state before dry-run so a preview reflects exactly what a
          // real run would mutate. Only closed issues can be reopened: single
          // ID keeps the legacy hard error; bulk reports a skip so a batch
          // reopen is idempotent.
          const toMutate: typeof loaded = [];
          for (const item of loaded) {
            const displayId = this.ctx.debug
              ? formatDebugId(item.issue.id, mapping, config.display.id_prefix)
              : formatDisplayId(item.issue.id, mapping, config.display.id_prefix);
            if (item.issue.status !== 'closed') {
              if (!isBulk) {
                throw new CLIError(
                  `Issue ${item.input} is not closed (status: ${item.issue.status})`,
                );
              }
              outcomes.set(item.input, {
                id: displayId,
                action: 'skipped',
                ok: true,
                skippedReason:
                  item.issue.status === 'open'
                    ? 'already open'
                    : `not closed (${item.issue.status})`,
              });
              continue;
            }
            toMutate.push(item);
          }

          // Closed work released its dependents (a duplicate only if its canonical bead
          // did), and reopening blocks them again. The impact report is advisory: an
          // unreadable dependent is named in it rather than stopping the reopen.
          const display = (id: string) =>
            this.ctx.debug
              ? formatDebugId(id, mapping, config.display.id_prefix)
              : formatDisplayId(id, mapping, config.display.id_prefix);
          const known = new Map(toMutate.map(({ issue }) => [issue.id, issue]));
          const chains = await loadDuplicateChains(
            dataSyncDir,
            toMutate.map(({ issue }) => issue),
            known,
          );
          const reblocking = toMutate
            .map(({ issue }) => issue)
            .filter(
              (issue) =>
                chains.unresolved.has(issue.id) ||
                reblocksDependents(
                  issue,
                  { ...issue, status: 'open', resolution: null, duplicate_of: null },
                  known,
                ),
            )
            .map((issue) => issue.id);
          const impactClosure = await readImpactClosure(
            dataSyncDir,
            reblocking,
            known,
            reblocking.length > 0 ? await scanDuplicates(dataSyncDir) : new Map(),
            display,
            'advisory',
          );
          impactClosure.unreadable.push(...chains.unreadable);
          const reblocked: string[] = [];

          // Dry-run stops here — after resolution, reads, and state checks —
          // so it previews exactly the writes a real run would perform. A lone
          // not-closed ID has already errored above, so every remaining shape
          // previews, including a lone --ignore-missing skip (which mutates
          // nothing but must not fall through to the real-run summary).
          const loneMutation = ids.length === 1 && toMutate.length === 1;
          const dryRunMessage = loneMutation
            ? 'Would reopen issue'
            : `Would reopen ${toMutate.length} issues`;
          const preview = impactJson(impactReport(impactClosure, reblocking));
          const dryRunDetail = loneMutation
            ? { id: toMutate[0]!.internalId, reason, ...preview }
            : { ids: toMutate.map((t) => t.internalId), ...preview };
          if (this.checkDryRun(dryRunMessage, dryRunDetail)) {
            wasDryRun = true;
            return;
          }

          // Apply. A write failure mid-batch is captured as a `failed` result
          // (bulk) so the caller still learns exactly what was written.
          const bodyLimits = resolveIssueBodyLimits(config);
          for (const { input, issue } of toMutate) {
            const displayId = this.ctx.debug
              ? formatDebugId(issue.id, mapping, config.display.id_prefix)
              : formatDisplayId(issue.id, mapping, config.display.id_prefix);
            const previous = { ...issue };
            issue.status = 'open';
            issue.closed_at = null;
            issue.close_reason = null;
            // The terminal axis only exists while the work is terminal. Leaving it
            // behind would claim a reason for ending on a bead that is open again,
            // which the write boundary rejects outright.
            issue.resolution = null;
            issue.duplicate_of = null;
            issue.version += 1;
            issue.updated_at = now();
            recordReviewTransition(previous, issue, issue.updated_at);

            // Optionally record the reopen reason in notes.
            if (reason) {
              const reopenNote = `Reopened: ${reason}`;
              issue.notes = issue.notes ? `${issue.notes}\n\n${reopenNote}` : reopenNote;
            }

            try {
              const bodyWarnings = reason
                ? validateIssueBodyFields({ notes: issue.notes }, bodyLimits, { label: displayId })
                : [];
              await writeIssue(dataSyncDir, issue);
              emitIssueBodyWarnings(bodyWarnings, this.output);
            } catch (error) {
              if (!isBulk) {
                throw error;
              } // legacy single-ID error path
              const message = error instanceof Error ? error.message : String(error);
              outcomes.set(input, {
                id: displayId,
                action: 'failed',
                ok: false,
                skippedReason: message,
              });
              continue;
            }
            outcomes.set(input, { id: displayId, action: 'reopened', ok: true });
            if (reblocking.includes(issue.id)) {
              reblocked.push(issue.id);
            }
          }

          impact = impactReport(impactClosure, reblocked);
          results = orderedResults(orderedInputs, outcomes);
        },
      );
    }, 'Failed to reopen issue');

    if (wasDryRun || results.length === 0) {
      return;
    }

    // Single ID: preserve the exact legacy output (text + JSON). A lone
    // missing ID (only reachable with --ignore-missing, a new flag with no
    // legacy contract) falls through to the bulk summary so the skip is
    // reported instead of exiting silently.
    // `at_risk` appears only when work moved on the closed outcome, so the legacy
    // contract is unchanged for every reopen that blocks nothing that started.
    const atRiskJson = impactJson(impact);
    if (ids.length === 1 && results[0]!.action !== 'missing') {
      const r = results[0]!;
      this.output.data({ id: r.id, reopened: true, ...atRiskJson }, () => {
        this.output.success(`Reopened ${r.id}`);
        renderImpact(this.output, impact, 'closed outcome');
      });
      return;
    }

    // Skips cover any non-closed status (open, in_progress, blocked, deferred);
    // per-item skippedReason carries the specific status.
    emitBulkSummary(this.output, results, {
      verb: 'Reopened',
      skippedNote: 'not closed',
      extra: {
        json: atRiskJson,
        render: () => {
          renderImpact(this.output, impact, 'closed outcome');
        },
      },
    });

    // Partial application is reported above; name every failed write on stderr
    // (visible under --quiet too) and exit non-zero.
    throwOnWriteFailures(results, 'reopen');
  }
}

export const reopenCommand = new Command('reopen')
  .description('Reopen one or more closed issues')
  .argument('<ids...>', 'Issue ID(s)')
  .option('--reason <text>', 'Reopen reason ("-" reads stdin)')
  .option('--reason-file <path>', 'Read reopen reason from a file ("-" reads stdin)')
  .option('--ignore-missing', 'Skip unknown IDs instead of failing')
  .action(async (ids, options, command) => {
    const handler = new ReopenHandler(command);
    await handler.run(ids, options);
  });
