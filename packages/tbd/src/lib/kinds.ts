/**
 * The bead kinds tbd knows, in display order.
 *
 * This is the one place the kind list is spelled out. The schema enum, stats, the CLI
 * help, the web board's query validation, and the browser's type chooser all derive from
 * it, so adding a kind is one edit here rather than a hunt through every surface that
 * once kept its own copy (and, in `tbd list --help`, had already drifted).
 *
 * Kind is a classifier, not a behavior switch. Behavior keys on fields and structure:
 * status, hold, resolution, `blocks` edges, parents, and `spec_path` work the same for
 * every kind. Where a kind does need to change behavior, the plan is a trait table read
 * by trait name, added beside this list together with its first consumer, never
 * `kind === '…'` checks scattered through the code. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 *
 * Deliberately free of runtime imports: the browser bundle reads this module too.
 */

/** Every kind tbd accepts, in the order surfaces display them. */
export const KNOWN_KINDS = ['bug', 'feature', 'task', 'epic', 'chore'] as const;

export type KnownKind = (typeof KNOWN_KINDS)[number];

const KNOWN_KIND_SET: ReadonlySet<string> = new Set(KNOWN_KINDS);

/** Whether a string names a registered kind. */
export function isKnownKind(value: string): value is KnownKind {
  return KNOWN_KIND_SET.has(value);
}

/** The kinds as a comma-separated list, for help text and error messages. */
export const KNOWN_KINDS_TEXT = KNOWN_KINDS.join(', ');
