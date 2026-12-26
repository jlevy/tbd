/**
 * `tbd import` - Import from Beads or other sources.
 *
 * See: tbd-design.md §5.1 Import Strategy
 */

import { Command } from 'commander';
import { z } from 'zod';
import { readFile, access, rm } from 'node:fs/promises';
import { writeFile } from 'atomically';
import { join } from 'node:path';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, ValidationError, NotFoundError } from '../lib/errors.js';
import { writeIssue, listIssues } from '../../file/storage.js';
import { decodeUtf8Fatal } from '../../file/bounded-file.js';
import { serializeIssue } from '../../file/parser.js';
import {
  generateInternalId,
  extractShortId,
  extractUlidFromInternalId,
  makeInternalId,
  extractPrefix,
} from '../../lib/ids.js';
import {
  loadIdMapping,
  saveIdMapping,
  addIdMapping,
  hasShortId,
  deriveShortIdFromUlid,
} from '../../file/id-mapping.js';
import { IssueId, IssueStatus, IssueTitle, ShortId } from '../../lib/schemas.js';
import {
  formatByteSize,
  resolveIssueBodyLimits,
  type IssueBodyLimits,
  type IssueBodyLimitWarning,
} from '../../lib/issue-body-limits.js';
import { MAX_ISSUE_FILE_BYTES } from '../../lib/settings.js';
import {
  emitIssueBodyWarnings,
  validateIssueBodyFields,
  validateSerializedIssueSize,
} from '../lib/issue-input-validation.js';
import { decisionUsesApproval, recordReviewTransition } from '../../lib/issue-review.js';
import { answerApproved } from '../../lib/issue-selection.js';
import type { Issue, IssueStatusType, IssueKindType, DependencyType } from '../../lib/types.js';
import { kindAllowedOnFormat, kindFormatMessage } from '../../lib/tbd-format.js';
import { isKnownKind, traitsFor } from '../../lib/kinds.js';
import { now, normalizeTimestamp } from '../../utils/time-utils.js';
import { readConfig, writeConfig } from '../../file/config.js';
import {
  importFromWorkspace,
  type ImportOptions as WorkspaceImportOptions,
} from '../../file/workspace.js';
import { previewDataSyncContext, withDataSyncContext } from '../lib/data-context.js';

export interface ImportOptions {
  beadsDir?: string;
  merge?: boolean;
  verbose?: boolean;
  validate?: boolean;
  // Workspace import options
  workspace?: string;
  dir?: string;
  outbox?: boolean;
  clearOnSuccess?: boolean;
}

interface ValidationIssue {
  beadsId: string;
  tbdId?: string;
  issue: string;
  severity: 'error' | 'warning';
}

/**
 * Beads issue structure (from JSONL export).
 */
const optionalBeadsString = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);
const optionalBeadsBody = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);
const BeadsIssueSchema = z.object({
  id: z.string().min(1),
  title: IssueTitle,
  description: optionalBeadsBody,
  notes: optionalBeadsBody,
  type: optionalBeadsString,
  issue_type: optionalBeadsString,
  status: z
    .string()
    .nullish()
    .transform((value) => value ?? 'open'),
  priority: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((value) => value ?? undefined),
  assignee: optionalBeadsString,
  labels: z
    .array(z.string())
    .nullish()
    .transform((value) => value ?? undefined),
  dependencies: z
    .array(z.object({ type: z.string(), target: optionalBeadsString }))
    .nullish()
    .transform((value) => value ?? undefined),
  created_at: optionalBeadsString,
  updated_at: optionalBeadsString,
  closed_at: optionalBeadsString,
  close_reason: optionalBeadsString,
  due: optionalBeadsString,
  defer: optionalBeadsString,
  parent: optionalBeadsString,
});

type BeadsIssue = z.infer<typeof BeadsIssueSchema>;

interface BeadsExport {
  bytes: Buffer;
  issues: BeadsIssue[];
  warnings: IssueBodyLimitWarning[];
}

