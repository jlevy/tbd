/**
 * `tbd update` - Update an issue.
 *
 * See: tbd-design.md §4.4 Update
 */

import { Command } from 'commander';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, NotFoundError, ValidationError, CLIError } from '../lib/errors.js';
import {
  readIssue,
  readIssueSnapshot,
  writeIssue,
  listIssues,
  REVIEW_MAX_ISSUE_BYTES,
  type IssueFileSnapshot,
} from '../../file/storage.js';
import { parseMarkdownWithFrontmatter, serializeIssue } from '../../file/parser.js';
import { formatDisplayId, formatDebugId } from '../../lib/ids.js';
import {
  IssueStatus,
  KnownIssueKind,
  IssueHold,
  IssueReview,
  IssueSchema,
} from '../../lib/schemas.js';
import { parsePriority } from '../../lib/priority.js';
import type {
  Issue,
  IssueStatusType,
  IssueKindType,
  PriorityType,
  IssueHoldType,
  IssueReviewType,
} from '../../lib/types.js';
import { now } from '../../utils/time-utils.js';
import {
  answerChangeRefusal,
  approveDecisionRelease,
  decisionUsesApproval,
  reblocksDependents,
  recordReviewTransition,
  reviewOutcome,
} from '../../lib/issue-review.js';
import { parseAnswerOption, refusalFor, validateDecideTransition } from '../lib/decision-answer.js';
import { answerApproved } from '../../lib/issue-selection.js';
import { traitsFor } from '../../lib/kinds.js';
import { kindAllowedOnFormat, kindFormatMessage } from '../../lib/tbd-format.js';
import { identityFor } from '../lib/acting-identity.js';
import {
  impactJson,
  impactReport,
  loadDuplicateChains,
  NO_IMPACT,
  readImpactClosure,
  renderImpact,
  scanDuplicates,
  type ImpactClosure,
  type ImpactReport,
} from '../lib/review-impact.js';
import { formatZodError } from '../../utils/zod-error-utils.js';
import { decodeUtf8Fatal } from '../../file/bounded-file.js';
import { resolveToInternalId, type IdMapping } from '../../file/id-mapping.js';
import { resolveSpecArg, getPathErrorMessage } from '../../lib/project-paths.js';
import { MAX_ISSUE_FILE_BYTES } from '../../lib/settings.js';
import { resolveIssueBodyLimits } from '../../lib/issue-body-limits.js';
import {
  emitIssueBodyWarnings,
  parseDateOption,
  validateIssueBodyFields,
  validateIssueTitle,
  validateSerializedIssueSize,
} from '../lib/issue-input-validation.js';
import { checkParentAssignment, describeHierarchyProblem } from '../../lib/issue-hierarchy.js';
import { withDataSyncContext } from '../lib/data-context.js';
import {
  resolveAllIds,
  loadAllIssues,
  orderedResults,
  emitBulkSummary,
  throwOnWriteFailures,
  type BulkItemResult,
} from '../lib/bulk.js';
import {
  resolveBodyInput,
  validateBodyInput,
  validateBodyStdin,
  type BodyInputState,
} from '../lib/body-input.js';
import {
  authorDefinition,
  authorDefinitionFromFile,
  hasDefinitionOptions,
  type DefinitionOptions,
} from '../lib/issue-definition.js';
import { issueNotFoundHint } from '../lib/id-suggestions.js';

interface UpdateOptions extends DefinitionOptions {
  fromFile?: string;
  title?: string;
  status?: string;
  type?: string;
  priority?: string;
  assignee?: string;
  delegate?: string;
  hold?: string;
  review?: string;
  description?: string;
  descriptionFile?: string;
  notes?: string;
  notesFile?: string;
  due?: string;
  defer?: string;
  addLabel?: string[];
  removeLabel?: string[];
  parent?: string;
  spec?: string;
  childOrder?: string;
  answer?: string;
  decisionMode?: 'propose';
  ignoreMissing?: boolean;
}

/** Reject deterministic review contradictions before a preview or any batch write. */
function validateReviewUpdate(
  issue: Issue,
  updates: {
    status?: IssueStatusType;
    review?: IssueReviewType | null;
    kind?: string;
    answer?: string | null;
  },
  displayId: string,
  explicitAnswer?: string,
): void {
  if ((updates.status ?? issue.status) === 'closed' && updates.review === 'pending') {
    throw new ValidationError('review is only valid on work that is not closed');
  }
  if (updates.answer != null && !traitsFor(updates.kind ?? issue.kind).answerable) {
    throw new ValidationError(`${displayId}: only a decision takes an answer`);
  }
  if (decisionUsesApproval(issue) && !answerApproved(issue)) {
    const nextStatus = updates.status ?? issue.status;
    const nextReview = updates.review === undefined ? issue.review : updates.review;
    if (
      updates.kind !== undefined &&
      !traitsFor(updates.kind).answerable &&
      (nextStatus === 'closed' || nextReview === 'pending')
    ) {
      throw new ValidationError(
        `${displayId}: reject or reopen the unapproved decision before retyping it`,
      );
    }
    if (
      (updates.review === 'pending' || updates.status === 'closed') &&
      explicitAnswer === undefined
    ) {
      const transition = nextStatus === 'closed' ? '--status closed' : '--review pending';
      throw new ValidationError(
        `${displayId}: confirm the current answer with tbd update ${displayId} ${transition} --answer "…"`,
      );
    }
  }
}

export class UpdateHandler extends BaseCommand {
  async run(ids: string[], options: UpdateOptions): Promise<void> {
    if (ids.length === 1) {
      await this.runSingle(ids[0]!, options);
      return;
    }
    await this.runBulk(ids, options);
  }

