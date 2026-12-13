/**
 * DocCache - Path-ordered markdown document cache with lookup.
 *
 * Provides document lookups for the `tbd shortcut` command, supporting
 * both exact matching by filename and fuzzy matching against metadata.
 *
 * Also provides auto-sync functionality when docs are stale (per spec).
 *
 * See: docs/project/specs/active/plan-2026-01-22-doc-cache-abstraction.md
 * See: docs/project/specs/active/plan-2026-01-26-configurable-doc-cache-sync.md
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, basename, relative, isAbsolute, sep } from 'node:path';

import { readConfig, readLocalState, findTbdRoot } from './config.js';
import {
  displayDocSyncText,
  formatUnbundledDocsWarning,
  isDocsStale,
  syncDocsWithDefaults,
} from './doc-sync.js';
import { VERSION } from '../cli/lib/version.js';
import { TBD_DOCS_DIR } from '../lib/paths.js';
import { DOC_CACHE_SOURCE_SUFFIX, readDocSourceRecord } from './doc-cache-source.js';
import { estimateTokens } from '../lib/format-utils.js';
import { hasMarkdownFrontmatter, parseMarkdownMatter } from '../utils/gray-matter.js';

// =============================================================================
// Scoring Constants
// =============================================================================

/** Score for exact filename match (with or without .md extension) */
export const SCORE_EXACT_MATCH = 1.0;

/** Score when query is a prefix of the filename */
export const SCORE_PREFIX_MATCH = 0.9;

/** Score when filename contains all query words */
export const SCORE_CONTAINS_ALL = 0.8;

/** Base score for partial word matches (multiplied by matched/total ratio) */
export const SCORE_PARTIAL_BASE = 0.7;

/** Minimum score threshold to return a fuzzy match result */
export const SCORE_MIN_THRESHOLD = 0.5;

// =============================================================================
// Types
// =============================================================================

/**
 * Frontmatter fields used for shortcut documents.
 * These are the expected fields in YAML frontmatter for searchability.
 */
export interface DocFrontmatter {
  /** Display title for the shortcut */
  title?: string;
  /** Brief description for fuzzy matching and listing */
  description?: string;
  /** Category for filtering (e.g., planning, review, git) */
  category?: string;
  /** Optional categorization tags */
  tags?: string[];
  /** Optional sample user requests routed to this document */
  examples?: string[];
}

/**
 * A cached document loaded from the doc path.
 */
export interface CachedDoc {
  /** Full filesystem path to the document */
  path: string;
  /** Source verified for the loaded bytes. Null denotes unknown provenance. */
  cacheSource?: string | null;
  /** Filename without extension (used for lookups) */
  name: string;
  /** Parsed YAML frontmatter, if present */
  frontmatter?: DocFrontmatter;
  /** Full file content (including frontmatter for output) */
  content: string;
  /** Which directory in the path this doc came from */
  sourceDir: string;
  /** File size in bytes */
  sizeBytes: number;
  /** Estimated token count (based on ~3.5 chars/token) */
  approxTokens: number;
}

/**
 * A document match with relevance score.
 */
export interface DocMatch {
  /** The matched document */
  doc: CachedDoc;
  /** Match score: 1.0 = exact, lower = fuzzier */
  score: number;
}

// =============================================================================
// DocCache Class
// =============================================================================

/**
 * Options for loading the doc cache.
 */
export interface DocCacheLoadOptions {
  /** If true, suppress auto-sync output (default: false) */
  quiet?: boolean;
  /** If true, load the existing cache without refreshing it (default: false). */
  skipAutoSync?: boolean;
  /** Deliver diagnostics through the owning command's output mode. */
  onWarning?: (message: string) => void;
}

/**
 * Path-ordered markdown document cache.
 *
 * Loads all .md files from configured paths in order, with earlier paths
 * taking precedence (like shell $PATH). Supports exact lookup by filename
 * and fuzzy search across filename + frontmatter metadata.
 */