/** Read one complete snapshot of the export before any import or setup writes. */
export async function readBeadsImportFile(
  filePath: string,
  format: string,
  limits: IssueBodyLimits = resolveIssueBodyLimits(),
): Promise<BeadsExport> {
  let bytes: Buffer;
  try {
    bytes = await readFile(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError('File', filePath);
    }
    throw error;
  }
  const content = decodeUtf8Fatal(bytes, `Beads export ${filePath}`);
  const issues: BeadsIssue[] = [];
  const ids = new Set<string>();
  for (const [index, line] of content
    .replace(/^\uFEFF/, '')
    .split('\n')
    .entries()) {
    if (!line.trim()) {
      continue;
    }
    try {
      const issue = BeadsIssueSchema.parse(JSON.parse(line));
      ShortId.parse(extractShortId(issue.id));
      if (ids.has(issue.id)) {
        throw new Error(`Duplicate Beads ID ${issue.id}`);
      }
      ids.add(issue.id);
      issues.push(issue);
    } catch (error) {
      throw new ValidationError(
        `Invalid Beads export ${filePath}, line ${index + 1}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  validateBeadsKinds(issues, format);
  const warnings = validateBeadsBodies(issues, limits);
  validateBeadsSerializedSizes(issues);
  return { bytes, issues, warnings };
}

function validateBeadsBodies(
  issues: BeadsIssue[],
  limits: IssueBodyLimits,
): IssueBodyLimitWarning[] {
  const warnings: IssueBodyLimitWarning[] = [];
  for (const bead of issues) {
    warnings.push(
      ...validateIssueBodyFields({ description: bead.description, notes: bead.notes }, limits, {
        label: bead.id,
      }),
    );
  }
  return warnings;
}

function validateBeadsSerializedSizes(issues: BeadsIssue[]): void {
  const previewMapping: BeadsTotbdMapping = Object.create(null) as BeadsTotbdMapping;
  for (const bead of issues) {
    previewMapping[bead.id] = generateInternalId();
  }
  for (const bead of issues) {
    const candidate = convertIssue(bead, previewMapping[bead.id]!, previewMapping);
    const serializedBytes = Buffer.byteLength(serializeIssue(candidate), 'utf8');
    if (serializedBytes > MAX_ISSUE_FILE_BYTES) {
      throw new ValidationError(
        `${bead.id}: Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes ` +
          `(${formatByteSize(serializedBytes)} vs whole-file limit ` +
          `${formatByteSize(MAX_ISSUE_FILE_BYTES)}).`,
      );
    }
  }
}

function validateBeadsKinds(issues: BeadsIssue[], format: string): void {
  for (const bead of issues) {
    const kind = mapKind(bead.type ?? bead.issue_type);
    if (!kindAllowedOnFormat(kind, format)) {
      throw new ValidationError(`${bead.id}: ${kindFormatMessage(kind, format)}`);
    }
  }
}

function shouldSkipExistingImport(
  beads: BeadsIssue,
  existing: Issue,
  merge: boolean | undefined,
): boolean {
  return (
    merge !== true &&
    beads.updated_at !== undefined &&
    new Date(beads.updated_at) <= new Date(existing.updated_at)
  );
}

function indexExistingByBeadsId(existingIssues: Issue[]): Map<string, Issue> {
  const existingByBeadsId = new Map<string, Issue>();
  for (const issue of existingIssues) {
    const beadsExt = issue.extensions?.beads as { original_id?: string } | undefined;
    if (beadsExt?.original_id) {
      if (existingByBeadsId.has(beadsExt.original_id)) {
        throw new ValidationError(`Multiple issues claim Beads ID ${beadsExt.original_id}`);
      }
      existingByBeadsId.set(beadsExt.original_id, issue);
    }
  }
  return existingByBeadsId;
}

/**
 * BeadsTotbd mapping: maps beads external ID to tbd internal ID.
 * This is a local structure used during import processing.
 */
type BeadsTotbdMapping = Record<string, string>;

// A failed import can leave a saved issue pointing at a row it has not written yet.
// Keep the original reservations in the shared Git directory until the import finishes.
async function loadBeadsReservations(path: string): Promise<Map<string, string>> {
  try {
    const contents = await readFile(path, 'utf8');
    const entries = z.array(z.tuple([z.string().min(1), IssueId])).parse(JSON.parse(contents));
    if (
      new Map(entries).size !== entries.length ||
      new Set(entries.map(([, id]) => id)).size !== entries.length
    ) {
      throw new ValidationError(`Conflicting Beads import reservations in ${path}`);
    }
    return new Map(entries);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return new Map();
    }
    throw error;
  }
}

/**
 * Map Beads status to tbd status.
 */
function mapStatus(beadsStatus: string): IssueStatusType {
  const statusMap: Record<string, IssueStatusType> = {
    open: 'open',
    in_progress: 'in_progress',
    blocked: 'blocked',
    deferred: 'deferred',
    done: 'closed', // Beads uses 'done' for completed items
    closed: 'closed',
    tombstone: 'closed',
  };
  const result = IssueStatus.safeParse(statusMap[beadsStatus] ?? beadsStatus);
  return result.success ? result.data : 'open';
}

/**
 * Map Beads issue type to tbd kind.
 */
function mapKind(beadsType?: string): IssueKindType {
  if (!beadsType) {
    return 'task';
  }
  // Beads and tbd share kind names, so a known name maps to itself.
  return isKnownKind(beadsType) ? beadsType : 'task';
}

/**
 * Map Beads priority to tbd priority (0-4 integer).
 * Handles numeric values, "P0"-"P4" strings, and fallback to default P2.
 */
function mapPriority(priority: unknown): number {
  if (
    typeof priority === 'number' &&
    Number.isInteger(priority) &&
    priority >= 0 &&
    priority <= 4
  ) {
    return priority;
  }
  if (typeof priority === 'string') {
    const match = /^[Pp]?(\d)$/.exec(priority.trim());
    if (match) {
      const num = parseInt(match[1]!, 10);
      if (num >= 0 && num <= 4) {
        return num;
      }
    }
  }
  return 2; // Default P2
}

/**
 * Convert Beads issue to tbd issue.
 */
function convertIssue(beads: BeadsIssue, tbdId: string, depMapping: BeadsTotbdMapping): Issue {
  // Convert dependencies, translating IDs
  const dependencies: DependencyType[] = [];
  if (beads.dependencies) {
    for (const dep of beads.dependencies) {
      if (dep.target === undefined) {
        continue;
      }
      if (dep.type === 'blocks' || dep.type === 'blocked_by') {
        const targetId = depMapping[dep.target];
        if (targetId) {
          // "blocked_by" in Beads means the target blocks this issue
          // In tbd, we only have "blocks", so we need to handle this carefully
          // For now, we store "blocks" dependencies directly
          if (dep.type === 'blocks') {
            dependencies.push({ type: 'blocks', target: targetId });
          }
          // Note: blocked_by would need to be added to the target issue's dependencies
        }
      }
    }
  }

  return {
    type: 'is',
    id: tbdId,
    version: 1,
    kind: mapKind(beads.type ?? beads.issue_type),
    title: beads.title,
    description: beads.description,
    notes: beads.notes,
    status: mapStatus(beads.status),
    priority: mapPriority(beads.priority),
    assignee: beads.assignee,
    labels: beads.labels ?? [],
    dependencies,
    created_at: normalizeTimestamp(beads.created_at) ?? now(),
    updated_at: normalizeTimestamp(beads.updated_at) ?? now(),
    closed_at: normalizeTimestamp(beads.closed_at),
    close_reason: beads.close_reason ?? null,
    due_date: normalizeTimestamp(beads.due),
    deferred_until: normalizeTimestamp(beads.defer),
    parent_id: beads.parent ? depMapping[beads.parent] : null,
    extensions: {
      beads: {
        original_id: beads.id,
        imported_at: now(),
      },
    },
  };
}

/** Source-owned fields replace their old values; native and future fields survive. */
function mergeImportedIssue(existing: Issue, imported: Issue): Issue {
  const previousBeads = existing.extensions?.beads;
  const issue: Issue = {
    ...existing,
    ...imported,
    version: existing.version + 1,
    extensions: {
      ...existing.extensions,
      ...imported.extensions,
      beads: {
        ...(previousBeads !== null && typeof previousBeads === 'object' ? previousBeads : {}),
        ...(imported.extensions?.beads as Record<string, unknown>),
      },
    },
  };
  // Review on an ordinary bead releases work without a decision's approval.
  // A change to an ordinary kind must not grant that release implicitly.
  const removesDecisionGate =
    traitsFor(existing.kind).answerable && !traitsFor(issue.kind).answerable;
  if (removesDecisionGate) {
    issue.review = null;
  }
  if (existing.kind !== issue.kind) {
    issue.approval = null;
  }
  if (issue.status === 'closed') {
    if (existing.status !== 'closed') {
      issue.resolution = 'completed';
    }
    issue.review = null;
    issue.hold = null;
    issue.hold_until = null;
  } else {
    issue.resolution = null;
    issue.duplicate_of = null;
    issue.closed_at = null;
    issue.close_reason = null;
  }
  if (
    removesDecisionGate &&
    issue.status === 'closed' &&
    (issue.resolution ?? 'completed') === 'completed' &&
    !(decisionUsesApproval(existing) && answerApproved(existing))
  ) {
    throw new ValidationError(
      `${existing.id}: reject or reopen the unapproved decision before retyping it, then import it as open work`,
    );
  }
  recordReviewTransition(existing, issue, now());
  return issue;
}

class ImportHandler extends BaseCommand {
  private dataSyncDir = '';
  private tbdRoot = '';

  async run(file: string | undefined, options: ImportOptions, source?: BeadsExport): Promise<void> {
    // Check if this is a workspace import
    const isWorkspaceImport =
      options.workspace != null || options.dir != null || options.outbox === true;

    if (isWorkspaceImport) {
      await this.importFromWorkspaceCmd(options);
      return;
    }

    // Validate input first
    if (!file && !options.validate) {
      throw new ValidationError(
        'Provide a JSONL file path to import.\n\n' +
          'For Beads migration, use: tbd setup --from-beads\n' +
          'For workspace import, use: tbd import --workspace=<name> or --outbox',
      );
    }

    // Handle validation mode - requires init
    if (options.validate) {
      this.tbdRoot = await requireInit();
      await withDataSyncContext(this.tbdRoot, { lock: true }, async ({ dataSyncDir }) => {
        this.dataSyncDir = dataSyncDir;
        await this.validateImport(options);
      });
      return;
    }

    // File import requires initialization
    if (file) {
      this.tbdRoot = await requireInit();
      if (this.ctx.dryRun) {
        const { config, sharedPaths, ready } = await previewDataSyncContext(this.tbdRoot);
        this.dataSyncDir = ready ? sharedPaths.sharedDataSyncDir : '';
        await this.importFromFile(
          file,
          options,
          config.tbd_format,
          resolveIssueBodyLimits(config),
          sharedPaths.sharedTbdDir,
          source,
        );
        return;
      }
      await withDataSyncContext(
        this.tbdRoot,
        { lock: true },
        async ({ dataSyncDir, config, sharedPaths }) => {
          this.dataSyncDir = dataSyncDir;
          await this.importFromFile(
            file,
            options,
            config.tbd_format,
            resolveIssueBodyLimits(config),
            sharedPaths.sharedTbdDir,
            source,
          );
        },
      );
    }
  }

  /**
   * Import issues from a workspace.
   */
  private async importFromWorkspaceCmd(options: ImportOptions): Promise<void> {
    this.tbdRoot = await requireInit();

    const wsOptions: WorkspaceImportOptions = {
      workspace: options.workspace,
      dir: options.dir,
      outbox: options.outbox,
      clearOnSuccess: options.clearOnSuccess,
    };

    if (this.checkDryRun('Would import from workspace', wsOptions)) {
      return;
    }

    const spinner = this.output.spinner('Importing from workspace...');
    wsOptions.logger = this.output.logger(spinner);

    const result = await this.execute(async () => {
      return await withDataSyncContext(this.tbdRoot, { lock: true }, async ({ dataSyncDir }) => {
        this.dataSyncDir = dataSyncDir;
        return await importFromWorkspace(this.tbdRoot, this.dataSyncDir, wsOptions);
      });
    }, 'Failed to import from workspace');

    spinner.stop();

    if (!result) {
      return;
    }

    // Format output
    const sourceName = options.outbox ? 'outbox' : (options.workspace ?? options.dir ?? 'unknown');

    this.output.data(
      {
        imported: result.imported,
        conflicts: result.conflicts,
        source: sourceName,
        cleared: result.cleared,
      },
      () => {
        if (result.imported === 0) {
          this.output.info('No issues to import');
        } else {
          this.output.success(`Imported ${result.imported} issue(s) from ${sourceName}`);
          if (result.conflicts > 0) {
            this.output.warn(`${result.conflicts} conflict(s) moved to attic`);
          }
          if (result.cleared) {
            this.output.info(`Workspace "${sourceName}" cleared`);
          }
          // Suggest next step
          this.output.info('Run `tbd sync` to commit and push imported issues');
        }
      },
    );
  }

  /**
   * Validate import by comparing Beads source with imported tbd issues.
   * Reports any discrepancies or missing issues.
   */
  private async validateImport(options: ImportOptions): Promise<void> {
    const beadsDir = options.beadsDir ?? '.beads';
    const jsonlPath = join(beadsDir, 'issues.jsonl');

    try {
      await access(jsonlPath);
    } catch {
      throw new NotFoundError('Beads database', `${beadsDir} (use --beads-dir to specify)`);
    }

    console.log('Validating import...\n');

    // Load Beads issues
    const content = await readFile(jsonlPath, 'utf-8');
    const lines = content
      .trim()
      .split('\n')
      .filter((l) => l);
    const beadsIssues: BeadsIssue[] = [];

    for (const line of lines) {
      try {
        const issue = JSON.parse(line) as BeadsIssue;
        if (issue.id && issue.title) {
          beadsIssues.push(issue);
        }
      } catch {
        // Skip invalid lines
      }
    }

    // Load tbd issues and short ID mapping
    const tbdIssues = await this.loadExistingIssues();
    const shortIdMapping = await loadIdMapping(this.dataSyncDir);

    // Build mapping from beads ID to tbd internal ID using preserved short IDs
    // e.g., "tbd-100" -> extract "100" -> lookup in shortIdMapping -> "is-{ulid}"
    const beadsTotbd: BeadsTotbdMapping = Object.create(null) as BeadsTotbdMapping;
    const reverseMapping: Record<string, string> = {};

    for (const beads of beadsIssues) {
      const shortId = extractShortId(beads.id);
      const ulid = shortIdMapping.shortToUlid.get(shortId);
      if (ulid) {
        const internalId = makeInternalId(ulid);
        beadsTotbd[beads.id] = internalId;
        reverseMapping[internalId] = beads.id;
      }
    }

    // Build lookup by tbd ID
    const tbdById = new Map<string, Issue>();
    for (const issue of tbdIssues) {
      tbdById.set(issue.id, issue);
    }

    // Validate each Beads issue
    const issues: ValidationIssue[] = [];
    let validCount = 0;

    for (const beads of beadsIssues) {
      const tbdId = beadsTotbd[beads.id];

      if (!tbdId) {
        issues.push({
          beadsId: beads.id,
          issue: 'Not imported - no ID mapping exists',
          severity: 'error',
        });
        continue;
      }

      const tbdIssue = tbdById.get(tbdId);
      if (!tbdIssue) {
        issues.push({
          beadsId: beads.id,
          tbdId,
          issue: 'ID mapping exists but issue file not found',
          severity: 'error',
        });
        continue;
      }

      // Validate fields
      const fieldIssues: string[] = [];

      if (tbdIssue.title !== beads.title) {
        fieldIssues.push(`title mismatch: "${tbdIssue.title}" vs "${beads.title}"`);
      }

      const expectedStatus = mapStatus(beads.status);
      if (tbdIssue.status !== expectedStatus) {
        fieldIssues.push(`status mismatch: "${tbdIssue.status}" vs expected "${expectedStatus}"`);
      }

      const expectedKind = mapKind(beads.type ?? beads.issue_type);
      if (tbdIssue.kind !== expectedKind) {
        fieldIssues.push(`kind mismatch: "${tbdIssue.kind}" vs expected "${expectedKind}"`);
      }

      if (mapPriority(beads.priority) !== tbdIssue.priority) {
        fieldIssues.push(
          `priority mismatch: ${tbdIssue.priority} vs ${mapPriority(beads.priority)}`,
        );
      }

      // Check labels
      const beadsLabels = new Set(beads.labels ?? []);
      const tbdLabels = new Set(tbdIssue.labels ?? []);
      const missingLabels = [...beadsLabels].filter((l) => !tbdLabels.has(l));
      if (missingLabels.length > 0) {
        fieldIssues.push(`missing labels: ${missingLabels.join(', ')}`);
      }

      if (fieldIssues.length > 0) {
        issues.push({
          beadsId: beads.id,
          tbdId,
          issue: fieldIssues.join('; '),
          severity: 'warning',
        });
      } else {
        validCount++;
      }
    }

    // Check for orphaned tbd issues (not in Beads)
    const beadsIds = new Set(beadsIssues.map((b) => b.id));
    for (const tbdIssue of tbdIssues) {
      const beadsId = reverseMapping[tbdIssue.id];
      if (beadsId && !beadsIds.has(beadsId)) {
        issues.push({
          beadsId,
          tbdId: tbdIssue.id,
          issue: 'tbd issue has mapping but Beads issue no longer exists',
          severity: 'warning',
        });
      }
    }

    // Report results
    const errors = issues.filter((i) => i.severity === 'error');
    const warnings = issues.filter((i) => i.severity === 'warning');

    console.log('Validation Results');
    console.log('─'.repeat(60));
    console.log(`Total Beads issues:    ${beadsIssues.length}`);
    console.log(`Total tbd issues:      ${tbdIssues.length}`);
    console.log(`Valid imports:         ${validCount}`);
    console.log(`Errors:                ${errors.length}`);
    console.log(`Warnings:              ${warnings.length}`);
    console.log('─'.repeat(60));

    if (errors.length > 0) {
      console.log('\nErrors:');
      for (const err of errors) {
        console.log(`  ✗ ${err.beadsId}: ${err.issue}`);
      }
    }

    if (warnings.length > 0 && options.verbose) {
      console.log('\nWarnings:');
      for (const warn of warnings) {
        console.log(`  ⚠ ${warn.beadsId}: ${warn.issue}`);
      }
    }

    console.log();
    if (errors.length === 0 && warnings.length === 0) {
      this.output.success('All imports validated successfully!');
    } else if (errors.length === 0) {
      this.output.warn(`Validation complete with ${warnings.length} warnings`);
      if (!options.verbose) {
        console.log('  Use --verbose to see warning details');
      }
    } else {
      this.output.error(`Validation failed with ${errors.length} errors`);
    }

    // Output JSON for programmatic use
    this.output.data({
      valid: validCount,
      errors: errors.length,
      warnings: warnings.length,
      total: beadsIssues.length,
      issues: options.verbose ? issues : undefined,
    });
  }

  private async importFromFile(
    filePath: string,
    options: ImportOptions,
    format: string,
    limits: IssueBodyLimits,
    sharedTbdDir: string,
    source?: BeadsExport,
  ): Promise<void> {
    const exportData = source ?? (await readBeadsImportFile(filePath, format, limits));
    const beadsIssues = exportData.issues;
    if (beadsIssues.length === 0) {
      this.output.info('No valid issues found in file');
      return;
    }

    // `readBeadsImportFile` already validates kinds, body limits, and standalone
    // serialized sizes. Only re-run those checks when a caller supplied a pre-read
    // snapshot (`source`), avoiding redundant full-batch serialization on plain imports.
    let preflightWarnings: IssueBodyLimitWarning[];
    if (source === undefined) {
      preflightWarnings = exportData.warnings;
    } else {
      validateBeadsKinds(beadsIssues, format);
      preflightWarnings = validateBeadsBodies(beadsIssues, limits);
      validateBeadsSerializedSizes(beadsIssues);
    }

    if (this.ctx.dryRun) {
      if (this.dataSyncDir) {
        const existingIssues = await this.loadExistingIssues();
        const existingByBeadsId = indexExistingByBeadsId(existingIssues);
        const mergedCandidates = beadsIssues.filter((beads) => {
          const existing = existingByBeadsId.get(beads.id);
          return (
            existing !== undefined && !shouldSkipExistingImport(beads, existing, options.merge)
          );
        });
        if (mergedCandidates.length > 0) {
          const previewMapping: BeadsTotbdMapping = Object.create(null) as BeadsTotbdMapping;
          for (const beads of beadsIssues) {
            previewMapping[beads.id] = existingByBeadsId.get(beads.id)?.id ?? generateInternalId();
          }
          for (const beads of mergedCandidates) {
            const existing = existingByBeadsId.get(beads.id)!;
            const converted = convertIssue(beads, existing.id, previewMapping);
            const mergedIssue = mergeImportedIssue(existing, converted);
            validateSerializedIssueSize(mergedIssue, { label: beads.id });
          }
        }
      }
      if (this.checkDryRun('Would import issues', { file: filePath })) {
        emitIssueBodyWarnings(preflightWarnings, this.output);
        this.output.info(`Would import ${beadsIssues.length} issues from ${filePath}`);
        return;
      }
    }

    // Refuse an incomplete destination graph before any prefix, mapping, or issue write.
    const existingIssues = await this.loadExistingIssues();
    const shortIdMapping = await loadIdMapping(this.dataSyncDir);

    const reservationPath = join(sharedTbdDir, 'beads-import-pending.json');
    const reservations = await loadBeadsReservations(reservationPath);
    const originalReservationCount = reservations.size;
    const existingIds = new Set(existingIssues.map((issue) => issue.id));
    const existingByBeadsId = indexExistingByBeadsId(existingIssues);

    // Build beads-to-tbd mapping, preserving original short IDs
    // e.g., "tbd-100" preserves "100" as the short ID
    const beadsTotbd: BeadsTotbdMapping = Object.create(null) as BeadsTotbdMapping;

    // First pass: assign IDs to all issues (needed for dependency translation)
    for (const beads of beadsIssues) {
      // Extract the short ID from beads ID (e.g., "tbd-100" -> "100")
      const shortId = extractShortId(beads.id);

      const existing = existingByBeadsId.get(beads.id);
      const reserved = reservations.get(beads.id);
      if (reserved && (existing ? existing.id !== reserved : existingIds.has(reserved))) {
        throw new ValidationError(
          `Cannot resume import of ${beads.id}: reserved identity ${reserved} conflicts with stored issues`,
        );
      }
      const internalId = existing?.id ?? reserved ?? generateInternalId();
      beadsTotbd[beads.id] = internalId;
      if (!existing) {
        reservations.set(beads.id, internalId);
      }

      const ulid = extractUlidFromInternalId(internalId);
      if (shortIdMapping.ulidToShort.has(ulid)) {
        continue;
      }
      if (hasShortId(shortIdMapping, shortId)) {
        if (!existing) {
          this.output.warn(
            `Short ID "${shortId}" is already in use here; importing ${beads.id} under a new short ID.`,
          );
        }
        const available = deriveShortIdFromUlid(ulid, new Set(shortIdMapping.shortToUlid.keys()));
        addIdMapping(shortIdMapping, ulid, available);
      } else {
        addIdMapping(shortIdMapping, ulid, shortId);
      }
    }

    // Prepare and validate the entire write set before changing stored state.
    let imported = 0;
    let skipped = 0;
    let merged = 0;
    const writes: { beadsId: string; issue: Issue; existing: boolean }[] = [];
    const bodyWarnings: ReturnType<typeof validateIssueBodyFields> = [];

    for (const beads of beadsIssues) {
      const tbdId = beadsTotbd[beads.id]!;
      const existing = existingByBeadsId.get(beads.id);

      if (existing && shouldSkipExistingImport(beads, existing, options.merge)) {
        skipped++;
        continue;
      }

      const converted = convertIssue(beads, tbdId, beadsTotbd);
      const issue = existing ? mergeImportedIssue(existing, converted) : converted;
      bodyWarnings.push(
        ...validateIssueBodyFields({ description: issue.description, notes: issue.notes }, limits, {
          label: beads.id,
        }),
      );
      const validatedIssue = validateSerializedIssueSize(issue, { label: beads.id });
      writes.push({ beadsId: beads.id, issue: validatedIssue, existing: existing !== undefined });
    }

    if (reservations.size > originalReservationCount) {
      await writeFile(reservationPath, JSON.stringify([...reservations]));
    }
    await saveIdMapping(this.dataSyncDir, shortIdMapping);
    for (const write of writes) {
      await this.execute(
        () => writeIssue(this.dataSyncDir, write.issue),
        `Failed to import ${write.beadsId} (${imported + merged} issue(s) written before failure)`,
      );
      if (write.existing) {
        merged++;
      } else {
        imported++;
      }
    }
    await this.updateConfigPrefixIfNeeded(this.detectPrefixFromIssues(beadsIssues));
    emitIssueBodyWarnings(bodyWarnings, this.output);

    const pendingCount = reservations.size;
    for (const { id } of beadsIssues) {
      reservations.delete(id);
    }
    if (reservations.size === 0 && pendingCount > 0) {
      await rm(reservationPath, { force: true });
    } else if (reservations.size < pendingCount) {
      await writeFile(reservationPath, JSON.stringify([...reservations]));
    }

    const result = { imported, skipped, merged, total: beadsIssues.length };

    this.output.data(result, () => {
      this.output.success(`Import complete from ${filePath}`);
      console.log(`  New issues:   ${imported}`);
      console.log(`  Merged:       ${merged}`);
      console.log(`  Skipped:      ${skipped}`);
    });
  }

  private async loadExistingIssues(): Promise<Issue[]> {
    return listIssues(this.dataSyncDir, {
      warnOnInvalid: false,
      validateFileName: true,
      strictUtf8: true,
      onInvalidIssue: ({ file, reason }) => {
        throw new ValidationError(
          `Cannot import into an incomplete issue store: ${file}: ${reason}. Run tbd doctor to inspect it.`,
        );
      },
    });
  }

  /**
   * Detect the prefix used by a list of beads issues.
   * Extracts the common prefix pattern from issue IDs.
   * Falls back to 'tbd' if no consistent prefix is found.
   */
  private detectPrefixFromIssues(issues: BeadsIssue[]): string {
    const prefixes = new Map<string, number>();

    for (const issue of issues.slice(0, 10)) {
      // Sample first 10
      if (issue.id) {
        const prefix = extractPrefix(issue.id);
        if (prefix) {
          prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1);
        }
      }
    }

    // Find the most common prefix
    let maxCount = 0;
    let mostCommonPrefix = 'tbd';
    for (const [prefix, count] of prefixes) {
      if (count > maxCount) {
        maxCount = count;
        mostCommonPrefix = prefix;
      }
    }

    return mostCommonPrefix;
  }

  /**
   * Update config prefix if it differs from the detected prefix.
   * Returns true if prefix was updated.
   */
  private async updateConfigPrefixIfNeeded(detectedPrefix: string): Promise<boolean> {
    const config = await readConfig(this.tbdRoot);
    if (config.display.id_prefix !== detectedPrefix) {
      const oldPrefix = config.display.id_prefix;
      config.display.id_prefix = detectedPrefix;
      await writeConfig(this.tbdRoot, config);
      this.output.info(`Updated ID prefix: ${oldPrefix} → ${detectedPrefix}`);
      return true;
    }
    return false;
  }
}

/** Run import inside the current CLI process so callers never dispatch to another PATH version. */
export async function runImport(
  command: Command,
  file: string | undefined,
  options: ImportOptions,
  source?: BeadsExport,
): Promise<void> {
  const handler = new ImportHandler(command);
  await handler.run(file, options, source);
}

export const importCommand = new Command('import')
  .description(
    'Import issues from JSONL file or workspace.\n' +
      'For Beads migration, use: tbd setup --from-beads\n' +
      'For workspace import, use: tbd import --workspace=<name> or --outbox',
  )
  .argument('[file]', 'JSONL file to import')
  .option('--beads-dir <path>', 'Beads data directory (for --validate)')
  .option('--merge', 'Merge with existing issues instead of skipping duplicates')
  .option('--verbose', 'Show detailed import progress')
  .option('--validate', 'Validate existing import against Beads source')
  // Workspace import options
  .option('--workspace <name>', 'Import from named workspace under .tbd/workspaces/')
  .option('--dir <path>', 'Import from arbitrary directory')
  .option('--outbox', 'Shortcut for --workspace=outbox --clear-on-success')
  .option('--clear-on-success', 'Delete workspace after successful import')
  .action(async (file, options, command) => {
    await runImport(command, file, options);
  });
