/** Pure browser-state orchestration. Owns no DOM and no global EventSource/fetch. */

import { truncateMiddle } from '../lib/truncate.js';

export type IssueStatusView = 'open' | 'in_progress' | 'blocked' | 'deferred' | 'closed';
/** Any nonempty kind; the registry orders the known ones (lib/kinds.ts). */
export type IssueKindView = string;
export type ObservationPhaseView = 'starting' | 'watching' | 'error' | 'stopped';
export type ObservationModeView = 'native+reconcile' | 'native' | 'reconcile' | 'unavailable';
export type BoardSortKeyView =
  | 'id'
  | 'priority'
  | 'status'
  | 'kind'
  | 'title'
  | 'updated'
  | 'labels';
export type BoardSortDirectionView = 'asc' | 'desc';

export interface BoardSortView {
  key: BoardSortKeyView;
  direction: BoardSortDirectionView;
}

export interface BoardControls {
  search: string;
  /** Presentation-only search used to discover labels beyond the bounded facet menu. */
  labelSearch: string;
  status: '' | 'any' | IssueStatusView;
  /** A kind to keep, or the empty string for any kind. */
  kind: IssueKindView;
  priority: '' | '0' | '1' | '2' | '3' | '4';
  labels: string[];
  spec: string;
  sorts: BoardSortView[];
  ready: boolean;
  /** Keep only beads pending review (`tbd list --review pending`). */
  review: boolean;
  pretty: boolean;
}

export interface BoardRowView {
  id: string;
  internalId: string;
  parentId: string | null;
  title: string;
  status: IssueStatusView;
  kind: IssueKindView;
  priority: number;
  labels: string[];
  spec_path: string | null;
  assignee: string | null;
  ready: boolean;
  updated_at: string;
  prefix: string;
  /** A decision's answer, shown after its title; null otherwise. */
  answer: string | null;
}

export type AgeTierView = 'sec' | 'min' | 'hr' | 'day' | 'wk' | 'old';

export interface RelativeAgeView {
  exact: string;
  label: string;
  tier: AgeTierView;
}

export interface LabelFacetView {
  label: string;
  count: number;
}

export interface ValueFacetView<T extends string | number> {
  value: T;
  count: number;
}

export interface FieldChangeView {
  field: string;
  before: unknown;
  after: unknown;
  hunks?: {
    lines: { type: 'context' | 'add' | 'remove'; text: string }[];
  }[];
}

export interface IssueChangeView {
  id: string;
  title: string;
  change: 'created' | 'updated' | 'deleted';
  fields: FieldChangeView[];
}

export interface IssueStatsView {
  total: number;
  active: number;
  closed: number;
  /** Beads with `review: pending`: outcomes awaiting sign-off. Always active. */
  pendingReview: number;
  byStatus: Record<IssueStatusView, number>;
  byKindActive: Record<IssueKindView, number>;
  byKindClosed: Record<IssueKindView, number>;
  byPriorityActive: Record<string, number>;
  byPriorityClosed: Record<string, number>;
}

export interface RepoStatusView {
  tbdVersion: string;
  gitBranch: string | null;
  syncBranch: string;
  remote: string;
  displayPrefix: string;
  worktreePath: string | null;
  worktreeHealthy: boolean | null;
  worktreeStatus: string | null;
  workspaces: string[];
}

export interface ObservationStateView {
  observerId: string;
  stateVersion: number;
  repoDir: string;
  syncBranch: string;
  remote: string;
  localTip: string | null;
  totalBeads: number;
  stats: IssueStatsView | null;
  repoStatus: RepoStatusView | null;
  latestChanges: IssueChangeView[];
  latestChangeTotal: number;
  latestChangesTruncated: boolean;
  changeDataVersion: number;
  dataVersion: number;
  movedIds: string[];
  removedIds: string[];
  observationPhase: ObservationPhaseView;
  observationMode: ObservationModeView;
  observationError: string | null;
  updateCount: number;
  refreshedAt: string;
  log: { at: string; level: 'info' | 'update' | 'error'; message: string }[];
}

export interface BoardResponse {
  command: string;
  commandExact: boolean;
  filtersExact: boolean;
  search: string;
  total: number;
  matched: number;
  closedHidden: number;
  statusFacets: ValueFacetView<IssueStatusView>[];
  kindFacets: ValueFacetView<IssueKindView>[];
  priorityFacets: ValueFacetView<number>[];
  labelFacets: LabelFacetView[];
  /** Honest description of browser-only ordering omitted from the equivalent CLI command. */
  orderingCaveat: string | null;
  rows: BoardRowView[];
  truncated: number;
  state: ObservationStateView;
}

export interface BeadBodyView {
  id: string;
  title?: string;
  answer?: string | null;
  description?: string | null;
  notes?: string | null;
  spec_path?: string | null;
  assignee?: string | null;
  parent?: string | null;
  dependencies?: { type: string; target: string }[];
  due_date?: string | null;
  deferred_until?: string | null;
  close_reason?: string | null;
  created_at?: string;
  updated_at?: string;
  version?: number;
  [key: string]: unknown;
}

export type BodyCacheEntry =
  | { kind: 'loaded'; body: BeadBodyView }
  | { kind: 'error'; error: string };

export interface Transport {
  fetchJson(url: string, signal?: AbortSignal): Promise<unknown>;
  openEvents(
    url: string,
    onState: (state: unknown) => void,
    lastEventId?: string,
  ): { close(): void };
}

export interface ClientStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ClientView {
  board: BoardResponse | null;
  watch: ObservationStateView | null;
  controls: BoardControls;
  expanded: ReadonlySet<string>;
  bodies: ReadonlyMap<string, BodyCacheEntry>;
  inFlightBodies: ReadonlySet<string>;
  flashIds: ReadonlySet<string>;
  ghostRows: readonly BoardRowView[];
  boardError: string | null;
}