  /**
   * Single-ID update preserves the full legacy behavior, including structural
   * side effects (re-parenting, spec propagation, child ordering hints).
   */
  async runSingle(id: string, options: UpdateOptions): Promise<void> {
    const tbdRoot = await requireInit();

    let displayId = id;
    let didUpdate = false;
    let loneMissing = false;
    let impact: ImpactReport = NO_IMPACT;

    await this.execute(async () => {
      // Resolve free-text bodies (description/notes) before the data context:
      // the context changes cwd, so relative file paths and stdin must be read
      // up front from the caller's working directory.
      if (options.fromFile && options.descriptionFile !== undefined) {
        throw new ValidationError('Use either --description-file or --from-file');
      }
      const descriptionInput = {
        name: '--description',
        value: options.description,
        fileName: '--description-file',
        file: options.descriptionFile,
        maxBytes: MAX_ISSUE_FILE_BYTES,
      };
      const notesInput = {
        name: '--notes',
        value: options.notes,
        fileName: '--notes-file',
        file: options.notesFile,
        maxBytes: MAX_ISSUE_FILE_BYTES,
      };
      const bodyInputs = options.fromFile ? [] : [descriptionInput, notesInput];
      for (const input of bodyInputs) {
        validateBodyInput(input);
      }
      validateBodyStdin(
        ...bodyInputs.map((input) =>
          input.value === '-' || input.file === '-' ? input.name : undefined,
        ),
        options.definition === '-' || options.definitionFile === '-' ? '--definition' : undefined,
      );
      const bodyInput: BodyInputState = {};
      const authoredDefinition = await authorDefinition(tbdRoot, options, bodyInput);
      const resolvedOptions = options.fromFile
        ? options
        : {
            ...options,
            description: await resolveBodyInput(descriptionInput, bodyInput),
            notes: await resolveBodyInput(notesInput, bodyInput),
          };
      await withDataSyncContext(
        tbdRoot,
        { lock: true },
        async ({ dataSyncDir, mapping, config }) => {
          // Resolve input ID to internal ID. A lone unknown ID under
          // --ignore-missing becomes an explicit missing result (same contract
          // as close/reopen) instead of a hard error.
          let internalId: string;
          try {
            internalId = resolveToInternalId(id, mapping);
          } catch {
            if (options.ignoreMissing) {
              loneMissing = true;
              return;
            }
            throw new NotFoundError(
              'Issue',
              id,
              issueNotFoundHint([id], mapping, config.display.id_prefix),
            );
          }

          // File input determines whether this update explicitly changes review.
          // Choose the bounded, ID-bound reader before opening the selected record.
          const parsedUpdates =
            options.review !== undefined || options.fromFile
              ? await this.parseUpdates(resolvedOptions, mapping, tbdRoot)
              : undefined;
          if (parsedUpdates === null) {
            return;
          }
          let snapshot: IssueFileSnapshot | undefined;

          // Load existing issue. Only a genuinely absent file counts as
          // missing/not-found; a corrupt or unreadable file surfaces its real
          // error (same contract as loadAllIssues in the bulk paths).
          let issue;
          try {
            if (
              parsedUpdates?.review !== undefined ||
              parsedUpdates?.definition !== undefined ||
              options.decisionMode !== undefined ||
              authoredDefinition !== undefined
            ) {
              snapshot = await readIssueSnapshot(dataSyncDir, internalId, REVIEW_MAX_ISSUE_BYTES);
            }
            issue = snapshot?.issue ?? (await readIssue(dataSyncDir, internalId));
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
              throw error;
            }
            if (options.ignoreMissing) {
              loneMissing = true;
              return;
            }
            throw new NotFoundError('Issue', id);
          }

          // Parse and validate options
          const parsed =
            parsedUpdates ?? (await this.parseUpdates(resolvedOptions, mapping, tbdRoot));
          if (parsed === null) {
            return;
          }
          const { definition: fileDefinition, ...updates } = parsed;
          let definition = authoredDefinition;
          if (
            definition === undefined &&
            fileDefinition !== undefined &&
            !isDeepStrictEqual(fileDefinition, issue.definition)
          ) {
            definition = await authorDefinitionFromFile(tbdRoot, fileDefinition);
          }

          const changesReviewedOutcome =
            updates.status !== undefined &&
            (issue.review === 'pending' || issue.review_changed_at != null) &&
            reviewOutcome(issue) !==
              reviewOutcome({
                status: updates.status,
                review: updates.status === 'closed' ? null : issue.review,
              });
          if (snapshot === undefined && changesReviewedOutcome) {
            snapshot = await readIssueSnapshot(dataSyncDir, internalId, REVIEW_MAX_ISSUE_BYTES);
            issue = snapshot.issue;
          }
          const previous = { ...issue };
          validateReviewUpdate(issue, updates, displayId, options.answer);
          if (snapshot !== undefined) {
            displayId = this.ctx.debug
              ? formatDebugId(internalId, mapping, config.display.id_prefix)
              : formatDisplayId(internalId, mapping, config.display.id_prefix);
          }

          if (options.decisionMode !== undefined) {
            validateDecideTransition(
              issue,
              options.decisionMode,
              updates.answer ?? undefined,
              displayId,
            );
          }

          // Predict the written state once, before the dry run, so the preview, the
          // refusals, and the impact report all describe the same transition.
          const nextStatus = updates.status ?? issue.status;
          const leavesClosed = issue.status === 'closed' && nextStatus !== 'closed';
          if (updates.kind !== undefined && !kindAllowedOnFormat(updates.kind, config.tbd_format)) {
            throw new ValidationError(kindFormatMessage(updates.kind, config.tbd_format));
          }
          const predicted: Issue = {
            ...issue,
            status: nextStatus,
            review:
              nextStatus === 'closed'
                ? null
                : updates.review !== undefined
                  ? updates.review
                  : issue.review,
            kind: updates.kind ?? issue.kind,
            answer: updates.answer === undefined ? issue.answer : updates.answer,
            ...(leavesClosed ? { resolution: null, duplicate_of: null } : {}),
          };
          const answerRefusal = answerChangeRefusal(issue, predicted);
          if (answerRefusal !== null) {
            throw refusalFor(displayId, answerRefusal);
          }
          const actor = (await identityFor(tbdRoot)).name;
          recordReviewTransition(issue, predicted, now());
          const explicitAnswer =
            updates.review === 'pending' || updates.status === 'closed'
              ? options.answer
              : undefined;
          const refusal = approveDecisionRelease(
            issue,
            predicted,
            actor,
            now(),
            explicitAnswer,
            displayId,
          );
          if (refusal !== null) {
            throw new ValidationError(`${displayId}: ${refusal}`);
          }

          // A write that returns released work to blocking owes an impact report. It is
          // advisory: an unreadable dependent is named in it rather than stopping the write.
          const known = new Map([[internalId, issue]]);
          const chains = await loadDuplicateChains(dataSyncDir, [issue], known);
          const willReblock =
            chains.unresolved.has(internalId) || reblocksDependents(issue, predicted, known);
          const impactClosure = willReblock
            ? await readImpactClosure(
                dataSyncDir,
                [internalId],
                known,
                await scanDuplicates(dataSyncDir),
                (target) =>
                  this.ctx.debug
                    ? formatDebugId(target, mapping, config.display.id_prefix)
                    : formatDisplayId(target, mapping, config.display.id_prefix),
                'advisory',
              )
            : null;
          impactClosure?.unreadable.push(...chains.unreadable);

          const bodyFieldsToCheck: { description?: string | null; notes?: string | null } = {};
          if (
            updates.description !== undefined &&
            (!options.fromFile || (updates.description ?? null) !== (issue.description ?? null))
          ) {
            bodyFieldsToCheck.description = updates.description;
          }
          if (
            updates.notes !== undefined &&
            (!options.fromFile || (updates.notes ?? null) !== (issue.notes ?? null))
          ) {
            bodyFieldsToCheck.notes = updates.notes;
          }
          const bodyWarnings = validateIssueBodyFields(
            bodyFieldsToCheck,
            resolveIssueBodyLimits(config),
            { label: displayId },
          );

          const maxIssueBytes = snapshot?.maxBytes ?? MAX_ISSUE_FILE_BYTES;
          const previewUpdatedAt = now();
          const candidate: Issue = {
            ...issue,
            ...(definition === undefined ? {} : { definition }),
            ...(updates.title === undefined ? {} : { title: updates.title }),
            ...(updates.status === undefined ? {} : { status: updates.status }),
            ...(leavesClosed
              ? { closed_at: null, close_reason: null, resolution: null, duplicate_of: null }
              : {}),
            ...(updates.status === 'closed'
              ? {
                  closed_at: previous.status !== 'closed' ? previewUpdatedAt : issue.closed_at,
                  review: null,
                  ...(issue.hold !== undefined ? { hold: null } : {}),
                  ...(issue.hold_until !== undefined ? { hold_until: null } : {}),
                }
              : {}),
            ...(updates.kind === undefined ? {} : { kind: updates.kind }),
            ...(updates.priority === undefined ? {} : { priority: updates.priority }),
            ...(updates.assignee === undefined ? {} : { assignee: updates.assignee }),
            ...(updates.delegate === undefined ? {} : { delegate: updates.delegate }),
            ...(updates.hold === undefined
              ? {}
              : {
                  hold: updates.hold,
                  ...(updates.hold === 'paused' ? {} : { hold_until: null }),
                }),
            ...(updates.review === undefined ? {} : { review: updates.review }),
            ...(updates.answer === undefined ? {} : { answer: updates.answer }),
            ...(updates.description === undefined ? {} : { description: updates.description }),
            ...(updates.notes === undefined ? {} : { notes: updates.notes }),
            ...(updates.due_date === undefined ? {} : { due_date: updates.due_date }),
            ...(updates.deferred_until === undefined
              ? {}
              : { deferred_until: updates.deferred_until }),
            ...(updates.parent_id === undefined ? {} : { parent_id: updates.parent_id }),
            ...(updates.spec_path === undefined ? {} : { spec_path: updates.spec_path }),
            ...(updates.child_order_hints === undefined
              ? {}
              : { child_order_hints: updates.child_order_hints }),
            ...(updates.labels === undefined ? {} : { labels: updates.labels }),
            version: issue.version + 1,
            updated_at: previewUpdatedAt,
          };
          if (updates.addLabels && updates.addLabels.length > 0) {
            const labelsSet = new Set(candidate.labels);
            for (const label of updates.addLabels) {
              labelsSet.add(label);
            }
            candidate.labels = [...labelsSet];
          }
          if (updates.removeLabels && updates.removeLabels.length > 0) {
            const removeSet = new Set(updates.removeLabels);
            candidate.labels = candidate.labels.filter((l) => !removeSet.has(l));
          }
          recordReviewTransition(previous, candidate, previewUpdatedAt);
          approveDecisionRelease(previous, candidate, actor, previewUpdatedAt, explicitAnswer);
          validateSerializedIssueSize(candidate, { maxBytes: maxIssueBytes, label: displayId });

          if (
            this.checkDryRun('Would update issue', {
              id: internalId,
              ...updates,
              ...(definition === undefined ? {} : { definition: definition?.source ?? null }),
              ...(impactClosure ? impactJson(impactReport(impactClosure, [internalId])) : {}),
            })
          ) {
            emitIssueBodyWarnings(bodyWarnings, this.output);
            return;
          }

          // Capture old spec_path before applying updates (for propagation)
          const oldSpecPath = issue.spec_path;

          // Apply updates
          if (definition !== undefined) {
            issue.definition = definition;
          }
          if (updates.title !== undefined) {
            issue.title = updates.title;
          }
          if (updates.status !== undefined) {
            issue.status = updates.status;
            if (leavesClosed) {
              // As in `tbd reopen`: the terminal fields exist only while the work is
              // terminal, and the write boundary rejects a resolution on open work.
              issue.closed_at = null;
              issue.close_reason = null;
              issue.resolution = null;
              issue.duplicate_of = null;
            }
            if (updates.status === 'closed') {
              // As `tbd close` does: closed work records when it closed.
              if (previous.status !== 'closed') {
                issue.closed_at = now();
              }
              issue.review = null;
              if (issue.hold !== undefined) {
                issue.hold = null;
              }
              if (issue.hold_until !== undefined) {
                issue.hold_until = null;
              }
            }
          }
          if (updates.kind !== undefined) {
            issue.kind = updates.kind;
          }
          if (updates.priority !== undefined) {
            issue.priority = updates.priority;
          }
          if (updates.assignee !== undefined) {
            issue.assignee = updates.assignee;
          }
          if (updates.delegate !== undefined) {
            issue.delegate = updates.delegate;
          }
          if (updates.hold !== undefined) {
            issue.hold = updates.hold;
            if (updates.hold !== 'paused') {
              issue.hold_until = null;
            }
          }
          if (updates.review !== undefined) {
            issue.review = updates.review;
          }
          if (updates.answer !== undefined) {
            issue.answer = updates.answer;
          }
          if (updates.description !== undefined) {
            issue.description = updates.description;
          }
          if (updates.notes !== undefined) {
            issue.notes = updates.notes;
          }
          if (updates.due_date !== undefined) {
            issue.due_date = updates.due_date;
          }
          if (updates.deferred_until !== undefined) {
            issue.deferred_until = updates.deferred_until;
          }
          if (updates.parent_id !== undefined) {
            if (updates.parent_id) {
              // Reject a parent edge that would create a cycle or an
              // unreasonably deep chain. A cycle makes every ancestor walk
              // non-terminating, so it must never reach storage.
              const all = await listIssues(dataSyncDir);
              const parents = new Map(all.map((i) => [i.id, i.parent_id]));
              // The issue's own pending change is not yet written; the walk
              // starts from the proposed parent, so the stored map is correct.
              const problem = checkParentAssignment(internalId, updates.parent_id, (id) =>
                parents.get(id),
              );
              if (problem) {
                throw new ValidationError(
                  describeHierarchyProblem(problem, (id) => formatDisplayId(id, mapping)),
                );
              }
            }
            issue.parent_id = updates.parent_id;
          }
          if (updates.spec_path !== undefined) {
            issue.spec_path = updates.spec_path;
          }
          if (updates.child_order_hints !== undefined) {
            issue.child_order_hints = updates.child_order_hints;
          }

          // Inherit spec_path from new parent when re-parenting without explicit --spec
          if (updates.parent_id && options.spec === undefined && !issue.spec_path) {
            try {
              const parentIssue = await readIssue(dataSyncDir, updates.parent_id);
              if (parentIssue.spec_path) {
                issue.spec_path = parentIssue.spec_path;
              }
            } catch {
              // Parent not found; skip inheritance
            }
          }

          // Handle full labels replacement (from --from-file)
          if (updates.labels !== undefined) {
            issue.labels = updates.labels;
          }

          // Handle label updates
          if (updates.addLabels && updates.addLabels.length > 0) {
            const labelsSet = new Set(issue.labels);
            for (const label of updates.addLabels) {
              labelsSet.add(label);
            }
            issue.labels = [...labelsSet];
          }
          if (updates.removeLabels && updates.removeLabels.length > 0) {
            const removeSet = new Set(updates.removeLabels);
            issue.labels = issue.labels.filter((l) => !removeSet.has(l));
          }

          // Update metadata
          issue.version += 1;
          issue.updated_at = now();
          recordReviewTransition(previous, issue, issue.updated_at);
          // Same inputs as the prediction above, so this cannot refuse now; it writes
          // the approval with the write's own timestamp.
          approveDecisionRelease(previous, issue, actor, issue.updated_at, explicitAnswer);

          validateSerializedIssueSize(issue, { maxBytes: maxIssueBytes, label: displayId });
          await writeIssue(dataSyncDir, issue, snapshot);
          emitIssueBodyWarnings(bodyWarnings, this.output);
          if (impactClosure !== null) {
            impact = impactReport(impactClosure, [issue.id]);
          }

          // When setting a new parent, append child to parent's child_order_hints
          if (updates.parent_id) {
            try {
              const parentIssue = await readIssue(dataSyncDir, updates.parent_id);
              const hints = parentIssue.child_order_hints ?? [];

              // Only append if not already in hints
              if (!hints.includes(internalId)) {
                parentIssue.child_order_hints = [...hints, internalId];
                parentIssue.version += 1;
                parentIssue.updated_at = now();
                await writeIssue(dataSyncDir, parentIssue);
              }
            } catch {
              // Parent not found or other error - skip order hint update
            }
          }

          // Propagate spec_path to children when parent's spec changes
          if (
            updates.spec_path !== undefined &&
            issue.spec_path &&
            issue.spec_path !== oldSpecPath
          ) {
            const allIssues = await listIssues(dataSyncDir);
            const children = allIssues.filter((i) => i.parent_id === issue.id);
            const timestamp = now();
            for (const child of children) {
              if (!child.spec_path || child.spec_path === oldSpecPath) {
                child.spec_path = issue.spec_path;
                child.version += 1;
                child.updated_at = timestamp;
                await writeIssue(dataSyncDir, child);
              }
            }
          }

          displayId = this.ctx.debug
            ? formatDebugId(issue.id, mapping, config.display.id_prefix)
            : formatDisplayId(issue.id, mapping, config.display.id_prefix);
          didUpdate = true;
        },
      );
    }, 'Failed to update issue');