export class DocCache {
  /** Active docs (first occurrence of each name) */
  private docs: CachedDoc[] = [];

  /** All docs including shadowed ones */
  private allDocs: CachedDoc[] = [];

  /** Track names we've seen for shadow detection */
  private seenNames = new Set<string>();

  /** Whether the cache has been loaded */
  private loaded = false;

  /**
   * Create a new DocCache.
   *
   * @param paths - Ordered array of directory paths to search (relative to baseDir)
   * @param baseDir - Base directory for resolving relative paths (default: cwd)
   */
  constructor(
    private readonly paths: string[],
    private readonly baseDir: string = process.cwd(),
  ) {}

  /**
   * Load all documents from configured paths.
   *
   * Reads all .md files from each path in order. Documents with the same
   * name in later paths are shadowed (tracked but not returned by default).
   *
   * If auto-sync is enabled and docs are stale, triggers a sync first.
   *
   * @param options - Load options (quiet: suppress auto-sync output)
   */
  async load(options?: DocCacheLoadOptions): Promise<void> {
    if (this.loaded) {
      return;
    }

    // Preview and diagnostic callers need a strictly read-only cache load.
    if (!options?.skipAutoSync) {
      await this.checkAutoSync(options?.quiet ?? false, options?.onWarning);
    }

    for (const relativePath of this.paths) {
      const dirPath = join(this.baseDir, relativePath);
      await this.loadDirectory(dirPath, relativePath);
    }

    this.loaded = true;
  }

  /**
   * Check if docs are stale and auto-sync if needed.
   * Respects the quiet option - only silent when explicitly requested.
   *
   * Uses syncDocsWithDefaults() to ensure auto-sync also picks up new bundled
   * docs from tbd upgrades, not just existing config entries.
   *
   * @param quiet - If true, suppress sync output
   */
  private async checkAutoSync(
    quiet: boolean,
    onWarning?: (message: string) => void,
  ): Promise<void> {
    const warn = (message: string) => {
      if (!quiet) {
        if (onWarning) {
          onWarning(message);
        } else {
          console.error(`Warning: ${message}`);
        }
      }
    };
    try {
      // Find tbd root
      const tbdRoot = await findTbdRoot(this.baseDir);
      if (!tbdRoot) {
        return;
      }

      // Read config and state
      const config = await readConfig(tbdRoot);
      const state = await readLocalState(tbdRoot);

      // Check if auto-sync is enabled and docs are stale
      const autoSyncHours = config.settings?.doc_auto_sync_hours ?? 24;
      if (!isDocsStale(state.last_doc_sync_at, autoSyncHours)) {
        return;
      }

      const { unbundled, errors } = await syncDocsWithDefaults(tbdRoot);
      if (unbundled.length > 0) {
        warn(formatUnbundledDocsWarning(unbundled, VERSION));
      }
      for (const error of errors) {
        warn(
          `Doc sync error: ${displayDocSyncText(error.path)}: ${displayDocSyncText(error.error)}`,
        );
      }
    } catch (error) {
      // Refresh failures do not prevent reading existing docs, but remain visible.
      warn(`Doc sync error: ${displayDocSyncText((error as Error).message)}`);
    }
  }