export interface ClientStore {
  start(): Promise<void>;
  stop(): void;
  refresh(): Promise<void>;
  getView(): ClientView;
  setControls(controls: BoardControls): Promise<void>;
  toggle(id: string): void;
  setExpanded(ids: Iterable<string>): void;
  clearGhostRows(): void;
  acknowledgeDataMotion(): void;
}

export interface ClientStoreOptions {
  storage?: ClientStorage;
  resumeStorageKey?: string;
  initialControls?: Partial<BoardControls>;
}

export const DEFAULT_BOARD_SORTS: readonly BoardSortView[] = [
  { key: 'updated', direction: 'desc' },
  { key: 'priority', direction: 'asc' },
];

const DEFAULT_CONTROLS: BoardControls = {
  search: '',
  labelSearch: '',
  status: '',
  kind: '',
  priority: '',
  labels: [],
  spec: '',
  sorts: [...DEFAULT_BOARD_SORTS],
  ready: false,
  review: false,
  pretty: true,
};
const DEFAULT_RESUME_KEY = 'tbd.web.lastEventId';
export const MAX_BODY_REQUEST_CONCURRENCY = 8;
/** Bounds each table paint while still keeping every served row reachable. */
export const BOARD_PAGE_SIZE = 5_000;
/** Bounds detail DOM, requests, and retained long-form content. */
export const MAX_EXPANDED_ROWS = 100;
/** Keeps recently collapsed details warm without retaining a whole large project. */
export const MAX_BODY_CACHE_ENTRIES = 200;
/** Data-motion context is useful, but a mass deletion must not bypass DOM paging. */
export const MAX_GHOST_ROWS = 100;
/** Maximum visible characters for each scalar side of an expanded local field delta. */
export const DELTA_VALUE_PREVIEW_CHARS = 80;

/** Keep a focused search draft authoritative until its debounced control update lands. */
export function labelSearchValueForRender(
  currentValue: string,
  storedValue: string,
  searchOwnsFocus: boolean,
): string {
  return searchOwnsFocus ? currentValue : storedValue;
}

/** Home/End edit a focused search query; elsewhere they navigate the label menu. */
export function preserveLabelSearchEditingKey(key: string, searchOwnsFocus: boolean): boolean {
  return searchOwnsFocus && (key === 'Home' || key === 'End');
}

export interface BoardPageView {
  rows: readonly BoardRowView[];
  /** Zero-based page index after invalid and out-of-range input is clamped. */
  pageIndex: number;
  pageCount: number;
  /** Zero-based inclusive offset into the complete response. */
  start: number;
  /** Zero-based exclusive offset into the complete response. */
  end: number;
  total: number;
}

const MINUTE_MS = 60 * 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

/**
 * Format one ISO timestamp using tbd's compact "ago" vocabulary and MetaBrowser's
 * deterministic minute/hour/day/week/month/year boundaries.
 */
export function formatRelativeAge(timestamp: string, nowMs = Date.now()): RelativeAgeView | null {
  const date = new Date(timestamp);
  const timestampMs = date.getTime();
  if (!Number.isFinite(timestampMs)) {
    return null;
  }

  const ageMs = Math.max(0, nowMs - timestampMs);
  let tier: AgeTierView;
  if (ageMs < MINUTE_MS) {
    tier = 'sec';
  } else if (ageMs < HOUR_MS) {
    tier = 'min';
  } else if (ageMs < DAY_MS) {
    tier = 'hr';
  } else if (ageMs < WEEK_MS) {
    tier = 'day';
  } else if (ageMs < MONTH_MS) {
    tier = 'wk';
  } else {
    tier = 'old';
  }

  const steps: readonly [suffix: string, milliseconds: number][] = [
    ['y', YEAR_MS],
    ['mo', MONTH_MS],
    ['w', WEEK_MS],
    ['d', DAY_MS],
    ['h', HOUR_MS],
    ['m', MINUTE_MS],
  ];
  let label = 'just now';
  for (const [suffix, milliseconds] of steps) {
    if (ageMs >= milliseconds) {
      // Floor keeps the label inside the same threshold bucket as its color tier:
      // 59m stays 59m until the formatter switches both label and tier to 1h.
      label = `${Math.floor(ageMs / milliseconds)}${suffix} ago`;
      break;
    }
  }
  return { exact: date.toISOString(), label, tier };
}

/** Select one bounded browser-render window from a complete board response. */
export function paginateBoardRows(
  rows: readonly BoardRowView[],
  requestedPageIndex: number,
): BoardPageView {
  const total = rows.length;
  const pageCount = Math.ceil(total / BOARD_PAGE_SIZE);
  const validPageIndex =
    Number.isSafeInteger(requestedPageIndex) && requestedPageIndex >= 0 ? requestedPageIndex : 0;
  const pageIndex = Math.min(validPageIndex, Math.max(0, pageCount - 1));
  const start = pageIndex * BOARD_PAGE_SIZE;
  const end = Math.min(start + BOARD_PAGE_SIZE, total);
  return { rows: rows.slice(start, end), pageIndex, pageCount, start, end, total };
}

/** Format a bounded, middle-ellipsized field-delta preview without losing copy data. */
export function formatDeltaValue(value: unknown): { full: string; preview: string } {
  const full = JSON.stringify(value) ?? 'undefined';
  return { full, preview: truncateMiddle(full, DELTA_VALUE_PREVIEW_CHARS) };
}

/** One workmap group: every row whose labels carry exactly one value under the prefix. */
export interface WorkmapGroupView {
  value: string;
  rows: BoardRowView[];
}

/**
 * The workmap projection of one board response: rows grouped by the value each bead's
 * labels state under a caller-chosen label prefix.
 */
