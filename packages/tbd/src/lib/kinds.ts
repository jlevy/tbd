/**
 * The bead kinds tbd knows, in display order.
 *
 * Kind is open-valued from format f09: a bead may carry any nonempty kind, preserved as
 * written. This registry lists the kinds tbd knows, gives them their display order, and
 * is what the CLI validates a typed `--type` against, so a typo cannot mint a kind.
 *
 * The only place the kind list is spelled out. The schema enum, stats, CLI help, the web
 * board's query validation, and the browser's type chooser all derive from it, so adding
 * a kind is one edit here and no surface can drift from the others.
 *
 * Kind is a classifier, not a behavior switch. Behavior keys on fields and structure:
 * status, hold, resolution, `blocks` edges, parents, and `spec_path` work the same for
 * every kind. Where a kind does need to change behavior, the design is a trait table read
 * by trait name, added beside this list together with its first consumer, never
 * `kind === '…'` checks scattered through the code. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 *
 * Deliberately free of runtime imports: the browser bundle reads this module too.
 */

/** Every kind tbd accepts, in the order surfaces display them. */
export const KNOWN_KINDS = ['bug', 'feature', 'task', 'epic', 'chore', 'decision'] as const;

export type KnownKind = (typeof KNOWN_KINDS)[number];

const KNOWN_KIND_SET: ReadonlySet<string> = new Set(KNOWN_KINDS);

/** Whether a string names a registered kind. */
export function isKnownKind(value: string): value is KnownKind {
  return KNOWN_KIND_SET.has(value);
}

/**
 * The few booleans kind-specific behavior may read, by trait name and never by kind name.
 * An unknown kind takes the default row, so a label from a newer client behaves like a
 * task here.
 */
export interface KindTraits {
  /** Open, unblocked beads of this kind appear in `tbd ready`. */
  ready: boolean;
  /**
   * Releasing dependents requires a nonblank `answer` with a matching `approval`
   * (`blockerReleases`), and a CLI release transition refuses without an answer.
   */
  answerable: boolean;
}

const DEFAULT_TRAITS: KindTraits = { ready: true, answerable: false };

const KIND_TRAITS: Partial<Record<KnownKind, KindTraits>> = {
  // A decision's deliverable is an answer, which someone decides rather than picks up
  // as work; its dependents wait for an approved answer.
  decision: { ready: false, answerable: true },
};

/** The traits of a kind, known or not. */
export function traitsFor(kind: string): KindTraits {
  return (isKnownKind(kind) ? KIND_TRAITS[kind] : undefined) ?? DEFAULT_TRAITS;
}

/** The kinds as a comma-separated list, for help text and error messages. */
export const KNOWN_KINDS_TEXT = KNOWN_KINDS.join(', ');

/**
 * Every known kind in registry order, then any other kind in `present`, alphabetically.
 * Known kinds always appear so a chooser or table keeps a stable shape; others appear
 * only where data carries them.
 */
export function kindsInDisplayOrder(present: Iterable<string>): string[] {
  const others = new Set<string>();
  for (const kind of present) {
    if (!KNOWN_KIND_SET.has(kind)) {
      others.add(kind);
    }
  }
  return [...KNOWN_KINDS, ...[...others].sort()];
}