    if (loneMissing) {
      // A dry run must preview (matching the bulk all-missing shape), never
      // fall through to the real-run summary.
      if (this.checkDryRun('Would update 0 issues', { ids: [] })) {
        return;
      }
      emitBulkSummary(
        this.output,
        [{ id, action: 'missing', ok: false, skippedReason: 'not found' }],
        { verb: 'Updated', skippedNote: 'unchanged' },
      );
      return;
    }

    if (!didUpdate) {
      return;
    }

    // `at_risk` appears only when work moved on the released outcome, keeping the
    // legacy contract for every other update.
    this.output.data({ id: displayId, updated: true, ...impactJson(impact) }, () => {
      this.output.success(`Updated ${displayId}`);
      renderImpact(this.output, impact, 'released outcome');
    });
  }

  /**
   * Bulk update (2+ IDs): apply only shared fields that have no lifecycle or
   * structural side effects. Per-ID-only flags are rejected up front, and
   * lifecycle changes stay on `close`/`reopen` so `closed_at`/`close_reason`
   * are never left inconsistent.
   */
  async runBulk(ids: string[], options: UpdateOptions): Promise<void> {
    const perIdOnly: string[] = [];
    if (options.fromFile) {
      perIdOnly.push('--from-file');
    }
    if (options.title !== undefined) {
      perIdOnly.push('--title');
    }
    if (options.description !== undefined) {
      perIdOnly.push('--description');
    }
    if (options.descriptionFile !== undefined) {
      perIdOnly.push('--description-file');
    }
    if (options.notes !== undefined) {
      perIdOnly.push('--notes');
    }
    if (options.notesFile) {
      perIdOnly.push('--notes-file');
    }
    if (options.status !== undefined) {
      perIdOnly.push('--status');
    }
    if (options.parent !== undefined) {
      perIdOnly.push('--parent');
    }
    if (options.spec !== undefined) {
      perIdOnly.push('--spec');
    }
    if (options.childOrder !== undefined) {
      perIdOnly.push('--child-order');
    }
    if (options.answer !== undefined) {
      perIdOnly.push('--answer');
    }
    if (hasDefinitionOptions(options)) {
      perIdOnly.push('definition options');
    }
    if (perIdOnly.length > 0) {
      throw new ValidationError(
        `Cannot use ${perIdOnly.join(', ')} when updating multiple issues. ` +
          `These apply to a single issue; use \`tbd close\`/\`tbd reopen\` for status changes. ` +
          `Bulk update supports shared fields: --priority, --assignee, --delegate, --hold, --review, --type, ` +
          `--add-label, --remove-label, --due, --defer.`,
      );
    }

    const tbdRoot = await requireInit();
    const outcomes = new Map<string, BulkItemResult>();
    let results: BulkItemResult[] = [];
    let impact: ImpactReport = NO_IMPACT;
    let wasDryRun = false;

    await this.execute(async () => {
      await withDataSyncContext(
        tbdRoot,
        { lock: true },
        async ({ dataSyncDir, mapping, config }) => {
          const updates = await this.parseUpdates(options, mapping, tbdRoot);
          if (updates === null || Object.keys(updates).length === 0) {
            throw new ValidationError(
              'No fields to update. Specify at least one shared field, e.g. --priority or --add-label.',
            );
          }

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

          // Read every issue before writing anything, so stale mappings and
          // unreadable files abort (or become skips) before any mutation.
          const snapshots = new Map<string, IssueFileSnapshot>();
          const loaded = await loadAllIssues(
            dataSyncDir,
            resolved,
            options.ignoreMissing ?? false,
            outcomes,
            updates.review === undefined
              ? readIssue
              : async (baseDir, internalId) => {
                  const snapshot = await readIssueSnapshot(
                    baseDir,
                    internalId,
                    REVIEW_MAX_ISSUE_BYTES,
                  );
                  snapshots.set(internalId, snapshot);
                  return snapshot.issue;
                },
          );
          const displayIds = new Map<string, string>();
          for (const { internalId, issue } of loaded) {
            if (updates.review !== undefined) {
              displayIds.set(
                internalId,
                this.ctx.debug
                  ? formatDebugId(internalId, mapping, config.display.id_prefix)
                  : formatDisplayId(internalId, mapping, config.display.id_prefix),
              );
            }
            validateReviewUpdate(
              issue,
              updates,
              formatDisplayId(issue.id, mapping, config.display.id_prefix),
            );
          }

          if (updates.kind !== undefined && !kindAllowedOnFormat(updates.kind, config.tbd_format)) {
            throw new ValidationError(kindFormatMessage(updates.kind, config.tbd_format));
          }
          const actor = (await identityFor(tbdRoot)).name;

          // Bulk update cannot change status, so only `--review none` on work pending
          // review, or a retype into a kind that needs an approved answer, can block
          // dependents again. Read their closure before any write.
          const known = new Map(loaded.map(({ internalId, issue }) => [internalId, issue]));
          const reblocking = loaded
            .filter(({ issue }) =>
              reblocksDependents(
                issue,
                {
                  ...issue,
                  kind: updates.kind ?? issue.kind,
                  review: updates.review !== undefined ? updates.review : issue.review,
                },
                known,
              ),
            )
            .map(({ internalId }) => internalId);
          const impactClosure: ImpactClosure | null =
            reblocking.length > 0
              ? await readImpactClosure(
                  dataSyncDir,
                  reblocking,
                  known,
                  await scanDuplicates(dataSyncDir),
                  (target) =>
                    this.ctx.debug
                      ? formatDebugId(target, mapping, config.display.id_prefix)
                      : formatDisplayId(target, mapping, config.display.id_prefix),
                  'advisory',
                )
              : null;
          const reblocked: string[] = [];

          const prepareIssue = (source: Issue): Issue => {
            const issue = { ...source };
            if (updates.kind !== undefined) {
              issue.kind = updates.kind;
            }
            if (updates.priority !== undefined) {
              issue.priority = updates.priority;
            }
            if (updates.assignee !== undefined) {
              issue.assignee = updates.assignee;
            }
            if (updates.delegate !== undefined) {
              issue.delegate = updates.delegate;
            }
            if (updates.hold !== undefined) {
              issue.hold = updates.hold;
              if (updates.hold !== 'paused') {
                issue.hold_until = null;
              }
            }
            if (updates.review !== undefined) {
              issue.review = updates.review;
            }
            if (updates.due_date !== undefined) {
              issue.due_date = updates.due_date;
            }
            if (updates.deferred_until !== undefined) {
              issue.deferred_until = updates.deferred_until;
            }
            if (updates.addLabels && updates.addLabels.length > 0) {
              const labelsSet = new Set(issue.labels);
              for (const label of updates.addLabels) {
                labelsSet.add(label);
              }
              issue.labels = [...labelsSet];
            }
            if (updates.removeLabels && updates.removeLabels.length > 0) {
              const removeSet = new Set(updates.removeLabels);
              issue.labels = issue.labels.filter((l) => !removeSet.has(l));
            }

            issue.version += 1;
            issue.updated_at = now();
            recordReviewTransition(source, issue, issue.updated_at);
            const refusal = approveDecisionRelease(
              source,
              issue,
              actor,
              issue.updated_at,
              undefined,
              displayIds.get(source.id),
            );
            if (refusal !== null) {
              throw new ValidationError(
                `${formatDisplayId(source.id, mapping, config.display.id_prefix)}: ${refusal}`,
              );
            }

            if (updates.review !== undefined) {
              const result = IssueSchema.safeParse(issue);
              if (!result.success) {
                throw new ValidationError(formatZodError(result.error));
              }
              if (
                Buffer.byteLength(serializeIssue(result.data), 'utf-8') > REVIEW_MAX_ISSUE_BYTES
              ) {
                throw new ValidationError(
                  `Serialized issue exceeds ${REVIEW_MAX_ISSUE_BYTES} bytes`,
                );
              }
            }
            return issue;
          };
          const prepared =
            updates.review === undefined
              ? null
              : new Map(loaded.map(({ internalId, issue }) => [internalId, prepareIssue(issue)]));

          // Dry-run stops here — after resolution and reads — so it previews
          // exactly the writes a real run would perform.
          if (
            this.checkDryRun(`Would update ${loaded.length} issues`, {
              ids: loaded.map((r) => r.internalId),
              ...updates,
              ...(impactClosure ? impactJson(impactReport(impactClosure, reblocking)) : {}),
            })
          ) {
            wasDryRun = true;
            return;
          }

          // Apply. A write failure mid-batch is captured as a `failed` result
          // so the caller still learns exactly what was written.
          for (const { input, internalId, issue: source } of loaded) {
            const issue = prepared?.get(internalId) ?? prepareIssue(source);

            const displayId =
              displayIds.get(internalId) ??
              (this.ctx.debug
                ? formatDebugId(issue.id, mapping, config.display.id_prefix)
                : formatDisplayId(issue.id, mapping, config.display.id_prefix));
            try {
              await writeIssue(dataSyncDir, issue, snapshots.get(internalId));
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              outcomes.set(input, {
                id: displayId,
                action: 'failed',
                ok: false,
                skippedReason: message,
              });
              continue;
            }
            outcomes.set(input, { id: displayId, action: 'updated', ok: true });
            if (reblocking.includes(internalId)) {
              reblocked.push(internalId);
            }
          }

          if (impactClosure !== null && reblocked.length > 0) {
            impact = impactReport(impactClosure, reblocked);
          }
          results = orderedResults(orderedInputs, outcomes);
        },
      );
    }, 'Failed to update issues');

    if (wasDryRun || results.length === 0) {
      return;
    }
    emitBulkSummary(this.output, results, {
      verb: 'Updated',
      skippedNote: 'unchanged',
      extra: {
        json: impactJson(impact),
        render: () => {
          renderImpact(this.output, impact, 'released outcome');
        },
      },
    });

    // Partial application is reported above; name every failed write on stderr
    // (visible under --quiet too) and exit non-zero.
    throwOnWriteFailures(results, 'update');
  }

  private async parseUpdates(
    options: UpdateOptions,
    mapping: IdMapping,
    tbdRoot: string,
  ): Promise<{
    title?: string;
    status?: IssueStatusType;
    kind?: IssueKindType;
    priority?: PriorityType;
    assignee?: string | null;
    delegate?: string | null;
    hold?: IssueHoldType | null;
    review?: IssueReviewType | null;
    description?: string | null;
    notes?: string | null;
    due_date?: string | null;
    deferred_until?: string | null;
    parent_id?: string | null;
    spec_path?: string | null;
    child_order_hints?: string[] | null;
    addLabels?: string[];
    removeLabels?: string[];
    labels?: string[];
    answer?: string | null;
    definition?: unknown;
  } | null> {
    const updates: {
      title?: string;
      status?: IssueStatusType;
      kind?: IssueKindType;
      priority?: PriorityType;
      assignee?: string | null;
      delegate?: string | null;
      hold?: IssueHoldType | null;
      review?: IssueReviewType | null;
      description?: string | null;
      notes?: string | null;
      due_date?: string | null;
      deferred_until?: string | null;
      parent_id?: string | null;
      spec_path?: string | null;
      child_order_hints?: string[] | null;
      addLabels?: string[];
      removeLabels?: string[];
      labels?: string[];
      answer?: string | null;
      definition?: unknown;
    } = {};

    // Handle --from-file: read all mutable fields from YAML+Markdown file
    if (options.fromFile) {
      const bytes = await readBoundedFromFile(options.fromFile, MAX_ISSUE_FILE_BYTES);

      try {
        const content = decodeUtf8Fatal(bytes, 'Bead export');
        const { frontmatter, description, notes } = parseMarkdownWithFrontmatter(content);

        // Extract mutable fields from frontmatter
        if (typeof frontmatter.title === 'string') {
          updates.title = validateIssueTitle(frontmatter.title, {
            emptyMessage: 'Title cannot be empty',
            rejectBlank: true,
          });
        }
        if (typeof frontmatter.status === 'string') {
          const result = IssueStatus.safeParse(frontmatter.status);
          if (result.success) {
            updates.status = result.data;
          }
        }
        if (typeof frontmatter.kind === 'string') {
          const result = KnownIssueKind.safeParse(frontmatter.kind);
          if (result.success) {
            updates.kind = result.data;
          }
        }
        if (typeof frontmatter.priority === 'number') {
          const priority = parsePriority(String(frontmatter.priority));
          if (priority !== undefined) {
            updates.priority = priority;
          }
        }
        if (frontmatter.assignee !== undefined) {
          updates.assignee = typeof frontmatter.assignee === 'string' ? frontmatter.assignee : null;
        }
        if (frontmatter.delegate !== undefined) {
          updates.delegate = typeof frontmatter.delegate === 'string' ? frontmatter.delegate : null;
        }
        const answer = options.answer ?? frontmatter.answer;
        if (answer !== undefined) {
          if (answer !== null && typeof answer !== 'string') {
            throw new ValidationError('The decision answer in the file must be text or null');
          }
          updates.answer = answer === null ? null : parseAnswerOption(answer);
        }
        updates.definition = frontmatter.definition;
        if (frontmatter.review !== undefined) {
          const result = IssueReview.nullable().safeParse(frontmatter.review);
          if (!result.success) {
            throw new ValidationError('Invalid review value in file. Expected pending or null.');
          }
          updates.review = result.data;
        }
        if (frontmatter.due_date !== undefined) {
          updates.due_date = typeof frontmatter.due_date === 'string' ? frontmatter.due_date : null;
        }
        if (frontmatter.deferred_until !== undefined) {
          updates.deferred_until =
            typeof frontmatter.deferred_until === 'string' ? frontmatter.deferred_until : null;
        }
        if (frontmatter.parent_id !== undefined) {
          updates.parent_id =
            typeof frontmatter.parent_id === 'string' ? frontmatter.parent_id : null;
        }
        if (frontmatter.spec_path !== undefined) {
          if (typeof frontmatter.spec_path === 'string' && frontmatter.spec_path) {
            // Validate and normalize the spec path from file
            try {
              const resolved = await resolveSpecArg(frontmatter.spec_path, tbdRoot, process.cwd());
              updates.spec_path = resolved.relativePath;
            } catch (error) {
              throw new ValidationError(getPathErrorMessage(error));
            }
          } else {
            updates.spec_path = null;
          }
        }
        if (Array.isArray(frontmatter.labels)) {
          updates.labels = frontmatter.labels.filter((l): l is string => typeof l === 'string');
        }

        // Set description and notes from body
        updates.description = description || null;
        updates.notes = notes || null;
      } catch (error) {
        if (error instanceof ValidationError) {
          throw error;
        }
        throw new CLIError(
          `Failed to parse file: ${options.fromFile}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      return updates;
    }

    if (options.title !== undefined) {
      updates.title = validateIssueTitle(options.title, {
        emptyMessage: 'Title cannot be empty',
        rejectBlank: true,
      });
    }

    if (options.status) {
      const result = IssueStatus.safeParse(options.status);
      if (!result.success) {
        throw new ValidationError(`Invalid status: ${options.status}`);
      }
      updates.status = result.data;
    }

    if (options.type) {
      const result = KnownIssueKind.safeParse(options.type);
      if (!result.success) {
        throw new ValidationError(`Invalid type: ${options.type}`);
      }
      updates.kind = result.data;
    }

    if (options.answer !== undefined) {
      updates.answer = parseAnswerOption(options.answer);
    }

    if (options.priority) {
      // Use shared parsePriority which accepts both "P1" and "1" formats
      const priority = parsePriority(options.priority);
      if (priority === undefined) {
        throw new ValidationError(`Invalid priority: ${options.priority}. Use P0-P4 or 0-4.`);
      }
      updates.priority = priority;
    }

    if (options.assignee !== undefined) {
      updates.assignee = options.assignee || null;
    }
    if (options.delegate !== undefined) {
      updates.delegate = options.delegate || null;
    }
    if (options.hold !== undefined) {
      // `--hold ''` and `--hold none` both lift it, matching the empty-clears
      // convention the other modifier flags use.
      if (!options.hold || options.hold === 'none') {
        updates.hold = null;
      } else {
        const parsed = IssueHold.safeParse(options.hold);
        if (!parsed.success) {
          throw new ValidationError(
            `Invalid hold: ${options.hold}. Expected blocked, paused, or none.`,
          );
        }
        updates.hold = parsed.data;
      }
    }
    if (options.review !== undefined) {
      // Same empty-clears convention as --hold. Entering review through this flag sets
      // only the field; `tbd review request` is the verb that also moves the work to
      // in_progress.
      if (!options.review || options.review === 'none') {
        updates.review = null;
      } else {
        const parsed = IssueReview.safeParse(options.review);
        if (!parsed.success) {
          throw new ValidationError(`Invalid review: ${options.review}. Expected pending or none.`);
        }
        updates.review = parsed.data;
      }
    }

    // Body fields are pre-resolved (inline/file/stdin) by resolveBodyOptions
    // before the data context, so here they are already plain strings.
    if (options.description !== undefined) {
      updates.description = options.description || null;
    }

    if (options.notes !== undefined) {
      updates.notes = options.notes || null;
    }

    if (options.due !== undefined) {
      updates.due_date = options.due ? parseDateOption(options.due, '--due') : null;
    }

    if (options.defer !== undefined) {
      updates.deferred_until = options.defer ? parseDateOption(options.defer, '--defer') : null;
    }

    if (options.parent !== undefined) {
      if (options.parent) {
        try {
          updates.parent_id = resolveToInternalId(options.parent, mapping);
        } catch {
          throw new ValidationError(`Invalid parent ID: ${options.parent}`);
        }
      } else {
        updates.parent_id = null;
      }
    }

    if (options.spec !== undefined) {
      if (options.spec) {
        // Non-empty spec path: validate and normalize
        try {
          const resolved = await resolveSpecArg(options.spec, tbdRoot, process.cwd());
          updates.spec_path = resolved.relativePath;
        } catch (error) {
          throw new ValidationError(getPathErrorMessage(error));
        }
      } else {
        // Empty string: clear the spec path (no validation needed)
        updates.spec_path = null;
      }
    }

    if (options.addLabel && options.addLabel.length > 0) {
      updates.addLabels = options.addLabel;
    }

    if (options.removeLabel && options.removeLabel.length > 0) {
      updates.removeLabels = options.removeLabel;
    }

    // Handle --child-order: set the ordering hints for children
    if (options.childOrder !== undefined) {
      if (options.childOrder === '' || options.childOrder === '""') {
        // Empty string: clear the hints
        updates.child_order_hints = null;
      } else {
        // Parse comma-separated short IDs and resolve to internal IDs
        const shortIds = options.childOrder.split(',').map((s) => s.trim());
        const internalIds: string[] = [];
        for (const shortId of shortIds) {
          if (!shortId) {
            continue;
          } // Skip empty strings
          try {
            const internalId = resolveToInternalId(shortId, mapping);
            internalIds.push(internalId);
          } catch {
            throw new ValidationError(`Invalid ID in --child-order: ${shortId}`);
          }
        }
        updates.child_order_hints = internalIds.length > 0 ? internalIds : null;
      }
    }

    return updates;
  }
}

async function readBoundedFromFile(filePath: string, maxBytes: number): Promise<Buffer> {
  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    throw new CLIError(`Failed to read file: ${filePath}`);
  }
  if (fileStat.isDirectory()) {
    throw new CLIError(`Failed to read file: ${filePath}`);
  }
  if (fileStat.isFile() && fileStat.size > maxBytes) {
    throw new ValidationError(`File exceeds ${maxBytes} bytes`);
  }

  const stream = createReadStream(filePath);
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      const buf = chunk as Buffer;
      total += buf.byteLength;
      if (total > maxBytes) {
        stream.destroy();
        throw new ValidationError(`File exceeds ${maxBytes} bytes`);
      }
      chunks.push(buf);
    }
  } catch (error) {
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new CLIError(`Failed to read file: ${filePath}`);
  }
  return Buffer.concat(chunks, total);
}

export const updateCommand = new Command('update')
  .description('Update one or more issues')
  .argument('<ids...>', 'Issue ID(s)')
  .option('--from-file <path>', 'Update all fields from YAML+Markdown file')
  .option('--title <text>', 'Set title')
  .option('--status <status>', 'Set status')
  .option('--type <type>', 'Set type')
  .option('--priority <0-4>', 'Set priority')
  .option('--assignee <name>', 'Set assignee: who is accountable')
  .option('--delegate <name>', 'Set delegate: who is acting')
  .option('--hold <state>', 'Set hold: blocked, paused, or none')
  .option('--review <state>', 'Set review: pending or none')
  .option('--answer <text>', "Set a decision's answer")
  .option('--description <text>', 'Set description ("-" reads stdin)')
  .option('--description-file <path>', 'Set description from file ("-" reads stdin)')
  .option('--notes <text>', 'Set working notes ("-" reads stdin)')
  .option('--notes-file <path>', 'Set notes from file ("-" reads stdin)')
  .option('--due <date>', 'Set due date')
  .option('--defer <date>', 'Set deferred until date')
  .option('--add-label <label>', 'Add label', (val, prev: string[] | undefined) => [
    ...(prev ?? []),
    val,
  ])
  .option('--remove-label <label>', 'Remove label', (val, prev: string[] | undefined) => [
    ...(prev ?? []),
    val,
  ])
  .option('--parent <id>', 'Set parent')
  .option('--spec <path>', 'Set or clear spec path (empty string clears)')
  .option('--definition <text>', 'Include Markdown in the issue ("-" reads stdin)')
  .option('--definition-file <path>', 'Include a Markdown file in the issue ("-" reads stdin)')
  .option('--definition-path <path>', 'Link a committed repository document')
  .option('--definition-branch <branch>', 'Read the linked document from a named branch')
  .option('--clear-definition', 'Remove the issue’s included or linked document')
  .option('--child-order <ids>', 'Set child ordering hints (comma-separated IDs)')
  .option('--ignore-missing', 'Skip unknown IDs instead of failing (bulk)')
  .action(async (ids, options, command) => {
    const handler = new UpdateHandler(command);
    await handler.run(ids, options);
  });