export interface WorkmapProjectionView {
  prefix: string;
  /** Groups ordered by size (largest first), then value. */
  groups: WorkmapGroupView[];
  /** Rows stating two or more distinct values: a data error surfaced, never picked from. */
  conflicted: { row: BoardRowView; values: string[] }[];
  /** Rows stating no value under the prefix: a visible gap, never a guess. */
  ungrouped: BoardRowView[];
}

/**
 * Label prefixes present on a board, counted by bead.
 *
 * A prefix is everything up to and including a label's first `:` (so `cat:caching`
 * offers `cat:`). tbd assigns no meaning to any particular prefix. Which prefixes
 * exist, and what they mean, is entirely the user's own labeling convention; this
 * only reports what the data states so a viewer can offer the choices.
 */
export function detectLabelPrefixes(rows: readonly BoardRowView[]): ValueFacetView<string>[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const seen = new Set<string>();
    for (const label of row.labels) {
      const colon = label.indexOf(':');
      // A leading colon has an empty prefix and a trailing colon an empty value;
      // neither states a usable prefix:value pair.
      if (colon <= 0 || colon === label.length - 1) {
        continue;
      }
      seen.add(label.slice(0, colon + 1));
    }
    for (const prefix of seen) {
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Text order as the server compares it (`compareText` in `cli/web/board.ts`). */
function compareBoardText(left: string, right: string): number {
  const normalizedLeft = left.normalize('NFKC').toLocaleLowerCase('en-US');
  const normalizedRight = right.normalize('NFKC').toLocaleLowerCase('en-US');
  if (normalizedLeft !== normalizedRight) {
    return normalizedLeft < normalizedRight ? -1 : 1;
  }
  const exactLeft = left.normalize('NFKC');
  const exactRight = right.normalize('NFKC');
  return exactLeft < exactRight ? -1 : exactLeft > exactRight ? 1 : 0;
}

/** A row with its costly sort keys, computed once per sort rather than per comparison. */
interface DecoratedBoardRow {
  row: BoardRowView;
  /** The sorted labels joined by NUL, the server's labels key; empty unless sorted on. */
  labels: string;
  /** `updated_at` parsed to milliseconds; NaN when it does not parse or is not sorted on. */
  updatedMs: number;
}

function compareDecoratedRows(
  left: DecoratedBoardRow,
  right: DecoratedBoardRow,
  sorts: readonly BoardSortView[],
): number {
  for (const sort of sorts) {
    let compared: number;
    switch (sort.key) {
      case 'priority':
        compared = left.row.priority - right.row.priority;
        break;
      case 'updated':
        // As the server: numeric when both parse, else text order of the raw values.
        compared =
          Number.isFinite(left.updatedMs) && Number.isFinite(right.updatedMs)
            ? left.updatedMs - right.updatedMs
            : compareBoardText(left.row.updated_at, right.row.updated_at);
        break;
      case 'labels':
        compared = compareBoardText(left.labels, right.labels);
        break;
      case 'id':
        compared = compareBoardText(left.row.id, right.row.id);
        break;
      case 'status':
        compared = compareBoardText(left.row.status, right.row.status);
        break;
      case 'kind':
        compared = compareBoardText(left.row.kind, right.row.kind);
        break;
      case 'title':
        compared = compareBoardText(left.row.title, right.row.title);
        break;
      default: {
        const exhaustive: never = sort.key;
        throw new Error(`Unhandled board sort key: ${String(exhaustive)}`);
      }
    }
    if (compared !== 0) {
      return sort.direction === 'asc' ? compared : -compared;
    }
  }
  return compareBoardText(left.row.id, right.row.id);
}

/**
 * Order rows by a sort stack exactly as the server orders a flat board
 * (`compareIssuesByColumns` in `cli/web/board.ts`), ending with the display ID. A
 * differential test in `web-board.test.ts` holds the two to the same order.
 *
 * The keys that cost work, the sorted label set and the parsed timestamp, are computed
 * once per row before sorting (decorate, sort, undecorate) rather than in every
 * comparison, which a sort makes about n log n times.
 */
export function sortBoardRows(
  rows: readonly BoardRowView[],
  sorts: readonly BoardSortView[],
): BoardRowView[] {
  const byLabels = sorts.some((sort) => sort.key === 'labels');
  const byUpdated = sorts.some((sort) => sort.key === 'updated');
  return rows
    .map(
      (row): DecoratedBoardRow => ({
        row,
        labels: byLabels ? [...row.labels].sort(compareBoardText).join('\u0000') : '',
        updatedMs: byUpdated ? Date.parse(row.updated_at) : Number.NaN,
      }),
    )
    .sort((left, right) => compareDecoratedRows(left, right, sorts))
    .map((decorated) => decorated.row);
}

/**
 * Group board rows by the value their labels state under `prefix`.
 *
 * Exactly one distinct value places the row in that value's group. Two or more is a
 * conflict, reported as such rather than resolved by any tie-break, because the label
 * convention this projects (one value per bead under a grouping prefix) is the user's,
 * and only they can say which label is wrong. No value leaves the row ungrouped and
 * visible.
 *
 * With `sorts`, the cards in every bucket follow that stack: the rows are sorted once
 * with `sortBoardRows` before they are bucketed. The page passes it when Pretty is on,
 * because the served order is then a tree walk in which a child follows its parent, and
 * a card shows no tree. With `null` the served order stands: with Pretty off it already
 * is the sorted order.
 */
export function projectWorkmap(
  rows: readonly BoardRowView[],
  prefix: string,
  sorts: readonly BoardSortView[] | null,
): WorkmapProjectionView {
  const projection: WorkmapProjectionView = { prefix, groups: [], conflicted: [], ungrouped: [] };
  // Bucketing keeps the input order, so one sort up front orders every bucket.
  const ordered = sorts !== null && sorts.length > 0 ? sortBoardRows(rows, sorts) : rows;
  if (isBlankGroupPrefix(prefix)) {
    projection.ungrouped = [...ordered];
    return projection;
  }
  const byValue = new Map<string, BoardRowView[]>();
  for (const row of ordered) {
    const values = [
      ...new Set(
        row.labels
          .filter((label) => label.startsWith(prefix) && label.length > prefix.length)
          .map((label) => label.slice(prefix.length)),
      ),
    ];
    if (values.length === 0) {
      projection.ungrouped.push(row);
    } else if (values.length > 1) {
      projection.conflicted.push({ row, values: values.sort() });
    } else {
      const value = values[0]!;
      const bucket = byValue.get(value);
      if (bucket === undefined) {
        byValue.set(value, [row]);
      } else {
        bucket.push(row);
      }
    }
  }
  projection.groups = [...byValue.entries()]
    .map(([value, groupRows]) => ({ value, rows: groupRows }))
    .sort((a, b) => b.rows.length - a.rows.length || a.value.localeCompare(b.value));
  return projection;
}

/** The renderings of one board response the page offers; switching changes no request. */
export type BoardViewModeView = 'list' | 'workmap';
export const BOARD_VIEW_MODES: readonly BoardViewModeView[] = ['list', 'workmap'];
/** Page-address parameters; `tbd web --view` and `--group-prefix` write the same ones. */
export const BOARD_VIEW_PARAM = 'view';
export const WORKMAP_GROUP_PARAM = 'group';

/** A board view choice as the page address and the stored preferences carry it. */
export interface BoardViewChoiceView {
  view: BoardViewModeView;
  /** The chosen workmap grouping prefix; empty when none was chosen. */
  group: string;
}

/** A page load's starting choice, and where its grouping came from. */
export interface ResolvedBoardViewChoice extends BoardViewChoiceView {
  /**
   * True when the grouping came from stored preferences rather than the address. Storage
   * is per origin, which every repository served on the same port shares, so the page
   * keeps such a grouping only if the served rows state it.
   */
  groupFromStorage: boolean;
}

/** Raw stored preferences; either may be missing or hold a stale, invalid value. */
export interface StoredBoardViewChoice {
  view: string | null;
  group: string | null;
}

/**
 * Whether a grouping prefix states nothing to group by. The one definition the
 * projection, the page window, the page, and the address all apply, so a blank value
 * from any source means "no grouping chosen" everywhere.
 */
export function isBlankGroupPrefix(prefix: string): boolean {
  return prefix.trim() === '';
}

function knownBoardViewMode(value: string | null): BoardViewModeView | null {
  return BOARD_VIEW_MODES.find((mode) => mode === value) ?? null;
}

/**
 * Resolve the board view a page load starts in. An explicit address wins over the stored
 * preference, so an opened or shared link shows what it names; an absent, blank, or
 * unknown value falls through to storage, then to the list with no chosen grouping.
 */
export function resolveBoardViewChoice(
  search: string,
  stored: StoredBoardViewChoice,
): ResolvedBoardViewChoice {
  const query = new URLSearchParams(search);
  const usable = (value: string | null): value is string =>
    value !== null && !isBlankGroupPrefix(value);
  const addressGroup = query.get(WORKMAP_GROUP_PARAM);
  const view =
    knownBoardViewMode(query.get(BOARD_VIEW_PARAM)) ?? knownBoardViewMode(stored.view) ?? 'list';
  if (usable(addressGroup)) {
    return { view, group: addressGroup, groupFromStorage: false };
  }
  if (usable(stored.group)) {
    return { view, group: stored.group, groupFromStorage: true };
  }
  return { view, group: '', groupFromStorage: false };
}

/**
 * The page query string (`location.search` form) that states `choice`, keeping every
 * unrelated parameter. The page writes it after each in-page view or grouping choice, so
 * reloading, copying, or sharing the address reproduces that choice.
 */
export function boardViewSearch(search: string, choice: BoardViewChoiceView): string {
  const query = new URLSearchParams(search);
  query.set(BOARD_VIEW_PARAM, choice.view);
  if (isBlankGroupPrefix(choice.group)) {
    query.delete(WORKMAP_GROUP_PARAM);
  } else {
    query.set(WORKMAP_GROUP_PARAM, choice.group);
  }
  return `?${query.toString()}`;
}

/** Which bucket of a workmap projection a section shows. */
export type WorkmapSectionKindView = 'group' | 'conflicting' | 'ungrouped';

/** One card of a workmap page. */
export interface WorkmapCardView {
  row: BoardRowView;
  /** The literal labels a conflicting row states under the prefix; null otherwise. */
  conflictLabels: string[] | null;
}

/** One bucket's cards within a workmap page window. */
export interface WorkmapSectionView {
  /** Stable identity across renders: `group:<value>`, `conflicting`, or `ungrouped`. */
  key: string;
  kind: WorkmapSectionKindView;
  /** The group value; empty for the conflicting and ungrouped buckets. */
  value: string;
  /** Every row in the bucket, including rows that fall on other pages. */
  total: number;
  cards: WorkmapCardView[];
}

/** One bounded workmap paint window, in the list's page geometry. */
export interface WorkmapPageView extends Omit<BoardPageView, 'rows'> {
  sections: WorkmapSectionView[];
}

/**
 * Select one bounded paint window of a workmap: the list's page window
 * (`paginateBoardRows`) applied to the projection's reading order (groups, then
 * conflicts, then ungrouped rows), so the workmap never mounts more cards than the list
 * mounts rows and every served row stays reachable. A bucket split across pages keeps
 * its full total. With no prefix there is nothing to group by, so the window is empty.
 */
export function paginateWorkmap(
  projection: WorkmapProjectionView,
  requestedPageIndex: number,
): WorkmapPageView {
  const buckets: WorkmapSectionView[] = [];
  if (!isBlankGroupPrefix(projection.prefix)) {
    for (const group of projection.groups) {
      buckets.push({
        key: `group:${group.value}`,
        kind: 'group',
        value: group.value,
        total: group.rows.length,
        cards: group.rows.map((row) => ({ row, conflictLabels: null })),
      });
    }
    if (projection.conflicted.length > 0) {
      buckets.push({
        key: 'conflicting',
        kind: 'conflicting',
        value: '',
        total: projection.conflicted.length,
        cards: projection.conflicted.map(({ row, values }) => ({
          row,
          conflictLabels: values.map((value) => projection.prefix + value),
        })),
      });
    }
    if (projection.ungrouped.length > 0) {
      buckets.push({
        key: 'ungrouped',
        kind: 'ungrouped',
        value: '',
        total: projection.ungrouped.length,
        cards: projection.ungrouped.map((row) => ({ row, conflictLabels: null })),
      });
    }
  }
  const page = paginateBoardRows(
    buckets.flatMap((bucket) => bucket.cards.map((card) => card.row)),
    requestedPageIndex,
  );
  const sections: WorkmapSectionView[] = [];
  let offset = 0;
  for (const bucket of buckets) {
    const from = Math.max(page.start, offset);
    const to = Math.min(page.end, offset + bucket.total);
    if (from < to) {
      sections.push({ ...bucket, cards: bucket.cards.slice(from - offset, to - offset) });
    }
    offset += bucket.total;
  }
  return {
    sections,
    pageIndex: page.pageIndex,
    pageCount: page.pageCount,
    start: page.start,
    end: page.end,
    total: page.total,
  };
}

/**
 * Everything a collapsed workmap card displays. A refreshed board delivers new row
 * objects for unchanged beads; equal signatures let a render keep the mounted card.
 */
export function workmapCardSignature(card: WorkmapCardView): string {
  const { row } = card;
  return JSON.stringify([row.id, row.status, row.priority, row.title, card.conflictLabels]);
}

/**
 * Plan a keyed reorder. `currentIndices[i]` is the current position of the node wanted at
 * position `i`, or -1 for a node not mounted yet. The returned positions form the longest
 * run already in order, so leaving them in place and moving only the rest reorders with
 * the fewest moves: one card that travels costs one move in either direction.
 */
export function keyedOrderKeepers(currentIndices: readonly number[]): Set<number> {
  // Patience sorting: tails[k] ends the best increasing run of length k + 1, and
  // previous[] links each position to its predecessor in that run.
  const tails: number[] = [];
  const previous = new Array<number>(currentIndices.length).fill(-1);
  for (let position = 0; position < currentIndices.length; position += 1) {
    const value = currentIndices[position]!;
    if (value < 0) {
      continue;
    }
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (currentIndices[tails[middle]!]! < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous[position] = low > 0 ? tails[low - 1]! : -1;
    tails[low] = position;
  }
  const keep = new Set<number>();
  for (let position = tails.at(-1) ?? -1; position >= 0; position = previous[position]!) {
    keep.add(position);
  }
  return keep;
}

/**
 * A section's visible count: the bucket total, or the shown share of a split bucket.
 * When the server served only part of the match (`truncated`), every total counts
 * served rows only and the unserved rows may belong to any bucket, so it is marked as a
 * lower bound (`5000 of 5950+`).
 */
export function workmapSectionCount(section: WorkmapSectionView, truncated: boolean): string {
  const total = `${section.total}${truncated ? '+' : ''}`;
  return section.cards.length === section.total ? total : `${section.cards.length} of ${total}`;
}

/**
 * The sentence both views show when the board response stops at the server's row cap;
 * empty when every matching row was served.
 */
export function servedRowLimitNotice(board: Pick<BoardResponse, 'rows' | 'truncated'>): string {
  return board.truncated === 0
    ? ''
    : `Server returned the first ${board.rows.length} of ${board.truncated} rows; narrow the query to reach the remainder.`;
}

const DEFAULT_SORT_DIRECTIONS: Readonly<Record<BoardSortKeyView, BoardSortDirectionView>> = {
  id: 'asc',
  priority: 'asc',
  status: 'asc',
  kind: 'asc',
  title: 'asc',
  updated: 'desc',
  labels: 'asc',
};

/** The unsent sort stack is the exact `tbd list` default: priority ascending. */
export function resolvedBoardSorts(sorts: readonly BoardSortView[]): readonly BoardSortView[] {
  return sorts.length === 0 ? [{ key: 'priority', direction: 'asc' }] : sorts;
}

/** Promote a column to primary; toggle it in place and retain at most one tie-breaker. */
export function promoteBoardSort(
  sorts: readonly BoardSortView[],
  key: BoardSortKeyView,
): BoardSortView[] {
  const current = resolvedBoardSorts(sorts);
  const existing = current.find((sort) => sort.key === key);
  const direction =
    current[0]?.key === key
      ? current[0].direction === 'asc'
        ? 'desc'
        : 'asc'
      : (existing?.direction ?? DEFAULT_SORT_DIRECTIONS[key]);
  return [{ key, direction }, ...current.filter((sort) => sort.key !== key)].slice(0, 2);
}

export function isDefaultBoardSort(sorts: readonly BoardSortView[]): boolean {
  return (
    sorts.length === DEFAULT_BOARD_SORTS.length &&
    sorts.every(
      (sort, index) =>
        sort.key === DEFAULT_BOARD_SORTS[index]?.key &&
        sort.direction === DEFAULT_BOARD_SORTS[index]?.direction,
    )
  );
}

interface BodyRequest {
  id: string;
  token: number;
  generation: number;
  controller: AbortController;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asObservationState(value: unknown): ObservationStateView {
  if (
    !isRecord(value) ||
    typeof value.observerId !== 'string' ||
    typeof value.stateVersion !== 'number' ||
    typeof value.dataVersion !== 'number' ||
    !Array.isArray(value.movedIds) ||
    !Array.isArray(value.removedIds) ||
    typeof value.observationPhase !== 'string'
  ) {
    throw new Error('Server returned an invalid local-observer state');
  }
  return value as unknown as ObservationStateView;
}

function asBoardResponse(value: unknown): BoardResponse {
  if (
    !isRecord(value) ||
    !Array.isArray(value.rows) ||
    !Array.isArray(value.statusFacets) ||
    !Array.isArray(value.kindFacets) ||
    !Array.isArray(value.priorityFacets) ||
    !Array.isArray(value.labelFacets) ||
    !('state' in value)
  ) {
    throw new Error('Server returned an invalid board response');
  }
  asObservationState(value.state);
  return value as unknown as BoardResponse;
}

function asBeadBody(value: unknown): BeadBodyView {
  if (!isRecord(value) || typeof value.id !== 'string') {
    throw new Error('Server returned an invalid bead body');
  }
  return value as BeadBodyView;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Query parameter order is stable so deduplication and tests see one canonical URL. */
export function buildQueryString(controls: BoardControls): string {
  const params = new URLSearchParams();
  if (controls.search.trim() !== '') {
    params.set('q', controls.search.trim());
  }
  if (controls.labelSearch.trim() !== '') {
    params.set('labelq', controls.labelSearch.trim());
  }
  if (controls.status !== '' && controls.status !== 'any') {
    params.set('status', controls.status);
  }
  if (controls.kind !== '') {
    params.set('type', controls.kind);
  }
  if (controls.priority !== '') {
    params.set('priority', controls.priority);
  }
  if (controls.spec.trim() !== '') {
    params.set('spec', controls.spec.trim());
  }
  for (const label of controls.labels.filter(Boolean)) {
    params.append('label', label);
  }
  for (const sort of controls.sorts) {
    params.append('order', `${sort.key}:${sort.direction}`);
  }
  if (controls.status === 'any') {
    params.set('all', '1');
  }
  if (controls.ready) {
    params.set('ready', '1');
  }
  if (controls.review) {
    params.set('review', 'pending');
  }
  if (controls.pretty) {
    params.set('pretty', '1');
  }
  return params.toString();
}

export function caveatsFor(board: BoardResponse): string[] {
  const caveats: string[] = [];
  if (!board.filtersExact) {
    caveats.push('filters or ordering with no exact CLI equivalent apply');
  }
  if (board.orderingCaveat !== null) {
    caveats.push(board.orderingCaveat);
  }
  if (board.search !== '') {
    caveats.push(`text search "${board.search}" applies`);
  }
  if (board.truncated > 0) {
    caveats.push(`only the first ${board.rows.length} of ${board.truncated} rows are shown`);
  }
  return caveats;
}

export function deltasValid(watch: ObservationStateView): boolean {
  return watch.latestChanges.length > 0 && watch.changeDataVersion === watch.dataVersion;
}

export function phaseLabel(watch: ObservationStateView): { label: string; help: string } {
  const updates = `${watch.updateCount} local graph update${watch.updateCount === 1 ? '' : 's'} observed since this viewer started.`;
  switch (watch.observationPhase) {
    case 'starting':
      return { label: 'starting', help: `Starting the local bead observer. ${updates}` };
    case 'watching':
      return {
        label: 'watching',
        help: `${
          watch.observationMode === 'native+reconcile'
            ? 'Watching the local data-sync worktree with native events and one-second reconciliation. Run tbd sync to exchange remote changes.'
            : watch.observationMode === 'native'
              ? `Watching the local data-sync worktree with native events. ${watch.observationError ?? ''}`.trim()
              : `Watching local metadata once per second. ${watch.observationError ?? ''}`.trim()
        } ${updates}`,
      };
    case 'error':
      return {
        label: 'error',
        help: `${watch.observationError ?? 'Local observation failed; reconciliation will retry.'} ${updates}`,
      };
    case 'stopped':
      return { label: 'stopped', help: `The viewer is shutting down. ${updates}` };
  }
}

class Store implements ClientStore {
  private board: BoardResponse | null = null;
  private watch: ObservationStateView | null = null;
  private controls: BoardControls;
  private readonly expanded = new Set<string>();
  private readonly bodies = new Map<string, BodyCacheEntry>();
  private readonly bodyRequests = new Map<string, BodyRequest>();
  private bodyQueue: BodyRequest[] = [];
  private readonly flashIds = new Set<string>();
  private ghostRows: BoardRowView[] = [];
  private boardError: string | null = null;
  private eventHandle: { close(): void } | null = null;
  private refreshRequested = false;
  private refreshRunner: Promise<void> | null = null;
  private boardRequestController: AbortController | null = null;
  private bodyGeneration = 0;
  private bodyToken = 0;
  private activeBodyFetches = 0;
  private reconcileExpandedAfterRefresh = false;
  private started = false;
  private stopped = false;
  private readonly storage: ClientStorage | undefined;
  private readonly resumeStorageKey: string;

  constructor(
    private readonly transport: Transport,
    private readonly onRender: () => void,
    options: ClientStoreOptions,
  ) {
    this.controls = {
      ...DEFAULT_CONTROLS,
      ...options.initialControls,
      labels: [...(options.initialControls?.labels ?? DEFAULT_CONTROLS.labels)],
      sorts: [...(options.initialControls?.sorts ?? DEFAULT_CONTROLS.sorts)],
    };
    this.storage = options.storage;
    this.resumeStorageKey = options.resumeStorageKey ?? DEFAULT_RESUME_KEY;
  }

  async start(): Promise<void> {
    if (this.started) {
      await this.refresh();
      return;
    }
    this.started = true;
    let lastEventId: string | undefined;
    try {
      lastEventId = this.storage?.getItem(this.resumeStorageKey) ?? undefined;
    } catch {
      // Storage is optional; a blocked private-mode store cannot block the board.
    }
    try {
      this.eventHandle = this.transport.openEvents(
        '/api/events',
        (next) => {
          this.receiveState(next);
        },
        lastEventId,
      );
    } catch (error) {
      this.boardError = `Live updates unavailable: ${errorMessage(error)}`;
      this.emit();
    }
    await this.refresh();
  }

  stop(): void {
    this.stopped = true;
    this.boardRequestController?.abort();
    this.boardRequestController = null;
    this.abortBodyRequests();
    this.eventHandle?.close();
    this.eventHandle = null;
  }

  refresh(): Promise<void> {
    if (this.stopped) {
      return Promise.resolve();
    }
    this.refreshRequested = true;
    if (this.refreshRunner === null) {
      const runner = this.runRefreshLoop().finally(() => {
        if (this.refreshRunner === runner) {
          this.refreshRunner = null;
        }
        if (this.refreshRequested && !this.stopped) {
          void this.refresh();
        }
      });
      this.refreshRunner = runner;
    }
    return this.refreshRunner;
  }

  getView(): ClientView {
    return {
      board: this.board,
      watch: this.watch,
      controls: this.controls,
      expanded: this.expanded,
      bodies: this.bodies,
      inFlightBodies: new Set(this.bodyRequests.keys()),
      flashIds: this.flashIds,
      ghostRows: this.ghostRows,
      boardError: this.boardError,
    };
  }

  async setControls(controls: BoardControls): Promise<void> {
    this.controls = { ...controls, labels: [...controls.labels], sorts: [...controls.sorts] };
    this.boardRequestController?.abort();
    await this.refresh();
  }

  toggle(id: string): void {
    if (this.expanded.has(id)) {
      this.expanded.delete(id);
      this.pruneBodyQueue();
    } else {
      if (this.expanded.size >= MAX_EXPANDED_ROWS) {
        const oldest = this.expanded.values().next().value;
        if (oldest !== undefined) {
          this.expanded.delete(oldest);
          this.pruneBodyQueue();
        }
      }
      this.expanded.add(id);
      const cached = this.bodies.get(id);
      this.loadBody(id, cached?.kind === 'error');
    }
    this.emit();
  }

  setExpanded(ids: Iterable<string>): void {
    const next = new Set<string>();
    for (const id of ids) {
      if (next.size >= MAX_EXPANDED_ROWS) {
        break;
      }
      next.add(id);
    }
    this.expanded.clear();
    for (const id of next) {
      this.expanded.add(id);
      const cached = this.bodies.get(id);
      this.loadBody(id, cached?.kind === 'error');
    }
    this.pruneBodyQueue();
    this.emit();
  }

  clearGhostRows(): void {
    if (this.ghostRows.length === 0) {
      return;
    }
    this.ghostRows = [];
    this.emit();
  }

  acknowledgeDataMotion(): void {
    this.flashIds.clear();
  }

  private async runRefreshLoop(): Promise<void> {
    while (this.refreshRequested && !this.stopped) {
      this.refreshRequested = false;
      const query = buildQueryString(this.controls);
      let next: BoardResponse;
      const controller = new AbortController();
      this.boardRequestController = controller;
      try {
        next = asBoardResponse(
          await this.transport.fetchJson(`/api/board?${query}`, controller.signal),
        );
      } catch (error) {
        if (
          !this.stopped &&
          !controller.signal.aborted &&
          !this.refreshRequested &&
          query === buildQueryString(this.controls)
        ) {
          this.boardError = errorMessage(error);
          this.emit();
        }
        continue;
      } finally {
        if (this.boardRequestController === controller) {
          this.boardRequestController = null;
        }
      }
      if (this.stopped || this.refreshRequested || query !== buildQueryString(this.controls)) {
        continue;
      }
      const reconcileExpanded = this.reconcileExpandedAfterRefresh;
      if (reconcileExpanded) {
        this.reconcileExpandedRows(this.board?.rows ?? [], next.rows);
        this.reconcileExpandedAfterRefresh = false;
      }
      this.board = next;
      this.boardError = null;
      const currentWatch = this.watch;
      if (
        currentWatch?.observerId !== next.state.observerId ||
        (next.state.stateVersion >= currentWatch.stateVersion &&
          next.state.dataVersion >= currentWatch.dataVersion)
      ) {
        this.watch = next.state;
      }
      if (reconcileExpanded) {
        for (const id of this.expanded) {
          this.loadBody(id, true);
        }
      }
      this.emit();
    }
  }

  private receiveState(value: unknown): void {
    if (this.stopped) {
      return;
    }
    let next: ObservationStateView;
    try {
      next = asObservationState(value);
    } catch (error) {
      this.boardError = errorMessage(error);
      this.emit();
      return;
    }
    const sameObserver = this.watch !== null && next.observerId === this.watch.observerId;
    if (
      sameObserver &&
      this.watch !== null &&
      (next.stateVersion < this.watch.stateVersion ||
        next.dataVersion < this.watch.dataVersion ||
        (next.stateVersion === this.watch.stateVersion &&
          next.dataVersion === this.watch.dataVersion))
    ) {
      return;
    }

    const dataMoved =
      this.watch === null
        ? next.dataVersion > 0
        : !sameObserver || next.dataVersion > this.watch.dataVersion;
    const previousRows = dataMoved ? (this.board?.rows ?? []) : [];
    this.watch = next;
    this.persistResumeTip(next.localTip);
    if (!dataMoved) {
      this.emit();
      return;
    }

    this.flashIds.clear();
    for (const id of next.movedIds) {
      this.flashIds.add(id);
    }
    const removed = new Set(next.removedIds);
    this.ghostRows = [];
    for (const row of previousRows) {
      if (removed.has(row.id)) {
        this.ghostRows.push(row);
        if (this.ghostRows.length >= MAX_GHOST_ROWS) {
          break;
        }
      }
    }
    this.bodyGeneration += 1;
    this.abortBodyRequests();
    this.bodies.clear();
    this.reconcileExpandedAfterRefresh = true;
    this.pruneBodyQueue();
    this.boardRequestController?.abort();
    void this.refresh();
    this.emit();
  }

  private reconcileExpandedRows(
    previousRows: readonly BoardRowView[],
    nextRows: readonly BoardRowView[],
  ): void {
    const previousInternalIds = new Map(previousRows.map((row) => [row.id, row.internalId]));
    const nextIdsByInternalId = new Map(nextRows.map((row) => [row.internalId, row.id]));
    const nextIds = new Set(nextRows.map((row) => row.id));
    const reconciled = new Set<string>();
    for (const id of this.expanded) {
      const internalId = previousInternalIds.get(id);
      const nextId =
        internalId === undefined
          ? nextIds.has(id)
            ? id
            : undefined
          : nextIdsByInternalId.get(internalId);
      if (nextId !== undefined) {
        reconciled.add(nextId);
      }
    }
    this.expanded.clear();
    for (const id of reconciled) {
      this.expanded.add(id);
    }
    this.pruneBodyQueue();
  }

  private loadBody(id: string, force: boolean): void {
    const current = this.bodyRequests.get(id);
    if (current?.generation === this.bodyGeneration && !current.controller.signal.aborted) {
      return;
    }
    if (!force && this.bodies.has(id)) {
      return;
    }

    const generation = this.bodyGeneration;
    const token = ++this.bodyToken;
    const request = { id, token, generation, controller: new AbortController() };
    this.bodyRequests.set(id, request);
    this.bodyQueue.push(request);
    this.drainBodyQueue();
  }

  private drainBodyQueue(): void {
    while (
      !this.stopped &&
      this.activeBodyFetches < MAX_BODY_REQUEST_CONCURRENCY &&
      this.bodyQueue.length > 0
    ) {
      const request = this.bodyQueue.shift();
      if (request === undefined || !this.bodyRequestIsCurrent(request)) {
        continue;
      }
      this.activeBodyFetches += 1;
      this.fetchBody(request);
    }
  }

  private fetchBody(request: BodyRequest): void {
    const { id, token, generation } = request;
    const url = `/api/bead?${new URLSearchParams({ id }).toString()}`;
    void this.transport
      .fetchJson(url, request.controller.signal)
      .then((value) => {
        if (this.bodyRequestIsCurrent(request)) {
          this.cacheBody(id, { kind: 'loaded', body: asBeadBody(value) });
        }
      })
      .catch((error: unknown) => {
        // Generation and token checks apply to failures too. A slow pre-update rejection
        // must not overwrite a newer successful body (PR #207 discussion_r3755544745).
        if (this.bodyRequestIsCurrent(request)) {
          this.cacheBody(id, { kind: 'error', error: errorMessage(error) });
        }
      })
      .finally(() => {
        this.activeBodyFetches -= 1;
        const active = this.bodyRequests.get(id);
        if (active?.token === token) {
          this.bodyRequests.delete(id);
          if (generation === this.bodyGeneration) {
            this.emit();
          }
        }
        this.drainBodyQueue();
      });
  }

  private cacheBody(id: string, entry: BodyCacheEntry): void {
    this.bodies.delete(id);
    this.bodies.set(id, entry);
    while (this.bodies.size > MAX_BODY_CACHE_ENTRIES) {
      let evicted = false;
      for (const cachedId of this.bodies.keys()) {
        if (!this.expanded.has(cachedId)) {
          this.bodies.delete(cachedId);
          evicted = true;
          break;
        }
      }
      if (!evicted) {
        return;
      }
    }
  }

  private bodyRequestIsCurrent(request: BodyRequest): boolean {
    const active = this.bodyRequests.get(request.id);
    return (
      !this.stopped &&
      request.generation === this.bodyGeneration &&
      !request.controller.signal.aborted &&
      active?.token === request.token &&
      active.generation === request.generation
    );
  }

  private pruneBodyQueue(): void {
    this.bodyQueue = this.bodyQueue.filter((request) => {
      if (this.expanded.has(request.id) && this.bodyRequestIsCurrent(request)) {
        return true;
      }
      const active = this.bodyRequests.get(request.id);
      if (active?.token === request.token) {
        this.bodyRequests.delete(request.id);
      }
      return false;
    });
    for (const request of this.bodyRequests.values()) {
      if (!this.expanded.has(request.id)) {
        request.controller.abort();
      }
    }
  }

  private abortBodyRequests(): void {
    for (const request of this.bodyRequests.values()) {
      request.controller.abort();
    }
  }

  private persistResumeTip(tip: string | null): void {
    if (tip === null || this.storage === undefined) {
      return;
    }
    try {
      this.storage.setItem(this.resumeStorageKey, tip);
    } catch {
      // Storage is best-effort; native EventSource still resumes within this page load.
    }
  }

  private emit(): void {
    if (!this.stopped) {
      this.onRender();
    }
  }
}

export function createClientStore(
  transport: Transport,
  onRender: () => void,
  options: ClientStoreOptions = {},
): ClientStore {
  return new Store(transport, onRender, options);
}