  /**
   * Load documents from a single directory.
   */
  private async loadDirectory(dirPath: string, sourceDir: string): Promise<void> {
    let entries: string[];

    try {
      entries = await readdir(dirPath);
    } catch {
      // Directory doesn't exist or isn't readable - skip silently
      // This is expected when paths haven't been initialized yet
      return;
    }

    const cachePath = relative(join(this.baseDir, TBD_DOCS_DIR), dirPath);
    const hasSourceRecords =
      !isAbsolute(cachePath) &&
      cachePath !== '..' &&
      !cachePath.startsWith(`..${sep}`) &&
      entries.some((entry) => entry.endsWith(DOC_CACHE_SOURCE_SUFFIX));
    for (const entry of entries) {
      if (!entry.endsWith('.md')) {
        continue;
      }

      const filePath = join(dirPath, entry);
      const name = basename(entry, '.md');

      try {
        const content = await readFile(filePath, 'utf-8');
        const frontmatter = this.parseFrontmatterData(content);
        const sizeBytes = Buffer.byteLength(content, 'utf-8');
        const approxTokens = estimateTokens(content);
        const cacheSource = hasSourceRecords
          ? await readDocSourceRecord(filePath, content)
          : undefined;

        const doc: CachedDoc = {
          path: filePath,
          ...(cacheSource === undefined ? {} : { cacheSource }),
          name,
          frontmatter,
          content,
          sourceDir,
          sizeBytes,
          approxTokens,
        };

        // Track all docs
        this.allDocs.push(doc);

        // Only add to active docs if not shadowed
        if (!this.seenNames.has(name)) {
          this.docs.push(doc);
          this.seenNames.add(name);
        }
      } catch (error) {
        // Failed to read or parse file - skip with warning context
        console.warn(`Failed to load shortcut ${filePath}: ${(error as Error).message}`);
      }
    }
  }

  /**
   * Parse YAML frontmatter from content and return typed data.
   * Uses the centralized gray-matter boundary for consistent YAML parsing.
   */
  private parseFrontmatterData(content: string): DocFrontmatter | undefined {
    if (!hasMarkdownFrontmatter(content)) {
      return undefined;
    }

    try {
      const parsed = parseMarkdownMatter(content).data as Record<string, unknown>;
      const parsedExamples = Array.isArray(parsed.examples)
        ? parsed.examples
            .filter((e): e is string => typeof e === 'string')
            .map((e) => e.replace(/\s+/gu, ' ').trim())
            .filter((e) => e.length > 0)
        : undefined;
      return {
        title: typeof parsed.title === 'string' ? parsed.title : undefined,
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        category: typeof parsed.category === 'string' ? parsed.category : undefined,
        tags: Array.isArray(parsed.tags)
          ? parsed.tags.filter((t) => typeof t === 'string')
          : undefined,
        examples: parsedExamples && parsedExamples.length > 0 ? parsedExamples : undefined,
      };
    } catch {
      // Invalid YAML in frontmatter - return undefined
      return undefined;
    }
  }

  /**
   * Get a document by exact name match.
   *
   * @param name - Filename to match (with or without .md extension)
   * @returns Match with score SCORE_EXACT_MATCH, or null if not found
   */
  get(name: string): DocMatch | null {
    // Strip .md extension if present
    const lookupName = name.endsWith('.md') ? name.slice(0, -3) : name;

    const doc = this.docs.find((d) => d.name === lookupName);
    if (!doc) {
      return null;
    }

    return { doc, score: SCORE_EXACT_MATCH };
  }

