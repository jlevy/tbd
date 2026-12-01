/**
 * `tbd review request|accept|reject`: an outcome that awaits sign-off.
 *
 * `review: pending` says the work has an outcome (a tentative decision, a change waiting
 * for review) that nobody with authority has accepted. It keeps the bead open, so
 * "closed" still means final, while releasing the work it blocks (`blockerReleases`).
 *
 * - `request` puts work in review: `review: pending`, `status: in_progress`.
 * - `accept` is the sign-off: clears review and closes the work as completed.
 * - `reject` reopens the work with the reason in its notes, which blocks its dependents
 *   again, and names the dependents that already moved on the rejected outcome.
 *
 * Bulk by default, like `tbd pause` / `tbd resume`. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 */

import { Command } from 'commander';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, NotFoundError, ValidationError } from '../lib/errors.js';
import {
  readIssueSnapshot,
  writeIssue,
  REVIEW_MAX_ISSUE_BYTES,
  type IssueFileSnapshot,
} from '../../file/storage.js';
import { formatDisplayId, formatDebugId } from '../../lib/ids.js';
import { now } from '../../utils/time-utils.js';
import { recordReviewTransition } from '../../lib/issue-review.js';
import { stripControlCharacters } from '../../lib/format-utils.js';
import { IssueSchema } from '../../lib/schemas.js';
import { serializeIssue } from '../../file/parser.js';
import { formatZodError } from '../../utils/zod-error-utils.js';
import { withDataSyncContext } from '../lib/data-context.js';
import {
  resolveAllIds,
  loadAllIssues,
  orderedResults,
  emitBulkSummary,
  throwOnWriteFailures,
  type BulkAction,
  type BulkItemResult,
} from '../lib/bulk.js';
import { issueNotFoundHint } from '../lib/id-suggestions.js';
import { dependentsAtRisk } from '../../lib/issue-dependency-graph.js';
import type { Issue } from '../../lib/types.js';

type ReviewVerb = 'request' | 'accept' | 'reject';

const REVIEW_READ_BATCH_SIZE = 8;

interface ReviewOptions {
  reason?: string;
  ignoreMissing?: boolean;
}

/** What each verb writes, and when it has nothing to do. */
const VERBS: Record<
  ReviewVerb,
  {
    past: string;
    action: BulkAction;
    /** Why this bead is skipped, or null when the verb applies. */
    skip: (issue: Issue) => string | null;
    apply: (issue: Issue, reason: string | undefined) => void;
  }
> = {
  request: {
    past: 'Requested review for',
    action: 'updated',
    skip: (issue) =>
      issue.status === 'closed'
        ? 'closed — reopen it first'
        : issue.review === 'pending'
          ? 'already pending review'
          : null,
    apply: (issue) => {
      issue.review = 'pending';
      issue.status = 'in_progress';
      issue.started_at ??= now();
    },
  },
  accept: {
    past: 'Accepted',
    action: 'closed',
    skip: (issue) => (issue.review === 'pending' ? null : 'not pending review'),
    apply: (issue, reason) => {
      issue.review = null;
      issue.status = 'closed';
      issue.closed_at = now();
      issue.close_reason = reason ?? null;
      issue.resolution = null;
      issue.duplicate_of = null;
      // Signing off ends the work, and the write boundary rejects a hold on closed
      // work; a hold set while the outcome waited goes with the acceptance.
      issue.hold = null;
      issue.hold_until = null;
    },
  },
  reject: {
    past: 'Rejected',
    action: 'reopened',
    skip: (issue) => (issue.review === 'pending' ? null : 'not pending review'),
    apply: (issue, reason) => {
      issue.review = null;
      issue.status = 'open';
      if (issue.closed_at !== undefined) {
        issue.closed_at = null;
      }
      if (issue.close_reason !== undefined) {
        issue.close_reason = null;
      }
      if (issue.resolution !== undefined) {
        issue.resolution = null;
      }
      if (issue.duplicate_of !== undefined) {
        issue.duplicate_of = null;
      }
      issue.notes = `${issue.notes ? `${issue.notes}\n\n` : ''}Review rejected: ${reason ?? ''}`;
    },
  },
};

