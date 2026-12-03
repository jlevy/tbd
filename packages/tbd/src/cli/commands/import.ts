/**
 * `tbd import` - Import from Beads or other sources.
 *
 * See: tbd-design.md §5.1 Import Strategy
 */

import { Command } from 'commander';
import { z } from 'zod';
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, ValidationError, NotFoundError } from '../lib/errors.js';
import { writeIssue, listIssues } from '../../file/storage.js';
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
import { IssueSchema, IssueStatus, ShortId } from '../../lib/schemas.js';
import { recordReviewTransition } from '../../lib/issue-review.js';
import type { Issue, IssueStatusType, IssueKindType, DependencyType } from '../../lib/types.js';
import { kindAllowedOnFormat, kindFormatMessage } from '../../lib/tbd-format.js';
import { isKnownKind } from '../../lib/kinds.js';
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
const BeadsIssueSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: optionalBeadsString,
  notes: optionalBeadsString,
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

/** Read a complete export or refuse it; skipped rows would make migration data loss. */
async function readBeadsIssues(filePath: string): Promise<BeadsIssue[]> {
  let content: string;
  try {
    content = await readFile(filePath, 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError('File', filePath);
    }
    throw error;
  }
  const issues: BeadsIssue[] = [];
  const ids = new Set<string>();
  for (const [index, line] of content.split('\n').entries()) {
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
  return issues;
}

/** Validate source rows and the format fence before setup initializes a destination. */
export async function validateBeadsImportFile(filePath: string, format: string): Promise<void> {
  validateBeadsKinds(await readBeadsIssues(filePath), format);
}

function validateBeadsKinds(issues: BeadsIssue[], format: string): void {
  for (const bead of issues) {
    const kind = mapKind(bead.type ?? bead.issue_type);
    if (!kindAllowedOnFormat(kind, format)) {
      throw new ValidationError(`${bead.id}: ${kindFormatMessage(kind, format)}`);
    }
  }
}

/**
 * BeadsTotbd mapping: maps beads external ID to tbd internal ID.
 * This is a local structure used during import processing.
 */
type BeadsTotbdMapping = Record<string, string>;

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
  if (existing.status !== issue.status || existing.kind !== issue.kind) {
    // Beads does not carry native review or resolution modifiers. Reconcile them
    // before validating the record; the shared transition logic checks approval below.
    issue.review = null;
    issue.hold = null;
    issue.hold_until = null;
    issue.resolution = issue.status === 'closed' ? 'completed' : null;
    issue.duplicate_of = null;
  }
  if (existing.kind !== issue.kind) {
    issue.approval = null;
  }
  if (issue.status === 'closed') {
    issue.review = null;
    issue.hold = null;
    issue.hold_until = null;
  } else {
    issue.resolution = null;
    issue.duplicate_of = null;
    issue.closed_at = null;
    issue.close_reason = null;
  }
  recordReviewTransition(existing, issue, now());
  return issue;
}

class ImportHandler extends BaseCommand {
  private dataSyncDir = '';
  private tbdRoot = '';

