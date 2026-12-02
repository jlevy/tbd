/**
 * The impact report for a write that blocks dependents again.
 *
 * A bead that released the work it blocks (closed, or pending review) may have had that
 * work proceed on its outcome. Any write that returns such a bead to blocking
 * (`tbd review reject`, `tbd reopen`, `tbd update --status`, `--review none`) names the
 * reachable work that already moved, so its owners can decide whether it needs rework.
 * One reader and one renderer serve every such command.
 */

import {
  listIssues,
  readIssue,
  readIssueSnapshot,
  REVIEW_MAX_ISSUE_BYTES,
} from '../../file/storage.js';
import { stripControlCharacters } from '../../lib/format-utils.js';
import {
  dependentsAtRisk,
  duplicatesByCanonical,
  movedOnOutcome,
} from '../../lib/issue-dependency-graph.js';
import type { Issue } from '../../lib/types.js';
import { ValidationError } from './errors.js';
import type { OutputManager } from './output.js';

const IMPACT_READ_BATCH_SIZE = 8;

/** One dependent that moved on an outcome that no longer releases it. */
export interface AtRiskEntry {
  id: string;
  title: string;
  status: string;
}

/**
 * How an unreadable record in the closure is handled.
 *
 * `required`: the command fails before writing anything (`tbd review reject`, whose
 * report is part of the verb's contract). `advisory`: the record is skipped and named
 * in the report, and the write proceeds (`tbd reopen` and `tbd update`, which worked
 * without any report before one existed).
 */
export type ImpactMode = 'required' | 'advisory';

/** The records reachable from the beads being written, with their rows prepared. */
export interface ImpactClosure {
  issues: Issue[];
  /** Display rows for every started or finished member, keyed by internal id. */
  rows: Map<string, AtRiskEntry>;
  /** Records the advisory reader could not read; the report is incomplete without them. */
  unreadable: string[];
}

/** What a command reports: the work at risk, and any records the report could not see. */
export interface ImpactReport {
  atRisk: AtRiskEntry[];
  unreadable: string[];
}

export const NO_IMPACT: ImpactReport = { atRisk: [], unreadable: [] };

/**
 * Every bead closed as a duplicate, keyed by the bead it duplicates. A `duplicate_of`
 * pointer lives on the duplicate, so finding a bead's duplicates takes a scan: the same
 * tolerant one `tbd ready` makes, which skips a file it cannot parse rather than failing.
 * Read only when some write blocks dependents again.
 */
export async function scanDuplicates(dataSyncDir: string): Promise<Map<string, Issue[]>> {
  // Silent: the scan is internal, `--quiet` must stay quiet, and `tbd doctor` reports
  // invalid files.
  const issues = await listIssues(dataSyncDir, {
    warnOnInvalid: false,
    validateFileName: true,
    maxBytes: REVIEW_MAX_ISSUE_BYTES,
  });
  return duplicatesByCanonical(issues);
}

/**
 * Read the issues reachable through `blocks` edges from `startIds`.
 *
 * A `blocks` edge lives on its blocker, so the closure is discovered by reading each
 * reached record. Only the part the report can use is read, walking as
 * `dependentsAtRisk` does: past a dependent only if it moved on the outcome, and from a
 * reached bead to the beads closed as its duplicates (`duplicates`, from
 * {@link scanDuplicates}), which release only through it.
 * Records in `known` are used as given.
 *
 * In `required` mode every reached record must be readable, and rows are formatted here,
 * so a damaged record or ID mapping fails the command before any bead is written and
 * repair and retry still performs the original transition. In `advisory` mode an
 * unreadable record is recorded in `unreadable` and skipped.
 */
export async function readImpactClosure(
  dataSyncDir: string,
  startIds: readonly string[],
  known: ReadonlyMap<string, Issue>,
  duplicates: ReadonlyMap<string, readonly Issue[]>,
  display: (internalId: string) => string,
  mode: ImpactMode,
): Promise<ImpactClosure> {
  const issues: Issue[] = [];
  const rows = new Map<string, AtRiskEntry>();
  const unreadable: string[] = [];
  // Starts and duplicates of reached beads are walked through whatever their state.
  const passThrough = new Set(startIds);
  const queue = [...startIds];
  const visited = new Set(queue);
  for (let cursor = 0; cursor < queue.length; ) {
    const batch = queue.slice(cursor, cursor + IMPACT_READ_BATCH_SIZE);
    cursor += batch.length;
    const read = await Promise.allSettled(
      batch.map(
        async (id) =>
          known.get(id) ?? (await readIssueSnapshot(dataSyncDir, id, REVIEW_MAX_ISSUE_BYTES)).issue,
      ),
    );
    for (let index = 0; index < read.length; index += 1) {
      const id = batch[index]!;
      const result = read[index]!;
      if (result.status === 'rejected') {
        if (mode === 'advisory') {
          unreadable.push(id);
          continue;
        }
        const reason =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        throw new ValidationError(
          `Cannot compute review impact from an incomplete issue snapshot: ${id}: ${stripControlCharacters(reason.replace(/\s+/gu, ' '))}`,
        );
      }
      const issue = result.value;
      issues.push({ ...issue });
      if (movedOnOutcome(issue)) {
        rows.set(issue.id, {
          id: mode === 'required' ? display(issue.id) : displayOrInternal(display, issue.id),
          title: issue.title,
          status: issue.status,
        });
      }
      if (!passThrough.has(issue.id) && !movedOnOutcome(issue)) {
        continue;
      }
      for (const duplicate of duplicates.get(issue.id) ?? []) {
        if (!visited.has(duplicate.id)) {
          visited.add(duplicate.id);
          passThrough.add(duplicate.id);
          queue.push(duplicate.id);
        }
      }
      for (const dependency of issue.dependencies) {
        if (dependency.type === 'blocks' && !visited.has(dependency.target)) {
          visited.add(dependency.target);
          queue.push(dependency.target);
        }
      }
    }
  }
  return { issues, rows, unreadable };
}

