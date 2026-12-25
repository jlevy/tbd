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
import {
  approveDecisionRelease,
  decisionUsesApproval,
  recordReviewTransition,
} from '../../lib/issue-review.js';
import { identityFor } from '../lib/acting-identity.js';
import { traitsFor } from '../../lib/kinds.js';
import {
  parseAnswerOption,
  refusalFor,
  requireOneIdForAnswer,
  validateDecideTransition,
} from '../lib/decision-answer.js';
import { answerApproved } from '../../lib/issue-selection.js';
import { IssueSchema } from '../../lib/schemas.js';
import { resolveIssueBodyLimits } from '../../lib/issue-body-limits.js';
import { serializeIssue } from '../../file/parser.js';
import { formatZodError } from '../../utils/zod-error-utils.js';
import { emitIssueBodyWarnings, validateIssueBodyFields } from '../lib/issue-input-validation.js';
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
import type { Issue } from '../../lib/types.js';
import {
  impactReport,
  NO_IMPACT,
  readImpactClosure,
  renderImpact,
  scanDuplicates,
  type ImpactReport,
} from '../lib/review-impact.js';

type ReviewVerb = 'request' | 'accept' | 'reject';

interface ReviewOptions {
  reason?: string;
  answer?: string;
  decisionMode?: 'tentative';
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

export class ReviewHandler extends BaseCommand {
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
    let impact: ImpactReport = NO_IMPACT;
    let wasDryRun = false;

    await this.execute(async () => {
      if (this.verb === 'reject' && !options.reason?.trim()) {
        throw new ValidationError(
          '--reason is required: a rejection without one leaves nothing to act on',
        );
      }
      // Only `request` takes an answer: it is the transition that puts one up for review.
      let answer: string | undefined;
      if (options.answer !== undefined) {
        requireOneIdForAnswer(ids);
        answer = parseAnswerOption(options.answer);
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
            if (options.decisionMode !== undefined) {
              validateDecideTransition(
                item.issue,
                options.decisionMode,
                answer,
                displayIds.get(item.internalId)!,
              );
            } else if (answer !== undefined && !traitsFor(item.issue.kind).answerable) {
              throw refusalFor(displayIds.get(item.internalId)!, 'only a decision takes an answer');
            }
            if (
              this.verb === 'request' &&
              item.issue.review === 'pending' &&
              decisionUsesApproval(item.issue) &&
              !answerApproved(item.issue)
            ) {
              const id = displayIds.get(item.internalId)!;
              throw new ValidationError(
                `${id}: confirm the current answer with tbd update ${id} --review pending --answer "…"`,
              );
            }
            const skippedReason = spec.skip(item.issue);
            // A skip would drop a new answer without a word: refuse instead.
            if (
              skippedReason !== null &&
              answer !== undefined &&
              (item.issue.answer ?? '').trim() !== answer
            ) {
              throw refusalFor(
                displayIds.get(item.internalId)!,
                `${skippedReason}; the answer was not recorded`,
              );
            }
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

          const actor = (await identityFor(tbdRoot)).name;
          const bodyLimits = resolveIssueBodyLimits(config);
          const prepared = toMutate.map((item) => {
            const issue = { ...item.issue };
            spec.apply(issue, options.reason);
            if (answer !== undefined) {
              issue.answer = answer;
            }
            issue.version += 1;
            issue.updated_at = now();
            recordReviewTransition(item.issue, issue, issue.updated_at);
            // Request and accept release a decision's dependents: they need its answer,
            // and they record who approved which answer. Refused before any write.
            const refusal = approveDecisionRelease(
              item.issue,
              issue,
              actor,
              issue.updated_at,
              answer,
              displayIds.get(item.internalId),
            );
            if (refusal !== null) {
              throw new ValidationError(`${displayIds.get(item.internalId)!}: ${refusal}`);
            }
            const bodyWarnings =
              this.verb === 'reject'
                ? validateIssueBodyFields({ notes: issue.notes }, bodyLimits, {
                    label: displayIds.get(item.internalId),
                  })
                : [];
            const result = IssueSchema.safeParse(issue);
            if (!result.success) {
              throw new ValidationError(formatZodError(result.error));
            }
            if (Buffer.byteLength(serializeIssue(result.data), 'utf-8') > REVIEW_MAX_ISSUE_BYTES) {
              throw new ValidationError(`Serialized issue exceeds ${REVIEW_MAX_ISSUE_BYTES} bytes`);
            }
            return {
              ...item,
              issue: result.data,
              snapshot: snapshots.get(item.internalId)!,
              bodyWarnings,
            };
          });

          // Read the reachable closure before changing any selected bead.
          const impactClosure =
            this.verb === 'reject'
              ? await readImpactClosure(
                  dataSyncDir,
                  toMutate.map(({ internalId }) => internalId),
                  new Map([...snapshots].map(([id, snapshot]) => [id, snapshot.issue])),
                  toMutate.length > 0 ? await scanDuplicates(dataSyncDir) : new Map(),
                  display,
                  'required',
                )
              : null;

          if (
            this.checkDryRun(`Would ${this.verb} review for ${toMutate.length} issue(s)`, {
              ids: toMutate.map((t) => t.internalId),
            })
          ) {
            for (const item of prepared) {
              emitIssueBodyWarnings(item.bodyWarnings, this.output);
            }
            wasDryRun = true;
            return;
          }

          const rejected: string[] = [];
          for (const { input, internalId, issue, snapshot, bodyWarnings } of prepared) {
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
            emitIssueBodyWarnings(bodyWarnings, this.output);
            outcomes.set(input, { id: displayIds.get(internalId)!, action: spec.action, ok: true });
            rejected.push(issue.id);
          }

          if (impactClosure !== null && rejected.length > 0) {
            impact = impactReport(impactClosure, rejected);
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
              json: { at_risk: impact.atRisk },
              render: () => {
                renderImpact(this.output, impact, 'rejected outcome');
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
  .option('--answer <text>', "Record a decision's answer and put it up for review (one ID)")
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