  async run(file: string | undefined, options: ImportOptions): Promise<void> {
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
        const { config } = await previewDataSyncContext(this.tbdRoot);
        await this.importFromFile(file, options, config.tbd_format);
        return;
      }
      await withDataSyncContext(this.tbdRoot, { lock: true }, async ({ dataSyncDir, config }) => {
        this.dataSyncDir = dataSyncDir;
        await this.importFromFile(file, options, config.tbd_format);
      });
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
  ): Promise<void> {
    const beadsIssues = await readBeadsIssues(filePath);
    if (beadsIssues.length === 0) {
      this.output.info('No valid issues found in file');
      return;
    }

    // Preflight every kind before changing the configured prefix, mappings, or any issue.
    validateBeadsKinds(beadsIssues, format);
    if (this.checkDryRun('Would import issues', { file: filePath })) {
      this.output.info(`Would import ${beadsIssues.length} issues from ${filePath}`);
      return;
    }

    // Refuse an incomplete destination graph before any prefix, mapping, or issue write.
    const existingIssues = await this.loadExistingIssues();
    const shortIdMapping = await loadIdMapping(this.dataSyncDir);

    // Build lookup maps
    const existingByBeadsId = new Map<string, Issue>();

    // Build reverse lookup from extensions and from short ID mapping
    for (const issue of existingIssues) {
      const beadsExt = issue.extensions?.beads as { original_id?: string } | undefined;
      if (beadsExt?.original_id) {
        if (existingByBeadsId.has(beadsExt.original_id)) {
          throw new ValidationError(`Multiple issues claim Beads ID ${beadsExt.original_id}`);
        }
        existingByBeadsId.set(beadsExt.original_id, issue);
      }
    }

    // Build beads-to-tbd mapping, preserving original short IDs
    // e.g., "tbd-100" preserves "100" as the short ID
    const beadsTotbd: BeadsTotbdMapping = Object.create(null) as BeadsTotbdMapping;

    // First pass: assign IDs to all issues (needed for dependency translation)
    for (const beads of beadsIssues) {
      // Extract the short ID from beads ID (e.g., "tbd-100" -> "100")
      const shortId = extractShortId(beads.id);

      // Check if we already have this issue by beads ID (from previous import)
      const existingByBeads = existingByBeadsId.get(beads.id);
      if (existingByBeads) {
        beadsTotbd[beads.id] = existingByBeads.id;
        const ulid = extractUlidFromInternalId(existingByBeads.id);
        if (!shortIdMapping.ulidToShort.has(ulid)) {
          const available = hasShortId(shortIdMapping, shortId)
            ? deriveShortIdFromUlid(ulid, new Set(shortIdMapping.shortToUlid.keys()))
            : shortId;
          addIdMapping(shortIdMapping, ulid, available);
        }
        continue;
      }

      // A short ID this repository has already handed out identifies SOME issue, and
      // the check above has just established it is not this bead: every import writes
      // `extensions.beads.original_id`, so a bead imported before is matched by its own
      // id, and anything reachable only by short ID is a different issue. Adopting its
      // internal ID here would make the write below land on that issue's file and
      // replace its content — the one destructive outcome in this loop, and silent.
      // So the occupied case always mints a new issue and gives it a free short ID.
      if (hasShortId(shortIdMapping, shortId)) {
        // Not gated on --verbose: the bead does not keep the id the source file names,
        // so anyone reconciling the two repositories afterwards needs to be told.
        this.output.warn(
          `Short ID "${shortId}" is already in use here; importing ${beads.id} under a new short ID.`,
        );
        const internalId = generateInternalId();
        beadsTotbd[beads.id] = internalId;
        // Derived from the new ULID rather than random. This does NOT make two clones
        // agree — `generateInternalId` mints a fresh random ULID per run, so they pick
        // different ids either way. What it buys is agreement with the repair path:
        // `resolveDuplicateShortIds` recomputes displaced short ids from the ULID the
        // same way, so if two clones' `ids.yml` later collide, the bead is already
        // sitting where that repair would put it.
        const ulid = extractUlidFromInternalId(internalId);
        const newShortId = deriveShortIdFromUlid(ulid, new Set(shortIdMapping.shortToUlid.keys()));
        addIdMapping(shortIdMapping, ulid, newShortId);
      } else {
        // Create new mapping, preserving the original short ID
        const internalId = generateInternalId();
        beadsTotbd[beads.id] = internalId;
        const ulid = extractUlidFromInternalId(internalId);
        addIdMapping(shortIdMapping, ulid, shortId);
      }
    }

    // Prepare and validate the entire write set before changing stored state.
    let imported = 0;
    let skipped = 0;
    let merged = 0;
    const writes: { beadsId: string; issue: Issue; existing: boolean }[] = [];

    for (const beads of beadsIssues) {
      const tbdId = beadsTotbd[beads.id]!;
      const existing = existingByBeadsId.get(beads.id);

      if (existing && !options.merge) {
        // Check if Beads is newer
        if (
          beads.updated_at !== undefined &&
          new Date(beads.updated_at) <= new Date(existing.updated_at)
        ) {
          skipped++;
          continue;
        }
      }

      const converted = convertIssue(beads, tbdId, beadsTotbd);
      const issue = existing ? mergeImportedIssue(existing, converted) : converted;
      IssueSchema.parse(issue);
      writes.push({ beadsId: beads.id, issue, existing: existing !== undefined });
    }

    // Persist identities first so even a partial write has addressable records. A retry
    // recognizes successful rows by original_id; all failed writes remain visible.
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
): Promise<void> {
  const handler = new ImportHandler(command);
  await handler.run(file, options);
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