function displayOrInternal(display: (internalId: string) => string, id: string): string {
  try {
    return display(id);
  } catch {
    return id;
  }
}

/**
 * Add the `duplicate_of` chain of each bead closed as a duplicate to `known`, so
 * `reblocksDependents` can tell whether it released (it does only if its chain ends
 * at a bead with an outcome). Stops at a missing record or a cycle.
 *
 * Returns the ids of beads whose chain hit a record it could not read: whether those
 * released is unknown, so callers treat them as releasing and name the unreadable
 * record, rather than silently reporting nothing.
 */
export async function loadDuplicateChains(
  dataSyncDir: string,
  issues: readonly Issue[],
  known: Map<string, Issue>,
): Promise<{ unresolved: Set<string>; unreadable: string[] }> {
  const unresolved = new Set<string>();
  const unreadable: string[] = [];
  for (const issue of issues) {
    // Keyed by the id requested, so a record whose embedded id differs from its file
    // name cannot send the walk around forever.
    const requested = new Set<string>();
    let current: Issue | undefined = issue;
    while (current?.status === 'closed' && current.resolution === 'duplicate') {
      const next: string | null | undefined = current.duplicate_of;
      if (next == null || requested.has(next)) {
        break;
      }
      requested.add(next);
      const cached = known.get(next);
      if (cached !== undefined) {
        current = cached;
        continue;
      }
      try {
        current = await readIssue(dataSyncDir, next);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          unresolved.add(issue.id);
          unreadable.push(next);
        }
        break;
      }
      known.set(next, current);
    }
  }
  return { unresolved, unreadable };
}

/**
 * Why closing `issue` as a duplicate of `target` would leave work waiting forever, or
 * null. A duplicate releases only through its target (`blockerReleases`), so it must not
 * be its own target or already block its target. The wait graph contains both explicit
 * blockers and implicit edges from canonical beads to their closed duplicates.
 * Unreadable records are skipped; `tbd doctor` reports any cycle they hide.
 */
export async function duplicateCloseRefusal(
  dataSyncDir: string,
  issue: Issue,
  target: string,
  display: (internalId: string) => string,
): Promise<string | null> {
  if (target === issue.id) {
    return 'a bead cannot be a duplicate of itself';
  }
  const read = async (id: string): Promise<Issue | undefined> => {
    try {
      return (await readIssueSnapshot(dataSyncDir, id, REVIEW_MAX_ISSUE_BYTES)).issue;
    } catch {
      return undefined;
    }
  };
  const chain = new Set<string>();
  for (let next: string | null | undefined = target; next != null; ) {
    if (next === issue.id) {
      return `${display(target)} is already closed as a duplicate that leads back to it`;
    }
    if (chain.has(next)) {
      return `${display(target)} already belongs to a duplicate cycle`;
    }
    chain.add(next);
    const current: Issue | undefined = await read(next);
    if (current === undefined) {
      return `duplicate target ${displayOrInternal(display, next)} is missing or unreadable`;
    }
    next =
      current.status === 'closed' && current.resolution === 'duplicate'
        ? current.duplicate_of
        : null;
  }
  const duplicates = await scanDuplicates(dataSyncDir);
  const visited = new Set<string>([issue.id]);
  const queue: Issue[] = [issue];
  for (const current of queue) {
    const blockedIds = [
      ...current.dependencies
        .filter((dependency) => dependency.type === 'blocks')
        .map((dependency) => dependency.target),
      ...(duplicates.get(current.id) ?? []).map((duplicate) => duplicate.id),
    ];
    for (const blockedId of blockedIds) {
      if (blockedId === target) {
        return (
          `it blocks ${display(target)}, directly or through other work, and as its ` +
          'duplicate it would wait on that bead forever'
        );
      }
      if (visited.has(blockedId)) {
        continue;
      }
      visited.add(blockedId);
      const next = await read(blockedId);
      if (next !== undefined) {
        queue.push(next);
      }
    }
  }
  return null;
}

/** The started or finished dependents of `reblockedIds`, as a report. */
export function impactReport(closure: ImpactClosure, reblockedIds: Iterable<string>): ImpactReport {
  return {
    atRisk: dependentsAtRisk(closure.issues, reblockedIds).map(
      (issue) => closure.rows.get(issue.id)!,
    ),
    unreadable: closure.unreadable,
  };
}

/** JSON keys for a report: present only when nonempty, so legacy outputs are unchanged. */
export function impactJson(report: ImpactReport): Record<string, unknown> {
  return {
    ...(report.atRisk.length > 0 ? { at_risk: report.atRisk } : {}),
    ...(report.unreadable.length > 0 ? { at_risk_unreadable: report.unreadable } : {}),
  };
}

/** Warn on stderr with each at-risk dependent; silent when there is nothing to say. */
export function renderImpact(output: OutputManager, report: ImpactReport, outcome: string): void {
  if (output.isQuiet()) {
    return;
  }
  if (report.atRisk.length > 0) {
    output.warn(
      `${report.atRisk.length} dependent(s) already moved on the ${outcome}; check them:`,
    );
    for (const entry of report.atRisk) {
      console.error(
        `  ${entry.id}  ${entry.status}  ${stripControlCharacters(entry.title.replace(/\s+/gu, ' '))}`,
      );
    }
  }
  if (report.unreadable.length > 0) {
    output.warn(
      `Impact report incomplete: could not read ${report.unreadable.length} dependent record(s) ` +
        `(${report.unreadable.join(', ')}); run \`tbd doctor\`.`,
    );
  }
}