  /**
   * Search for documents matching a query.
   *
   * Performs fuzzy matching against filename, title, and description.
   * Returns matches sorted by score descending.
   *
   * @param query - Search query string
   * @param limit - Maximum number of results (default: 10)
   * @returns Array of matches sorted by score descending
   */
  search(query: string, limit = 10): DocMatch[] {
    const matches: DocMatch[] = [];

    for (const doc of this.docs) {
      const score = this.calculateScore(doc, query);
      if (score >= SCORE_MIN_THRESHOLD) {
        matches.push({ doc, score });
      }
    }

    // Sort by score descending, then by name for stability
    matches.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.doc.name.localeCompare(b.doc.name);
    });

    return matches.slice(0, limit);
  }

  /**
   * Calculate relevance score for a document against a query.
   */
  private calculateScore(doc: CachedDoc, query: string): number {
    const queryLower = query.toLowerCase().trim();

    // Empty query matches nothing
    if (queryLower.length === 0) {
      return 0;
    }

    const nameLower = doc.name.toLowerCase();
    const titleLower = doc.frontmatter?.title?.toLowerCase() ?? '';
    const descLower = doc.frontmatter?.description?.toLowerCase() ?? '';
    const examplesLower = (doc.frontmatter?.examples ?? []).join(' ').toLowerCase();

    // Exact match on name
    if (nameLower === queryLower) {
      return SCORE_EXACT_MATCH;
    }

    // Prefix match on name
    if (nameLower.startsWith(queryLower)) {
      return SCORE_PREFIX_MATCH;
    }

    // Split query into words for multi-word matching
    const queryWords = queryLower.split(/\s+/).filter((w) => w.length > 0);
    const searchableText = `${nameLower} ${titleLower} ${descLower} ${examplesLower}`;

    // Check if all query words are contained
    const allWordsMatch = queryWords.every((word) => searchableText.includes(word));
    if (allWordsMatch && queryWords.length > 0) {
      return SCORE_CONTAINS_ALL;
    }

    // Partial match - count how many words match
    const matchedWords = queryWords.filter((word) => searchableText.includes(word));
    if (matchedWords.length > 0) {
      const ratio = matchedWords.length / queryWords.length;
      return SCORE_PARTIAL_BASE * ratio;
    }

    return 0;
  }

  /**
   * List all documents.
   *
   * @param includeAll - If true, include shadowed documents
   * @returns Array of cached documents
   */
  list(includeAll = false): CachedDoc[] {
    return includeAll ? this.allDocs : this.docs;
  }

  /**
   * Check if a document is shadowed by an earlier path.
   *
   * @param doc - Document to check
   * @returns True if this doc is shadowed (not the first with this name)
   */
  isShadowed(doc: CachedDoc): boolean {
    const firstDoc = this.docs.find((d) => d.name === doc.name);
    return firstDoc !== doc;
  }

  /**
   * Check if the cache has been loaded.
   */
  isLoaded(): boolean {
    return this.loaded;
  }
}

// =============================================================================
// Shortcut Directory Generation
// =============================================================================

/**
 * Marker comments for shortcut directory section in skill files.
 * Used for incremental updates without overwriting user content.
 */
const SHORTCUT_DIRECTORY_BEGIN = '<!-- BEGIN SHORTCUT DIRECTORY -->';
const SHORTCUT_DIRECTORY_END = '<!-- END SHORTCUT DIRECTORY -->';

/**
 * Ordered guideline groups for the generated directory.
 *
 * Grouping is inferred from the guideline name so new guidelines are placed
 * automatically. A guideline is assigned to the first group whose `match`
 * returns true, so the final catch-all group must stay last.
 *
 * Language-neutral groups match on exact names, never on a substring. A
 * substring match silently captures language-prefixed guidelines: an earlier
 * `n.includes('testing')` here put `rust-testing-rules` in the group whose note
 * tells agents to read every entry for any engineering work.
 */
interface GuidelineGroup {
  heading: string;
  note?: string;
  /**
   * `category` is the doc's declared frontmatter category. Prefer it over the name:
   * doc-categories.ts calls name inference retired, and a prefix test silently
   * misfiles a sibling whose name does not share the prefix.
   */
  match: (name: string, category?: string) => boolean;
}

/**
 * The always-load core: read before writing or reviewing any code.
 *
 * Membership is explicit rather than inferred from a `general-` filename prefix,
 * because "always load" is a context budget, not a naming convention. Everything
 * an agent reads here is attention it does not have for the repository's own
 * code, so a document earns a place only if it applies to essentially every
 * engineering task. Topic documents are routed instead, however general their
 * name — `general-testing-rules` and `general-tdd-guidelines` are cross-cutting.
 *
 * `guideline-budget.test.ts` asserts the size of what this set renders to.
 */
const ALWAYS_LOAD_NAMES = new Set(['general-eng-agent-principles']);

