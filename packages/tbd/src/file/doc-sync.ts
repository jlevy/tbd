/**
 * DocSync - Sync documentation files from configured sources.
 *
 * Syncs docs from internal bundled sources and external URLs to .tbd/docs/.
 *
 * See: docs/project/specs/active/plan-2026-01-26-configurable-doc-cache-sync.md
 */

import { readdir, readFile, rm, access, lstat, realpath, stat } from 'node:fs/promises';
import { dirname, join, isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { STATE_FILE, TBD_DOCS_DIR } from '../lib/paths.js';
import { fetchWithGhFallback, gitDocRefToRawUrl } from './github-fetch.js';
import { tryParseDocRef } from '../docref/index.js';
import { gitSafeEnv } from '../lib/git-env.js';
import { stripControlCharacters } from '../lib/format-utils.js';
import { readConfig, updateLocalState } from './config.js';
import {
  assertRealDirectories,
  ensureRealDirectories,
  readBoundedRegularFileBytes,
  writeRegularFileAtomically,
} from './bounded-file.js';
import { assertSafeManagedArtifactTarget } from '../cli/lib/managed-artifact.js';
import { removeDocSourceRecord, verifyDocSource } from './doc-cache-source.js';

/** One portable, cache-relative identity for configuration, retention and writes. */
export function normalizeDocCachePath(path: string): string {
  const parts = path.split('/');
  if (
    isAbsolute(path) ||
    /^[a-z]:/iu.test(path) ||
    path.includes('\\') ||
    path.includes('\0') ||
    parts.includes('..') ||
    (process.platform === 'win32' &&
      parts.some((part) => part !== '.' && (part.includes(':') || /[. ]$/u.test(part))))
  ) {
    throw new Error(`Invalid doc cache destination: ${path}`);
  }
  const normalized = parts.filter((part) => part !== '' && part !== '.').join('/');
  if (!normalized) {
    throw new Error(`Invalid doc cache destination: ${path}`);
  }
  return normalized;
}

// =============================================================================
// Types
// =============================================================================

/**
 * A parsed document source.
 */
export interface DocSource {
  /** Source type: internal bundled, in-repo local file, or external URL */
  type: 'internal' | 'local' | 'url';
  /** The source location - a relative path or full URL */
  location: string;
}

/** One group of config entries sharing a source root (git repo+ref, etc.). */
export interface SourceGroup {
  /** Group key: 'internal', 'local', a git 'host:owner/repo@ref', or a URL origin. */
  key: string;
  /** Parsed git source shared by the group, when it is a git group. */
  gitSource?: { host: 'github' | 'gitlab'; owner: string; repo: string; ref?: string };
  /** [destPath, sourceStr] config entries in the group. */
  entries: [string, string][];
}

/**
 * Group docs_cache.files entries by source root: one group per git repo+ref
 * (so failures isolate per source and revisions are captured once), with
 * internal, local, and ad-hoc URL entries in origin-keyed groups.
 */
export function groupSourceEntries(config: Record<string, string>): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const [destPath, sourceStr] of Object.entries(config)) {
    let key = 'url';
    let gitSource: SourceGroup['gitSource'];
    if (sourceStr.startsWith('internal:')) {
      key = 'internal';
    } else {
      const parsed = tryParseDocRef(sourceStr);
      if (parsed?.kind === 'git') {
        key = `${parsed.host}:${parsed.owner}/${parsed.repo}@${parsed.ref ?? 'main'}`;
        gitSource = {
          host: parsed.host,
          owner: parsed.owner,
          repo: parsed.repo,
          ref: parsed.ref,
        };
      } else if (parsed?.kind === 'local') {
        key = 'local';
      } else {
        try {
          key = new URL(sourceStr).origin;
        } catch {
          key = 'url';
        }
      }
    }
    let group = groups.get(key);
    if (!group) {
      group = { key, gitSource, entries: [] };
      groups.set(key, group);
    }
    group.entries.push([destPath, sourceStr]);
  }
  return [...groups.values()];
}

/**
 * Capture the current revision of a git source's ref (one ls-remote per
 * group), for provenance. Best-effort: offline or missing git returns null.
 */
