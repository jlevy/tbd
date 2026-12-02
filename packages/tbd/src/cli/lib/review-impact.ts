/**
 * The impact report for a write that blocks dependents again.
 *
 * A bead that released the work it blocks (closed, or pending review) may have had that
 * work proceed on its outcome. Any write that returns such a bead to blocking
 * (`tbd review reject`, `tbd reopen`, `tbd update --status`, `--review none`) names the
 * reachable work that already moved, so its owners can decide whether it needs rework.
 * One reader and one renderer serve every such command.
 */

import { readIssue, readIssueSnapshot, REVIEW_MAX_ISSUE_BYTES } from '../../file/storage.js';
import { stripControlCharacters } from '../../lib/format-utils.js';
import { dependentsAtRisk } from '../../lib/issue-dependency-graph.js';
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

const moved = (issue: Issue) => issue.status === 'in_progress' || issue.status === 'closed';

/**
 * Read the issues reachable through `blocks` edges from `startIds`.
 *
 * A `blocks` edge lives on its blocker, so the closure is discovered by reading each
 * reached record. Only the part the report can use is read: the walk continues past a
 * dependent only if it moved (started or finished), matching `dependentsAtRisk`.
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
  display: (internalId: string) => string,
  mode: ImpactMode,
): Promise<ImpactClosure> {
  const issues: Issue[] = [];
  const rows = new Map<string, AtRiskEntry>();
  const unreadable: string[] = [];
  const starts = new Set(startIds);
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
      if (moved(issue)) {
        rows.set(issue.id, {
          id: mode === 'required' ? display(issue.id) : displayOrInternal(display, issue.id),
          title: issue.title,
          status: issue.status,
        });
      }
      if (!starts.has(issue.id) && !moved(issue)) {
        continue;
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
 * at a bead with an outcome). Stops at a missing or unreadable record or a cycle,
 * which leaves the bead reading as not released: nothing to report.
 */
export async function loadDuplicateChains(
  dataSyncDir: string,
  issues: readonly Issue[],
  known: Map<string, Issue>,
): Promise<void> {
  for (const issue of issues) {
    let current: Issue | undefined = issue;
    while (current?.status === 'closed' && current.resolution === 'duplicate') {
      const next: string | null | undefined = current.duplicate_of;
      if (next == null || known.has(next)) {
        break;
      }
      try {
        current = await readIssue(dataSyncDir, next);
      } catch {
        break;
      }
      known.set(current.id, current);
    }
  }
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