interface AtRiskEntry {
  id: string;
  title: string;
  status: string;
}

class ReviewHandler extends BaseCommand {
  constructor(
    command: Command,
    private readonly verb: ReviewVerb,
  ) {
    super(command);
  }

  async run(ids: string[], options: ReviewOptions): Promise<void> {
    const tbdRoot = await requireInit();
    const spec = VERBS[this.verb];
    const outcomes = new Map<string, BulkItemResult>();
    let results: BulkItemResult[] = [];
    let atRisk: AtRiskEntry[] = [];
    let wasDryRun = false;

    await this.execute(async () => {
      if (this.verb === 'reject' && !options.reason?.trim()) {
        throw new ValidationError(
          '--reason is required: a rejection without one leaves nothing to act on',
        );
      }

      await withDataSyncContext(
        tbdRoot,
        { lock: true },
        async ({ dataSyncDir, mapping, config }) => {
          const display = (id: string) =>
            this.ctx.debug
              ? formatDebugId(id, mapping, config.display.id_prefix)
              : formatDisplayId(id, mapping, config.display.id_prefix);

          const { resolved, missing, orderedInputs } = resolveAllIds(ids, mapping);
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

          const snapshots = new Map<string, IssueFileSnapshot>();
          const loaded = await loadAllIssues(
            dataSyncDir,
            resolved,
            options.ignoreMissing ?? false,
            outcomes,
            async (baseDir, internalId) => {
              const snapshot = await readIssueSnapshot(baseDir, internalId, REVIEW_MAX_ISSUE_BYTES);
              snapshots.set(internalId, snapshot);
              return snapshot.issue;
            },
          );
          // Formatting can fail when local mappings are damaged. Discover that before
          // publishing, so repair and retry still performs the original transition.
          const displayIds = new Map(
            loaded.map(({ internalId }) => [internalId, display(internalId)]),
          );

          const toMutate: typeof loaded = [];
          for (const item of loaded) {
            const skippedReason = spec.skip(item.issue);
            if (skippedReason !== null) {
              outcomes.set(item.input, {
                id: displayIds.get(item.internalId)!,
                action: 'skipped',
                ok: true,
                skippedReason,
              });
              continue;
            }
            toMutate.push(item);
          }

          const prepared = toMutate.map((item) => {
            const issue = { ...item.issue };
            spec.apply(issue, options.reason);
            issue.version += 1;
            issue.updated_at = now();
            recordReviewTransition(item.issue, issue, issue.updated_at);
            const result = IssueSchema.safeParse(issue);
            if (!result.success) {
              throw new ValidationError(formatZodError(result.error));
            }
            if (Buffer.byteLength(serializeIssue(result.data), 'utf-8') > REVIEW_MAX_ISSUE_BYTES) {
              throw new ValidationError(`Serialized issue exceeds ${REVIEW_MAX_ISSUE_BYTES} bytes`);
            }
            return { ...item, issue: result.data, snapshot: snapshots.get(item.internalId)! };
          });

          const impactSnapshot: Issue[] = [];
          const impactEntries = new Map<string, AtRiskEntry>();
          if (this.verb === 'reject') {
            // A blocks edge lives on its blocker. Read only the reachable closure,
            // requiring every referenced record before changing any selected bead.
            const queue = toMutate.map(({ internalId }) => internalId);
            const visited = new Set(queue);
            for (let cursor = 0; cursor < queue.length; ) {
              const batch = queue.slice(cursor, cursor + REVIEW_READ_BATCH_SIZE);
              cursor += batch.length;
              const read = await Promise.allSettled(
                batch.map(
                  async (id) =>
                    snapshots.get(id) ??
                    (await readIssueSnapshot(dataSyncDir, id, REVIEW_MAX_ISSUE_BYTES)),
                ),
              );
              for (let index = 0; index < read.length; index += 1) {
                const result = read[index]!;
                if (result.status === 'rejected') {
                  const reason =
                    result.reason instanceof Error ? result.reason.message : String(result.reason);
                  throw new ValidationError(
                    `Cannot compute review impact from an incomplete issue snapshot: ${batch[index]}: ${stripControlCharacters(reason.replace(/\s+/gu, ' '))}`,
                  );
                }
                const { issue } = result.value;
                impactSnapshot.push({ ...issue });
                // A selected dependent whose rejection fails can still be at risk
                // from an upstream success. Prepare its row along with all others.
                if (issue.status === 'in_progress' || issue.status === 'closed') {
                  impactEntries.set(issue.id, {
                    id: display(issue.id),
                    title: issue.title,
                    status: issue.status,
                  });
                }
                for (const dependency of issue.dependencies) {
                  if (dependency.type === 'blocks' && !visited.has(dependency.target)) {
                    visited.add(dependency.target);
                    queue.push(dependency.target);
                  }
                }
              }
            }
          }

          if (
            this.checkDryRun(`Would ${this.verb} review for ${toMutate.length} issue(s)`, {
              ids: toMutate.map((t) => t.internalId),
            })
          ) {
            wasDryRun = true;
            return;
          }

          const rejected: string[] = [];
          for (const { input, internalId, issue, snapshot } of prepared) {
            try {
              await writeIssue(dataSyncDir, issue, snapshot);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              outcomes.set(input, {
                id: displayIds.get(internalId)!,
                action: 'failed',
                ok: false,
                skippedReason: message,
              });
              continue;
            }
            outcomes.set(input, { id: displayIds.get(internalId)!, action: spec.action, ok: true });
            rejected.push(issue.id);
          }

          if (this.verb === 'reject' && rejected.length > 0) {
            atRisk = dependentsAtRisk(impactSnapshot, rejected).map(
              (issue) => impactEntries.get(issue.id)!,
            );
          }

          results = orderedResults(orderedInputs, outcomes);
        },
      );
    }, `Failed to ${this.verb} review`);

    if (wasDryRun || results.length === 0) {
      return;
    }
    const skippedReasons = [
      ...new Set(
        results
          .filter((result) => result.action === 'skipped')
          .map((result) => result.skippedReason)
          .filter((reason): reason is string => Boolean(reason)),
      ),
    ];
    emitBulkSummary(this.output, results, {
      verb: spec.past,
      skippedNote: skippedReasons.join('; ') || 'unchanged',
      extra:
        this.verb === 'reject'
          ? {
              json: { at_risk: atRisk },
              render: () => {
                if (atRisk.length === 0 || this.output.isQuiet()) {
                  return;
                }
                this.output.warn(
                  `${atRisk.length} dependent(s) already moved on the rejected outcome; check them:`,
                );
                for (const entry of atRisk) {
                  console.log(
                    `  ${entry.id}  ${entry.status}  ${stripControlCharacters(entry.title.replace(/\s+/gu, ' '))}`,
                  );
                }
              },
            }
          : undefined,
    });
    throwOnWriteFailures(results, `${this.verb} review`);
  }
}