/** Language-neutral guidelines loaded when the work touches their topic. */
const CROSS_CUTTING_NAMES = new Set([
  'agent-model-tiers',
  'agent-policy-grants',
  'agent-run-operations-rules',
  'backward-compatibility-rules',
  'ci-and-gates-rules',
  'code-review-rules',
  'commit-conventions',
  'error-handling-rules',
  'file-locking-and-concurrency-guidelines',
  'filesystem-rules',
  'general-coding-rules',
  'general-comment-rules',
  'general-tdd-guidelines',
  'general-testing-rules',
  'golden-testing-guidelines',
  'release-engineering-rules',
  'release-notes-guidelines',
  'supply-chain-hardening',
]);

/**
 * Every guideline a group matches by exact name rather than by prefix.
 *
 * Exported so a test can assert each one is actually bundled. A name added to a
 * group without a matching document renders an empty heading in the generated
 * directory while every routing assertion still passes, which is how the
 * Cross-cutting group shipped empty. A test with its own copy of these names
 * cannot catch that, because the copy never gains the new name either.
 */
export const EXPLICITLY_GROUPED_GUIDELINES: readonly string[] = [
  ...ALWAYS_LOAD_NAMES,
  ...CROSS_CUTTING_NAMES,
];

/** The always-load core, exported so its rendered size can be measured in a test. */
export const ALWAYS_LOAD_GUIDELINES: readonly string[] = [...ALWAYS_LOAD_NAMES];

// Notes use semantic line breaks and flowmark's 88-column wrapping so generated
// Markdown stays formatter-stable, including the surrounding emphasis markers.
const GUIDELINE_GROUPS: GuidelineGroup[] = [
  {
    heading: 'General engineering',
    note: 'Read this core before writing or reviewing code.\nEverything else is routed by what the change touches.',
    match: (n) => ALWAYS_LOAD_NAMES.has(n),
  },
  {
    heading: 'Cross-cutting engineering topics',
    note: 'Select by the changed surface; do not load this whole group by default.',
    match: (n) => CROSS_CUTTING_NAMES.has(n),
  },
  {
    heading: 'TypeScript & JS ecosystem',
    note: 'Select the documents that match the TypeScript or JavaScript surface; do not load this\nwhole group by default.',
    match: (n) => n.startsWith('typescript-') || n.endsWith('monorepo-patterns'),
  },
  {
    heading: 'Python',
    note: 'Select the documents that match the Python surface; do not load this whole group by\ndefault.',
    match: (n) => n.startsWith('python-'),
  },
  {
    heading: 'Rust',
    note: 'Select the documents that match the Rust surface; do not load this whole group by\ndefault.',
    match: (n) => n.startsWith('rust-'),
  },
  {
    heading: 'Convex',
    note: 'Select the documents that match the Convex surface; do not load this whole group by\ndefault.',
    match: (n) => n.startsWith('convex-'),
  },
  {
    heading: 'Desktop app frameworks',
    note: 'Select the document for the framework in use; do not load this whole group by default.',
    // Matched on the declared category, not the name. `electron-`, `electrobun-`, and
    // `tauri-` share no prefix, which is exactly how two of the three used to land in
    // the catch-all while the third was filed under TypeScript.
    match: (_n, category) => category === 'desktop',
  },
  {
    // Catch-all, must stay last.
    heading: 'Docs, process & tooling',
    match: () => true,
  },
];

/**
 * Heading of the group a guideline is filed under.
 *
 * Exported so group assignment is directly testable: the generated directory is
 * the only other place this logic surfaces, and a misfiled guideline there is
 * easy to miss.
 */
export function guidelineGroupFor(name: string, category?: string): string {
  const group = GUIDELINE_GROUPS.find((g) => g.match(name, category));
  // The catch-all matches everything, so this fallback is unreachable in practice.
  return group?.heading ?? GUIDELINE_GROUPS[GUIDELINE_GROUPS.length - 1]!.heading;
}

