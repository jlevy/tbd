/**
 * The impact report for a write that blocks dependents again.
 *
 * A bead that was closed or pending review released the work it blocks, and that work
 * may have proceeded on its outcome. Any write that returns such a bead to blocking
 * (`tbd review reject`, `tbd reopen`, `tbd update --status open`, `--review none`) names
 * the reachable work that already moved, so its owners can decide whether it needs
 * rework. One reader and one renderer serve every such command.
 */

import { readIssueSnapshot, REVIEW_MAX_ISSUE_BYTES } from '../../file/storage.js';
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

/** The records reachable from the beads being written, with their rows prepared. */
export interface ImpactClosure {
  issues: Issue[];
  /** Display rows for every started or finished member, keyed by internal id. */
  rows: Map<string, AtRiskEntry>;
}

/**
 * Read the issues reachable through `blocks` edges from `startIds`.
 *
 * A `blocks` edge lives on its blocker, so the closure is discovered by reading each
 * reached record. Only that closure is read, never the whole repository. Records in
 * `known` are used as given. Every referenced record must be readable: a report computed
 * from a partial graph would silently omit work, so an unreadable record fails the
 * command before any selected bead is written. Rows are formatted here for the same
 * reason: a damaged ID mapping must fail before publishing, so repair and retry still
 * performs the original transition.
 */
export async function readImpactClosure(
  dataSyncDir: string,
  startIds: readonly string[],
  known: ReadonlyMap<string, Issue>,
  display: (internalId: string) => string,
): Promise<ImpactClosure> {
  const issues: Issue[] = [];
  const rows = new Map<string, AtRiskEntry>();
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
      const result = read[index]!;
      if (result.status === 'rejected') {
        const reason =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        throw new ValidationError(
          `Cannot compute review impact from an incomplete issue snapshot: ${batch[index]}: ${stripControlCharacters(reason.replace(/\s+/gu, ' '))}`,
        );
      }
      const issue = result.value;
      issues.push({ ...issue });
      if (issue.status === 'in_progress' || issue.status === 'closed') {
        rows.set(issue.id, { id: display(issue.id), title: issue.title, status: issue.status });
      }
      for (const dependency of issue.dependencies) {
        if (dependency.type === 'blocks' && !visited.has(dependency.target)) {
          visited.add(dependency.target);
          queue.push(dependency.target);
        }
      }
    }
  }
  return { issues, rows };
}

/** The started or finished dependents of `reblockedIds`, as display rows. */
export function atRiskEntries(
  closure: ImpactClosure,
  reblockedIds: Iterable<string>,
): AtRiskEntry[] {
  return dependentsAtRisk(closure.issues, reblockedIds).map((issue) => closure.rows.get(issue.id)!);
}

/** Warn on stderr and list each at-risk dependent; silent when there are none. */
export function renderAtRisk(
  output: OutputManager,
  atRisk: readonly AtRiskEntry[],
  outcome: string,
): void {
  if (atRisk.length === 0 || output.isQuiet()) {
    return;
  }
  output.warn(`${atRisk.length} dependent(s) already moved on the ${outcome}; check them:`);
  for (const entry of atRisk) {
    console.log(
      `  ${entry.id}  ${entry.status}  ${stripControlCharacters(entry.title.replace(/\s+/gu, ' '))}`,
    );
  }
}