const requestCommand = new Command('request')
  .description('Put work in review: its outcome awaits sign-off, and its dependents may proceed')
  .argument('<ids...>', 'Issue ID(s)')
  .option('--ignore-missing', 'Skip unknown IDs instead of failing')
  .action(async (ids, options, command) => {
    await new ReviewHandler(command, 'request').run(ids, options);
  });

const acceptCommand = new Command('accept')
  .description('Sign off: close the work as completed')
  .argument('<ids...>', 'Issue ID(s)')
  .option('--reason <text>', 'Close reason')
  .option('--ignore-missing', 'Skip unknown IDs instead of failing')
  .action(async (ids, options, command) => {
    await new ReviewHandler(command, 'accept').run(ids, options);
  });

const rejectCommand = new Command('reject')
  .description('Reopen the work, blocking its dependents again, and name work at risk')
  .argument('<ids...>', 'Issue ID(s)')
  .option('--reason <text>', 'Why, appended to notes (required)')
  .option('--ignore-missing', 'Skip unknown IDs instead of failing')
  .action(async (ids, options, command) => {
    await new ReviewHandler(command, 'reject').run(ids, options);
  });

export const reviewCommand = new Command('review')
  .description('Request, accept, or reject review of an outcome')
  .addCommand(requestCommand)
  .addCommand(acceptCommand)
  .addCommand(rejectCommand);