/** Remove only the directory rows that this client cannot reconstruct. */
export function withoutUnavailableDocRows(directory: string, unavailable: Set<string>): string {
  const unavailableRow = (line: string): boolean => {
    const row = /^\| ([^|]+) \|/u.exec(line);
    return row?.[1] !== undefined && unavailable.has(row[1]);
  };
  for (const { heading, note } of GUIDELINE_GROUPS) {
    const header = `\n\n### ${heading}\n\n${note ? `*${note}*\n\n` : ''}| Name | Description |\n| --- | --- |\n`;
    const start = directory.indexOf(header);
    if (start < 0) {
      continue;
    }
    const rowsStart = start + header.length;
    const end = directory.indexOf('\n\n', rowsStart);
    if (end >= 0 && directory.slice(rowsStart, end).split('\n').every(unavailableRow)) {
      directory = directory.slice(0, start) + directory.slice(end);
    }
  }
  return directory
    .split('\n')
    .filter((line) => !unavailableRow(line))
    .join('\n');
}

/**
 * Remove all pre-rendered `<!-- BEGIN SHORTCUT DIRECTORY --> ... <!-- END SHORTCUT DIRECTORY -->`
 * blocks from a skill document so live setup/prime callers can splice in the repository's
 * current directory without duplicating it.
 */
export function stripShortcutDirectory(content: string): string {
  const normalized = content.replace(/\r\n?/gu, '\n');
  const hadTrailingNewline = normalized.endsWith('\n');
  let current = normalized;
  let stripped = false;
  for (;;) {
    const start = current.indexOf(SHORTCUT_DIRECTORY_BEGIN);
    if (start < 0) {
      break;
    }
    const endMarker = current.indexOf(SHORTCUT_DIRECTORY_END, start);
    if (endMarker < 0) {
      break;
    }
    stripped = true;
    const before = current.slice(0, start).trimEnd();
    const after = current.slice(endMarker + SHORTCUT_DIRECTORY_END.length).trimStart();
    if (!before) {
      current = after;
    } else if (!after) {
      current = before;
    } else {
      current = `${before}\n\n${after}`;
    }
  }
  if (stripped && hadTrailingNewline && current.length > 0 && !current.endsWith('\n')) {
    return `${current}\n`;
  }
  return current;
}

/**
 * Extract an embedded shortcut directory block if present, or null otherwise.
 */
export function extractShortcutDirectory(content: string): string | null {
  const normalized = content.replace(/\r\n?/gu, '\n');
  const start = normalized.indexOf(SHORTCUT_DIRECTORY_BEGIN);
  if (start < 0) {
    return null;
  }
  const endMarker = normalized.indexOf(SHORTCUT_DIRECTORY_END, start);
  if (endMarker < 0) {
    return null;
  }
  return normalized.slice(start, endMarker + SHORTCUT_DIRECTORY_END.length);
}

/**
 * Build table rows from docs (shared helper for shortcuts and guidelines).
 * When a doc declares `examples` in frontmatter, appends them cleanly inside the
 * Description cell so natural-language requests stay unified with the directory.
 */
function buildTableRows(docs: CachedDoc[], skipNames: string[] = []): string[] {
  const sortedDocs = [...docs].sort((a, b) => a.name.localeCompare(b.name));
  const rows: string[] = [];

  for (const doc of sortedDocs) {
    if (skipNames.includes(doc.name)) {
      continue;
    }

    const name = doc.name;
    const description = (doc.frontmatter?.description ?? '').replace(/\s+/gu, ' ').trim();
    const examples = (doc.frontmatter?.examples ?? [])
      .map((ex) => ex.replace(/\s+/gu, ' ').trim())
      .filter((ex) => ex.length > 0);
    const examplesSuffix =
      examples.length > 0 ? `e.g., ${examples.map((ex) => `“${ex}”`).join(', ')}` : '';
    let cell = description;
    if (examplesSuffix) {
      cell = cell ? `${cell} (${examplesSuffix})` : examplesSuffix;
    }
    const escapedCell = cell.replace(/\|/g, '\\|');

    rows.push(`| ${name} | ${escapedCell} |`);
  }

  return rows;
}