async function captureGitRevision(
  src: NonNullable<SourceGroup['gitSource']>,
): Promise<string | null> {
  const repoUrl =
    src.host === 'gitlab'
      ? `https://gitlab.com/${src.owner}/${src.repo}.git`
      : `https://github.com/${src.owner}/${src.repo}.git`;
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const out = await promisify(execFile)('git', ['ls-remote', repoUrl, src.ref ?? 'HEAD'], {
      timeout: 10_000,
      env: gitSafeEnv(),
    });
    const sha = out.stdout.split('\t')[0]?.trim();
    return sha && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/**
 * Result of a sync operation.
 */
export interface SyncResult {
  /** Captured git revisions per source group key (provenance; best-effort). */
  sourceRevisions: Record<string, string>;
  /** Paths of newly downloaded/copied docs */
  added: string[];
  /** Paths of updated docs (content changed) */
  updated: string[];
  /** Paths of removed docs (no longer in config) */
  removed: string[];
  /** Errors encountered during sync */
  errors: { path: string; error: string }[];
  /** Whether the sync was successful overall */
  success: boolean;
}

/**
 * Options for doc sync operations.
 */
export interface DocSyncOptions {
  /** If true, don't actually write/delete files (dry run) */
  dryRun?: boolean;
  /** If true, suppress normal output (only report errors) */
  silent?: boolean;
  /** Keep existing cache entries at these paths without refreshing them. */
  retain?: readonly string[];
}

// =============================================================================
// Constants
// =============================================================================

/** Prefix for internal bundled doc sources */
const INTERNAL_SOURCE_PREFIX = 'internal:';

// =============================================================================
// DocSync Class
// =============================================================================

/**
 * Syncs documentation files from configured sources.
 *
 * Supports:
 * - Internal bundled docs (using internal: prefix)
 * - External URLs (raw.githubusercontent.com, etc.)
 */
export class DocSync {
  private readonly docsDir: string;

  /**
   * Create a new DocSync instance.
   *
   * @param tbdRoot - The tbd project root directory (parent of .tbd/)
   * @param config - The doc_cache configuration mapping dest paths to sources
   */
  constructor(
    private readonly tbdRoot: string,
    private readonly config: Record<string, string>,
  ) {
    this.docsDir = join(tbdRoot, TBD_DOCS_DIR);
  }

  /**
   * Parse a source string into a DocSource.
   *
   * @example
   * parseSource('internal:shortcuts/standard/code-review-and-commit.md')
   * // => { type: 'internal', location: 'shortcuts/standard/code-review-and-commit.md' }
   *
   * @example
   * parseSource('https://raw.githubusercontent.com/org/repo/main/file.md')
   * // => { type: 'url', location: 'https://...' }
   */
  parseSource(source: string): DocSource {
    if (source.startsWith(INTERNAL_SOURCE_PREFIX)) {
      return {
        type: 'internal',
        location: source.slice(INTERNAL_SOURCE_PREFIX.length),
      };
    }

    // Git docrefs (github:o/r@ref//path, gitlab:...) fetch via the host's
    // raw-content endpoint; the canonical docref is what config stores.
    const parsed = tryParseDocRef(source);
    if (parsed?.kind === 'git') {
      return { type: 'url', location: gitDocRefToRawUrl(parsed) };
    }
    if (parsed?.kind === 'local') {
      return { type: 'local', location: parsed.path };
    }

    // Anything else is treated as a URL
    return {
      type: 'url',
      location: source,
    };
  }

  /**
   * Fetch content from a source.
   *
   * @throws If the source cannot be fetched
   */
  async fetchContent(source: DocSource): Promise<string> {
    if (source.type === 'internal') {
      return this.fetchInternalContent(source.location);
    }
    if (source.type === 'local') {
      // Local docref: read from the repo, relative to the tbd root.
      return await readFile(join(this.tbdRoot, source.location), 'utf-8');
    }
    return this.fetchUrlContent(source.location);
  }

  /**
   * Fetch content from an internal bundled doc.
   */
  private async fetchInternalContent(location: string): Promise<string> {
    const path = await resolveInternalDoc(location);
    if (path) {
      return Buffer.from(await readBoundedRegularFileBytes(path, Number.MAX_SAFE_INTEGER)).toString(
        'utf8',
      );
    }

    throw new Error(`Internal doc not found: ${location}`);
  }

  /**
   * Fetch content from a URL (with gh CLI fallback on 403).
   */
  private async fetchUrlContent(url: string): Promise<string> {
    const { content } = await fetchWithGhFallback(url);
    return content;
  }

  /**
   * Get the current state of the docs directory.
   * Returns a set of relative paths that exist in .tbd/docs/.
   */
  async getCurrentState(): Promise<Set<string>> {
    const paths = new Set<string>();
    try {
      await assertRealDirectories(this.tbdRoot, ['.tbd', 'docs']);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return paths;
      }
      throw error;
    }

    await this.scanDirectory(this.docsDir, '', paths);
    return paths;
  }

  /**
   * Recursively scan a directory and add all synced cache file paths to the set
   * (`.md` docs and bundled `guidelines/scripts/*.mjs` helpers).
   */
  private async scanDirectory(baseDir: string, prefix: string, paths: Set<string>): Promise<void> {
    try {
      const dirEntries = await readdir(baseDir, { withFileTypes: true });

      for (const entry of dirEntries) {
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;

        if (entry.isDirectory()) {
          await this.scanDirectory(join(baseDir, entry.name), relativePath, paths);
        } else if (entry.isFile() && isSyncedCacheFile(relativePath)) {
          paths.add(relativePath);
        }
      }
    } catch {
      // Directory doesn't exist or not readable
    }
  }

  /**
   * Sync all docs from config to .tbd/docs/.
   *
   * - Downloads/copies new docs
   * - Updates docs whose source has changed
   * - Removes docs no longer in config
   *
   * @param options - Sync options (dryRun, silent)
   */
  async sync(options: DocSyncOptions = {}): Promise<SyncResult> {
    const result: SyncResult = {
      sourceRevisions: {},
      added: [],
      updated: [],
      removed: [],
      errors: [],
      success: true,
    };

    // Get current state
    let currentPaths: Set<string>;
    try {
      currentPaths = await this.getCurrentState();
    } catch (error) {
      result.errors.push({ path: TBD_DOCS_DIR, error: (error as Error).message });
      result.success = false;
      return result;
    }
    const retainedPaths = new Set<string>();
    const files = new Map<string, string>();
    const caseVariants = groupCachePathSpellings(currentPaths);
    for (const [path, source] of Object.entries(this.config)) {
      try {
        const destination = await this.cacheDestination(path, currentPaths, caseVariants);
        retainedPaths.add(destination);
        files.set(destination, source);
      } catch (error) {
        result.errors.push({ path, error: (error as Error).message });
        result.success = false;
      }
    }
    for (const path of options.retain ?? []) {
      try {
        const destination = await this.cacheDestination(path, currentPaths, caseVariants);
        retainedPaths.add(destination);
        files.delete(destination);
      } catch (error) {
        result.errors.push({ path, error: (error as Error).message });
        result.success = false;
      }
    }

    // Group entries by source root (one group per git repo+ref; internal,
    // local, and ad-hoc URLs each form their own group). Grouping gives
    // per-source failure isolation; one unreachable repo skips only its own
    // entries instead of timing out on each, and one revision capture per
    // git source for provenance.
    const groups = groupSourceEntries(Object.fromEntries(files));
    const failedGroups = new Set<string>();
    for (const group of groups) {
      if (group.gitSource) {
        const revision = await captureGitRevision(group.gitSource);
        if (revision) {
          result.sourceRevisions[group.key] = revision;
        }
      }
    }

    // Process each doc in config (group order; failed groups short-circuit)
    for (const group of groups) {
      for (const [destPath, sourceStr] of group.entries) {
        if (failedGroups.has(group.key)) {
          result.errors.push({
            path: destPath,
            error: `skipped: source group ${group.key} unreachable`,
          });
          result.success = false;
          continue;
        }
        try {
          const fullPath = join(this.docsDir, destPath);
          await assertSafeManagedArtifactTarget(fullPath, {
            projectRoot: this.tbdRoot,
            allowMissing: true,
            operation: 'sync doc cache',
          });
          const source = this.parseSource(sourceStr);
          const content = await this.fetchContent(source);

          // Check if file exists and compare content
          let exists = false;
          let existingContent = '';

          try {
            existingContent = await readFile(fullPath, 'utf-8');
            exists = true;
          } catch {
            // File doesn't exist
          }

          if (!exists || existingContent !== content) {
            if (!options.dryRun) {
              await ensureRealDirectories(this.tbdRoot, [
                '.tbd',
                'docs',
                ...destPath.split('/').slice(0, -1),
              ]);
              await writeRegularFileAtomically(fullPath, content);
            }
            (exists ? result.updated : result.added).push(destPath);
          }
          if (!options.dryRun && destPath.endsWith('.md')) {
            await verifyDocSource(fullPath, sourceStr, content);
          }
        } catch (err) {
          const message = (err as Error).message;
          result.errors.push({ path: destPath, error: message });
          result.success = false;
          // Network-shaped failures poison the whole group: skip its remaining
          // entries rather than re-timing-out per file. Cached copies are never
          // pruned on fetch failure (removal below only applies to paths that
          // left the config).
          if (
            group.gitSource &&
            /fetch|network|ENOTFOUND|ETIMEDOUT|ECONNREFUSED|HTTP/i.test(message)
          ) {
            failedGroups.add(group.key);
          }
        }
      }
    }

    // Remove docs that are no longer requested.
    for (const existingPath of currentPaths) {
      if (!retainedPaths.has(existingPath)) {
        try {
          if (!options.dryRun) {
            const path = join(this.docsDir, existingPath);
            await assertSafeManagedArtifactTarget(path, { projectRoot: this.tbdRoot });
            await rm(path);
            await removeDocSourceRecord(path);
          }
          result.removed.push(existingPath);
        } catch (err) {
          result.success = false;
          result.errors.push({
            path: existingPath,
            error: `Failed to remove: ${(err as Error).message}`,
          });
        }
      }
    }

    return result;
  }

  /** Resolve configured and bundled paths against the same directory entries used by sync. */
  async canonicalizeConfig(
    ...configs: Record<string, string>[]
  ): Promise<Record<string, string>[]> {
    let currentPaths: Set<string>;
    try {
      currentPaths = await this.getCurrentState();
    } catch {
      // A regular sync reports the invalid cache root. Read-only callers keep the
      // original mappings so documentation outside the cache still works.
      return configs;
    }
    const variants = groupCachePathSpellings(currentPaths);
    const result: Record<string, string>[] = [];
    for (const config of configs) {
      const files = new Map<string, string>();
      for (const [path, source] of Object.entries(config)) {
        let destination = path;
        try {
          destination = await this.cacheDestination(path, currentPaths, variants);
        } catch {
          // Invalid entries stay in the map so sync can report them.
        }
        files.set(destination, source);
      }
      result.push(Object.fromEntries(files));
    }
    return result;
  }

  /** Use the directory's actual spelling for an alias on a case-insensitive volume. */
  private async cacheDestination(
    path: string,
    currentPaths: Set<string>,
    caseVariants: Map<string, string[]>,
  ): Promise<string> {
    const destination = normalizeDocCachePath(path);
    const variants = caseVariants.get(destination.toLowerCase());
    if (!variants || currentPaths.has(destination)) {
      return destination;
    }

    try {
      const alias = await lstat(join(this.docsDir, destination));
      for (const variant of variants) {
        const entry = await lstat(join(this.docsDir, variant));
        if (
          entry.isFile() &&
          alias.isFile() &&
          entry.dev === alias.dev &&
          entry.ino === alias.ino
        ) {
          return variant;
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
    return destination;
  }

  /**
   * Get a status of what would change without actually making changes.
   */
  async status(): Promise<SyncResult> {
    return this.sync({ dryRun: true });
  }
}

/** Return true for cache paths managed by DocSync (`.md` docs and guideline helper scripts). */
function isSyncedCacheFile(relativePath: string): boolean {
  return relativePath.endsWith('.md') || isGuidelineHelperPath(relativePath);
}

/** Reserve helper names independently of the cache volume's case sensitivity. */
function isGuidelineHelperPath(relativePath: string): boolean {
  return /^guidelines\/scripts\/[^/]+\.mjs$/iu.test(relativePath);
}

function groupCachePathSpellings(paths: Set<string>): Map<string, string[]> {
  const variants = new Map<string, string[]>();
  for (const path of paths) {
    const key = path.toLowerCase();
    const known = variants.get(key) ?? [];
    known.push(path);
    variants.set(key, known);
  }
  return variants;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get base docs paths (with fallbacks for development).
 * Matches the logic in setup.ts.
 */
function getDocsBasePath(): string[] {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  return [
    // Bundled location (dist/docs/)
    join(__dirname, 'docs'),
    // Development: packages/tbd/docs/
    join(__dirname, '..', '..', 'docs'),
  ];
}

/**
 * Generate default doc_cache config by scanning bundled docs.
 *
 * This creates a config entry for each .md file found in the bundled
 * docs directories (shortcuts, guidelines, templates).
 *
 * @returns A doc_cache config mapping destination paths to internal: sources
 */
export async function generateDefaultDocCacheConfig(): Promise<Record<string, string>> {
  const config: Record<string, string> = {};
  const basePaths = getDocsBasePath();

  // Find the first valid base path
  let docsDir: string | null = null;
  for (const path of basePaths) {
    try {
      await access(path);
      docsDir = path;
      break;
    } catch {
      // Try next path
    }
  }

  if (!docsDir) {
    return config;
  }

  // Directories to scan
  const scanDirs: { subdir: string; prefix: string; extension: string }[] = [
    { subdir: 'shortcuts/system', prefix: 'shortcuts/system', extension: '.md' },
    { subdir: 'shortcuts/standard', prefix: 'shortcuts/standard', extension: '.md' },
    { subdir: 'guidelines', prefix: 'guidelines', extension: '.md' },
    { subdir: 'guidelines/scripts', prefix: 'guidelines/scripts', extension: '.mjs' },
    { subdir: 'templates', prefix: 'templates', extension: '.md' },
    { subdir: 'references', prefix: 'references', extension: '.md' },
  ];

  // Self-docs: bundled at the docs root, served as `reference` kind under
  // their existing tbd- names (the manual stays a real, forkable doc).
  config[`references/tbd-docs.md`] = `${INTERNAL_SOURCE_PREFIX}tbd-docs.md`;
  config[`references/tbd-design.md`] = `${INTERNAL_SOURCE_PREFIX}tbd-design.md`;

  for (const { subdir, prefix, extension } of scanDirs) {
    const fullDir = join(docsDir, subdir);
    try {
      const entries = await readdir(fullDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith(extension)) {
          const relativePath = `${prefix}/${entry.name}`;
          config[relativePath] = `${INTERNAL_SOURCE_PREFIX}${relativePath}`;
        }
      }
    } catch {
      // Directory doesn't exist, skip
    }
  }

  return config;
}

/**
 * Merge user's doc_cache config with default bundled docs.
 *
 * This ensures:
 * - New bundled docs from tbd updates are added to existing configs
 * - User's custom sources (URLs, etc.) are preserved
 * - User overrides of bundled docs are respected, except for executable helpers
 *
 * @param userConfig - The user's existing doc_cache config (may be undefined/empty)
 * @param defaults - The default config from generateDefaultDocCacheConfig()
 * @returns Merged config with defaults as base, user config overlaid
 */
export function mergeDocCacheConfig(
  userConfig: Record<string, string> | undefined,
  defaults: Record<string, string>,
): Record<string, string> {
  // Start with defaults, overlay user config (user takes precedence)
  const merged = new Map(Object.entries(defaults));
  for (const [path, source] of Object.entries(userConfig ?? {})) {
    let destination = path;
    try {
      destination = normalizeDocCachePath(path);
    } catch {
      // Keep invalid entries so sync can report their rejection to the caller.
    }
    if (/\.mjs$/iu.test(destination)) {
      continue; // Executable cache files come from the bundle, including under path aliases.
    }
    merged.set(destination, source);
  }
  return Object.fromEntries(merged);
}

/**
 * Check if docs are stale based on last sync time and configured hours.
 *
 * @param lastSyncAt - ISO timestamp of last sync (or undefined if never synced)
 * @param autoSyncHours - Hours between auto-syncs (0 = disabled)
 * @returns true if docs should be synced
 */
export function isDocsStale(lastSyncAt: string | undefined, autoSyncHours: number): boolean {
  // Auto-sync disabled
  if (autoSyncHours <= 0) {
    return false;
  }

  // Never synced
  if (!lastSyncAt) {
    return true;
  }

  const lastSync = new Date(lastSyncAt).getTime();
  const now = Date.now();
  const hoursSinceSync = (now - lastSync) / (1000 * 60 * 60);

  return hoursSinceSync >= autoSyncHours;
}

// =============================================================================
// Unified Doc Sync with Defaults
// =============================================================================

/**
 * Options for syncDocsWithDefaults.
 */
export interface SyncDocsOptions {
  /** If true, don't write the cache or local state. */
  dryRun?: boolean;
}

/**
 * Result of syncDocsWithDefaults.
 */
export interface SyncDocsResult {
  /** Paths of newly downloaded/copied docs */
  added: string[];
  /** Paths of updated docs (content changed) */
  updated: string[];
  /** Paths of removed docs (no longer in config) */
  removed: string[];
  /** Entries skipped because their internal sources are unavailable in this build. */
  unbundled: string[];
  /** Errors encountered during sync */
  errors: { path: string; error: string }[];
  /** Whether the sync was successful overall */
  success: boolean;
}

/**
 * Check if an internal bundled doc exists.
 *
 * @param location - The internal doc path (without 'internal:' prefix)
 * @returns true if the doc exists in any of the bundled doc paths
 */
async function resolveInternalDoc(location: string): Promise<string | undefined> {
  let normalized: string;
  try {
    normalized = normalizeDocCachePath(location);
  } catch {
    return undefined;
  }
  const basePaths = getDocsBasePath();

  for (const basePath of basePaths) {
    try {
      const root = await realpath(basePath);
      const path = await realpath(join(root, normalized));
      const rel = relative(root, path);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        continue;
      }
      if ((await stat(path)).isFile()) {
        return path;
      }
    } catch {
      // Try next path
    }
  }

  return undefined;
}

export async function internalDocExists(location: string): Promise<boolean> {
  return (await resolveInternalDoc(location)) !== undefined;
}

/**
 * Set aside unavailable internal sources. The same config can be shared by
 * clients with different bundles, so these entries and cached copies are kept.
 */
export async function partitionUnbundledInternals(
  config: Record<string, string>,
): Promise<{ files: Record<string, string>; unbundled: string[] }> {
  const files: [string, string][] = [];
  const unbundled: string[] = [];

  for (const [dest, source] of Object.entries(config)) {
    try {
      normalizeDocCachePath(dest);
    } catch {
      files.push([dest, source]);
      continue;
    }
    if (source.startsWith(INTERNAL_SOURCE_PREFIX)) {
      const location = source.slice(INTERNAL_SOURCE_PREFIX.length);
      const exists = await internalDocExists(location);
      if (!exists) {
        unbundled.push(dest);
        continue;
      }
    }
    files.push([dest, source]);
  }

  return { files: Object.fromEntries(files), unbundled };
}

/**
 * Resolve the docs this client can sync. Configured sources override the bundle.
 */
export async function resolveEffectiveDocs(
  tbdRoot: string,
  configuredFiles: Record<string, string> | undefined,
): Promise<{ files: Record<string, string>; unbundled: string[] }> {
  const bundled = await generateDefaultDocCacheConfig();
  const [defaults = bundled, configured] = await new DocSync(tbdRoot, {}).canonicalizeConfig(
    bundled,
    configuredFiles ?? {},
  );
  return partitionUnbundledInternals(mergeDocCacheConfig(configured, defaults));
}

/** Format a one-line warning for explicit sync and background cache refreshes. */
export function formatUnbundledDocsWarning(paths: readonly string[], version: string): string {
  const limit = 5;
  const listed = paths.slice(0, limit).map(displayDocSyncText).join(', ');
  const more = paths.length > limit ? ` (+${paths.length - limit} more)` : '';
  const count = paths.length === 1 ? '1 configured doc is' : `${paths.length} configured docs are`;
  return (
    `${count} unavailable in this tbd (v${version}) and skipped: ${listed}${more}. ` +
    'A newer tbd may bundle them. Upgrade tbd or remove entries for retired docs from .tbd/config.yml.'
  );
}

/** Keep untrusted path and error text on one line without terminal controls. */
export function displayDocSyncText(text: string): string {
  return stripControlCharacters(text.replace(/[\r\n\t\u2028\u2029]+/gu, ' '));
}

/** Sync the effective doc set. Only the gitignored cache and local state are written. */
export async function syncDocsWithDefaults(
  tbdRoot: string,
  options: SyncDocsOptions = {},
): Promise<SyncDocsResult> {
  const config = await readConfig(tbdRoot);
  const { files, unbundled } = await resolveEffectiveDocs(tbdRoot, config.docs_cache?.files);
  const docSync = new DocSync(tbdRoot, files);
  const syncResult = await docSync.sync({
    dryRun: options.dryRun,
    retain: unbundled,
  });

  if (!options.dryRun) {
    try {
      await updateLocalState(tbdRoot, { last_doc_sync_at: new Date().toISOString() });
    } catch (error) {
      syncResult.errors.push({ path: STATE_FILE, error: (error as Error).message });
      syncResult.success = false;
    }
  }

  return {
    added: syncResult.added,
    updated: syncResult.updated,
    removed: syncResult.removed,
    unbundled,
    errors: syncResult.errors,
    success: syncResult.success,
  };
}