/**
 * Generate a formatted markdown directory of shortcuts and guidelines.
 *
 * The output includes:
 * 1. Marker comments for incremental updates
 * 2. Available Shortcuts section with name and description
 * 3. Available Guidelines section, grouped by area (General engineering first, then
 *    language/framework groups), with name and description (if provided)
 *
 * @param shortcuts - Array of shortcut CachedDoc objects
 * @param guidelines - Optional array of guideline CachedDoc objects
 * @returns Formatted markdown string with shortcuts and guidelines directory
 *
 * @example
 * const directory = generateShortcutDirectory(shortcutDocs, guidelineDocs);
 * // Returns:
 * // <!-- BEGIN SHORTCUT DIRECTORY -->
 * // ## Available Shortcuts
 * // | Name | Description |
 * // | --- | --- |
 * // | code-review-and-commit | Run pre-commit checks, review changes, and commit code |
 * // ...
 * // ## Available Guidelines
 * // ### General engineering
 * // | Name | Description |
 * // | --- | --- |
 * // | error-handling-rules | Rules for handling errors... |
 * // ...
 * // ### TypeScript & JS ecosystem
 * // | typescript-rules | TypeScript coding rules and best practices |
 * // ...
 * // <!-- END SHORTCUT DIRECTORY -->
 */
export function generateShortcutDirectory(
  shortcuts: CachedDoc[],
  guidelines: CachedDoc[] = [],
): string {
  const lines: string[] = [SHORTCUT_DIRECTORY_BEGIN];

  // Shortcuts section
  const shortcutRows = buildTableRows(shortcuts, [
    'skill-baseline',
    'skill-brief',
    'skill-minimal',
    'shortcut-explanation',
  ]);

  lines.push('## Available Shortcuts');
  lines.push('');
  lines.push('Run `tbd shortcut <name>` to use any of these shortcuts:');
  lines.push('');

  if (shortcutRows.length === 0) {
    lines.push('No shortcuts available. Create shortcuts in `.tbd/docs/shortcuts/standard/`.');
  } else {
    lines.push('| Name | Description |');
    lines.push('| --- | --- |');
    lines.push(...shortcutRows);
  }

  // Guidelines section (if provided), organized into groups.
  if (guidelines.length > 0) {
    // Assign each guideline to the first group it matches (catch-all is last).
    const grouped = GUIDELINE_GROUPS.map((group) => ({ group, docs: [] as CachedDoc[] }));
    const catchAll = grouped[grouped.length - 1];
    for (const doc of guidelines) {
      const heading = guidelineGroupFor(doc.name, doc.frontmatter?.category);
      const entry = grouped.find((g) => g.group.heading === heading) ?? catchAll;
      entry?.docs.push(doc);
    }

    if (grouped.some((g) => g.docs.length > 0)) {
      lines.push('');
      lines.push('## Available Guidelines');
      lines.push('');
      lines.push('Run `tbd guidelines <name>` to apply any of these guidelines.');
      lines.push('Load the **General engineering** core, then only guidelines matching the task.');

      for (const { group, docs } of grouped) {
        const rows = buildTableRows(docs);
        if (rows.length === 0) {
          continue;
        }

        lines.push('');
        lines.push(`### ${group.heading}`);
        if (group.note) {
          lines.push('');
          lines.push(`*${group.note}*`);
        }
        lines.push('');
        lines.push('| Name | Description |');
        lines.push('| --- | --- |');
        lines.push(...rows);
      }
    }
  }

  lines.push('');
  lines.push(SHORTCUT_DIRECTORY_END);

  return lines.join('\n');
}
