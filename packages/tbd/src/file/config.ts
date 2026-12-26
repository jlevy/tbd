/**
 * Config file operations.
 *
 * Config is stored at .tbd/config.yml and contains project-level settings.
 *
 * ⚠️ FORMAT VERSIONING: See tbd-format.ts for version history and migration rules.
 *
 * See: tbd-design.md §2.2.2 Config File
 */

import { readFile, mkdir, access } from 'node:fs/promises';
import { join, dirname, parse as parsePath } from 'node:path';
import { writeFile } from 'atomically';
import { parse as parseYaml } from 'yaml';

import { sortKeys, stringifyYaml } from '../utils/yaml-utils.js';
import { now } from '../utils/time-utils.js';
import { git } from './git.js';
import { readEffectiveFormat } from './common-dir-layout.js';
import { assertRealDirectories, writeRegularFileAtomically } from './bounded-file.js';
import type { Config, LocalState } from '../lib/types.js';
import {
  ConfigSchema,
  LocalStateSchema,
  CONFIG_FIELD_ORDER,
  LOCAL_STATE_FIELD_ORDER,
} from '../lib/schemas.js';
import { DEFAULT_BODY_WARN_BYTES, DEFAULT_MAX_BODY_BYTES } from '../lib/settings.js';
import { CONFIG_FILE, STATE_FILE, SYNC_BRANCH } from '../lib/paths.js';
import {
  CURRENT_FORMAT,
  READABLE_FORMAT,
  compareVersions,
  earliestVersionReading,
  kindAllowedOnFormat,
  kindFormatMessage,
  formatUpgradeMessage,
  needsMigration,
  migrateToLatest,
  isCompatibleFormat,
  versionReadsFormat,
  type RawConfig,
} from '../lib/tbd-format.js';

/**
 * Error thrown when the config format version is from a newer tbd version.
 * This prevents older tbd versions from silently stripping new config fields.
 */
export class IncompatibleFormatError extends Error {
  constructor(
    public readonly foundFormat: string,
    public readonly supportedFormat: string,
    /** The config's `tbd_fallback_version`: the release that last set the repository up. */
    public readonly requiredVersion?: string,
  ) {
    super(formatUpgradeMessage('Config', foundFormat, supportedFormat, requiredVersion));
    this.name = 'IncompatibleFormatError';
  }
}

/**
 * Check if config format is compatible, throw if not.
 * This prevents older tbd versions from silently stripping fields added by newer versions.
 */
function checkFormatCompatibility(data: RawConfig): void {
  const format = data.tbd_format;
  if (format && !isCompatibleFormat(format)) {
    const pinned = data.tbd_fallback_version;
    throw new IncompatibleFormatError(
      format,
      READABLE_FORMAT,
      typeof pinned === 'string' ? pinned : undefined,
    );
  }
}

/**
 * Create default config for a new project.
 * @param prefix - Required: the project prefix for display IDs (e.g., "proj", "myapp")
 */
function createDefaultConfig(version: string, prefix: string, fallbackVersion?: string): Config {
  return ConfigSchema.parse({
    tbd_format: CURRENT_FORMAT,
    tbd_version: version,
    ...(fallbackVersion ? { tbd_fallback_version: fallbackVersion } : {}),
    // Seed the upgrade history with the version that created this repo.
    tbd_upgrades: [{ version, at: now() }],
    sync: {
      branch: SYNC_BRANCH,
      remote: 'origin',
      storage: 'git-common-dir-v1',
    },
    display: {
      id_prefix: prefix,
    },
    settings: {
      auto_sync: false,
      doc_auto_sync_hours: 24,
    },
    limits: {
      max_body_bytes: DEFAULT_MAX_BODY_BYTES,
      body_warn_bytes: DEFAULT_BODY_WARN_BYTES,
    },
  });
}

/**
 * Initialize a new config file with default settings.
 * Creates .tbd directory if it doesn't exist.
 * @param prefix - Required: the project prefix for display IDs (e.g., "proj", "myapp")
 */
export async function initConfig(
  baseDir: string,
  version: string,
  prefix: string,
  fallbackVersion?: string,
  sharedLayoutPath?: string,
): Promise<Config> {
  const config = createDefaultConfig(version, prefix, fallbackVersion);
  // A new checkout may belong to a clone whose shared store already uses a newer format.
  if (sharedLayoutPath) {
    config.tbd_format = await readEffectiveFormat(sharedLayoutPath, config);
    if (fallbackVersion) {
      config.tbd_fallback_version = fallbackPinFor(config.tbd_format, undefined, fallbackVersion);
    }
  }
  const tbdDir = join(baseDir, '.tbd');
  await mkdir(tbdDir, { recursive: true });

  await writeConfig(baseDir, config);

  return config;
}

/**
 * The fallback pin setup records for a repository on `format`: a release that reads it.
 *
 * 1. A recorded pin newer than this build's is kept while it reads the format, so a
 *    working pin is never lowered. An explicitly activated f09 repository records a
 *    compatible pin; later setup whose built-in pin predates f09 must not put a release
 *    back that refuses the repository.
 * 2. Otherwise this build's pin, when it reads the format: the ordinary case, since a
 *    release's pin reads its CURRENT_FORMAT.
 * 3. Otherwise neither pin reads the format. That happens on a readable format above
 *    this build's CURRENT_FORMAT whose recorded pin predates it, because a write-path
 *    migration stamps the format without refreshing the pin. Record the earliest release
 *    that reads the format, its FORMAT_HISTORY `introduced` stamp. Neither pin reads the
 *    format, so that release is newer than both.
 *
 * Case 3 uses the stamp rather than the running version, which also reads the format.
 * Doctor's launcher check reads the same stamps, so the stamp always passes it. The
 * running version need not be installable: a dev build (0.12.2-dev.6.abc1234) is not on
 * the registry, and its base version can sit below the first release of a format it
 * already reads. The stamp of a released format is a fact the publishing checklist
 * confirms when the format first becomes readable (docs/publishing.md).
 */
function fallbackPinFor(format: string, recorded: string | undefined, built: string): string {
  if (
    recorded !== undefined &&
    compareVersions(recorded, built) > 0 &&
    versionReadsFormat(recorded, format)
  ) {
    return recorded;
  }
  if (versionReadsFormat(built, format)) {
    return built;
  }
  return earliestVersionReading(format) ?? built;
}

/**
 * Stamp the config with the version that is running `tbd setup` and the exact published
 * package version that generated launchers may use as a fallback.
 *
 * Sets `tbd_version` to the running version and, when that version differs from the most
 * recent `tbd_upgrades` entry, appends a new `{ version, at }` entry. Deduping by the
 * last entry keeps no-op re-runs and identical dev rebuilds from spamming the history.
 *
 * Pure: returns the SAME object when nothing changed (so callers can skip the write via
 * an identity check), or a new config otherwise. The caller persists the result.
 */
export function stampSetupVersion(
  config: Config,
  options: { version: string; fallbackVersion: string; effectiveFormat?: string; at?: string },
): Config {
  const { version, at = now() } = options;
  const fallbackVersion = fallbackPinFor(
    options.effectiveFormat ?? config.tbd_format,
    config.tbd_fallback_version,
    options.fallbackVersion,
  );
  const upgrades = config.tbd_upgrades ?? [];
  const last = upgrades[upgrades.length - 1];

  if (last?.version === version) {
    // This version already heads the history; only ensure the current and fallback
    // metadata reflect it. Existing f07 configs acquire the optional fallback here.
    return config.tbd_version === version && config.tbd_fallback_version === fallbackVersion
      ? config
      : { ...config, tbd_version: version, tbd_fallback_version: fallbackVersion };
  }

  return {
    ...config,
    tbd_version: version,
    tbd_fallback_version: fallbackVersion,
    tbd_upgrades: [...upgrades, { version, at }],
  };
}

/**
 * Read config from file with automatic migration if needed.
 *
 * ⚠️ FORMAT VERSIONING: See tbd-format.ts for version history and migration rules.
 *
 * @throws {IncompatibleFormatError} If config is from a newer tbd version.
 * @throws If config file doesn't exist or is invalid.
 */
export async function readConfig(baseDir: string): Promise<Config> {
  const configPath = join(baseDir, CONFIG_FILE);
  const content = await readFile(configPath, 'utf-8');
  const data = parseYaml(content) as RawConfig;

  // Check for incompatible (future) format versions first
  checkFormatCompatibility(data);

  // Check if migration is needed (for older formats)
  if (needsMigration(data)) {
    const result = migrateToLatest(data);
    // Note: We don't automatically write the migrated config here.
    // Migration writes should be explicit via writeConfig() after setup.
    return ConfigSchema.parse(result.config);
  }

  return ConfigSchema.parse(data);
}

/**
 * Read config from file, returning migration info if a migration was applied.
 * Use this when you need to know if the config was migrated.
 *
 * @throws {IncompatibleFormatError} If config is from a newer tbd version.
 */
export async function readConfigWithMigration(baseDir: string): Promise<{
  config: Config;
  migrated: boolean;
  changes: string[];
  /**
   * The `tbd_format` value found in the file before migration. Useful for showing
   * the user what was upgraded (e.g., "f03 → f04"). `undefined` for very old
   * configs that have no `tbd_format` field.
   */
  fromFormat: string | undefined;
}> {
  const configPath = join(baseDir, CONFIG_FILE);
  const content = await readFile(configPath, 'utf-8');
  const data = parseYaml(content) as RawConfig;

  // Check for incompatible (future) format versions first
  checkFormatCompatibility(data);

  const fromFormat = data.tbd_format;

  if (needsMigration(data)) {
    const result = migrateToLatest(data);
    return {
      config: ConfigSchema.parse(result.config),
      migrated: result.changed,
      changes: result.changes,
      fromFormat,
    };
  }

  return {
    config: ConfigSchema.parse(data),
    migrated: false,
    changes: [],
    fromFormat,
  };
}

/**
 * Write config to file with explanatory comments.
 */
export async function writeConfig(baseDir: string, config: Config): Promise<void> {
  const configPath = join(baseDir, CONFIG_FILE);

  // Released f08 clients parse these fields as a closed enum before opening the store.
  for (const provider of [config.integrations?.linear, config.integrations?.github]) {
    const policy = provider?.policy;
    const kinds = [
      ...(provider?.select?.kinds ?? []),
      ...(typeof policy === 'object' ? (policy.outbound?.kinds ?? []) : []),
    ];
    if (typeof policy === 'object' && policy.inbound?.as_kind) {
      kinds.push(policy.inbound.as_kind);
    }
    for (const kind of kinds) {
      if (!kindAllowedOnFormat(kind, config.tbd_format)) {
        throw new Error('Integration config: ' + kindFormatMessage(kind, config.tbd_format));
      }
    }
  }

  // Sort keys using canonical field order, then serialize with compact output.
  // sortMapEntries: false preserves our manual ordering.
  const sorted = sortKeys(config as unknown as Record<string, unknown>, CONFIG_FIELD_ORDER);
  const yaml = stringifyYaml(sorted, { lineWidth: 0, sortMapEntries: false });

  // Add explanatory comments by injecting them before each section's key. This is a
  // simple string replace, so the anchor keys (`tbd_upgrades:`, `docs_cache:`) must stay
  // literal. Comments are brief and point to the command that shows full details, since
  // an agent often reads this file directly.
  let content = yaml;

  if (config.tbd_upgrades && config.tbd_upgrades.length > 0) {
    const upgradesComment = `# tbd_upgrades: tbd versions that have run \`tbd setup\` in this repo (oldest first);
# tbd_version above is the most recent. Informational; updated automatically by setup.
# tbd_fallback_version is the one exact registry fallback for format-incompatible launchers.
`;
    content = content.replace('tbd_upgrades:', upgradesComment + 'tbd_upgrades:');
  }

  if (config.limits) {
    const limitsComment = `# Issue body size limits (UTF-8 bytes per description or notes section).
# Adjust with \`tbd config set limits.max_body_bytes <bytes>\` (default: 262144 = 256 KiB;
# max: 3145728 = 3 MiB per section) and \`limits.body_warn_bytes\` (default: 65536 = 64 KiB;
# 0 disables). Enforced on write only; reads accept up to 8 MiB whole-file ceiling.
# Clients <= v0.14.0 skip >50,000-char beads in list/ready (dropping blocks) and fail sync.
`;
    content = content.replace(/^limits:/m, limitsComment + 'limits:');
  }

  if (config.docs_cache && Object.keys(config.docs_cache).length > 0) {
    const docsCacheComment = `# Documentation cache: the docs tbd serves (guidelines, shortcuts, templates), synced
# into the gitignored .tbd/docs/ cache. Managed with \`tbd docs\` (run \`tbd docs --help\`).
# files: additions and overrides for bundled docs, as destination -> source docref.
# Destinations are relative to .tbd/docs/. Common source forms:
#   - internal:<path>                          bundled with tbd (e.g. internal:guidelines/typescript-rules.md)
#   - github:owner/repo@ref//path/to/file.md   a file in a git repo (gitlab: too; @ref optional)
#   - https://host/path/file.md                a plain URL, kept verbatim
#   Full docref grammar: \`tbd docs show docref-format\`.
# lookup_path: doc lookup search order, like shell $PATH (earlier paths win).
# \`tbd docs sync\` and auto-sync (settings.doc_auto_sync_hours, default 24; 0 disables)
# refresh the local cache without rewriting this config.
`;
    content = content.replace('docs_cache:', docsCacheComment + 'docs_cache:');
  }

  await writeFile(configPath, content);
}

/**
 * Check if tbd is properly initialized in the given directory.
 * Returns true only if .tbd/config.yml exists (not just a .tbd/ directory).
 *
 * This prevents spurious .tbd/ directories (e.g., containing only state.yml
 * created by a bug) from being mistaken for tbd roots. A valid tbd root
 * always has config.yml created during `tbd init`.
 */
async function hasTbdDir(dir: string): Promise<boolean> {
  const configPath = join(dir, CONFIG_FILE);
  try {
    await access(configPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Find the tbd repository root by walking up the directory tree.
 * Similar to how git finds .git/ directories.
 *
 * @param startDir - Directory to start searching from
 * @returns The tbd root directory path, or null if not found
 */
export async function findTbdRoot(startDir: string): Promise<string | null> {
  let currentDir = startDir;
  const { root } = parsePath(startDir);

  while (currentDir !== root) {
    if (await hasTbdDir(currentDir)) {
      return currentDir;
    }
    currentDir = dirname(currentDir);
  }

  // Check root directory as well
  if (await hasTbdDir(root)) {
    return root;
  }

  return null;
}

/**
 * Check if tbd is initialized in the given directory or any parent directory.
 * Walks up the directory tree looking for .tbd/.
 */
export async function isInitialized(baseDir: string): Promise<boolean> {
  const root = await findTbdRoot(baseDir);
  return root !== null;
}

/**
 * Top-level config keys that are committed in git but absent from the working copy.
 *
 * A tbd older than f07 parses config in Zod strip mode, so it silently drops any block
 * it does not know the first time it rewrites config.yml. That is how the `integrations`
 * block was lost three times during the Linear pilot. The loss is recoverable, because
 * config.yml is tracked, but it is silent when it happens and only becomes visible much
 * later when a tracker stops syncing. Comparing the working copy against HEAD makes it
 * loud immediately.
 *
 * Returns an empty array when there is no git repository, no commit, or no committed
 * config, and when the committed format differs from the local one — a format migration
 * legitimately adds and removes keys, and its own notice already asks for a commit.
 */
export async function droppedConfigKeys(baseDir: string): Promise<string[]> {
  let committedRaw: string;
  try {
    // `HEAD:./path` resolves relative to -C, so this works from a subdirectory too.
    committedRaw = await git('-C', baseDir, 'show', `HEAD:./${CONFIG_FILE}`);
  } catch {
    // No git repo, no commits, or config.yml is not tracked: nothing to compare.
    return [];
  }

  let localRaw: string;
  try {
    localRaw = await readFile(join(baseDir, CONFIG_FILE), 'utf-8');
  } catch {
    return [];
  }

  let committed: RawConfig | null;
  let local: RawConfig | null;
  try {
    committed = parseYaml(committedRaw) as RawConfig | null;
    local = parseYaml(localRaw) as RawConfig | null;
  } catch {
    // An unparseable config is a different problem, reported by the config check.
    return [];
  }

  if (!committed || !local) {
    return [];
  }

  // A format change explains key differences on its own.
  if (committed.tbd_format !== local.tbd_format) {
    return [];
  }

  const localKeys = new Set(Object.keys(local));
  return Object.keys(committed).filter((key) => !localKeys.has(key));
}

// =============================================================================
// Local State Operations
// =============================================================================

/**
 * Read local state from .tbd/state.yml
 * Returns empty state if file doesn't exist.
 */
export async function readLocalState(baseDir: string): Promise<LocalState> {
  const statePath = join(baseDir, STATE_FILE);
  try {
    const content = await readFile(statePath, 'utf-8');
    const data: unknown = parseYaml(content);
    return LocalStateSchema.parse(data ?? {});
  } catch {
    // File doesn't exist or is invalid - return empty state
    return {};
  }
}

/**
 * Write local state to .tbd/state.yml
 *
 * Requires a real .tbd directory and publishes without following a final link.
 * Only `tbd init` (via initConfig) should create .tbd/.
 */
export async function writeLocalState(baseDir: string, state: LocalState): Promise<void> {
  try {
    await assertRealDirectories(baseDir, ['.tbd']);
  } catch {
    throw new Error(
      `Cannot write state: .tbd/ directory does not exist or is not a real directory at ${baseDir}. ` +
        `Run 'tbd init' first or ensure the correct tbd root is being used.`,
    );
  }

  const statePath = join(baseDir, STATE_FILE);

  // Sort keys using canonical field order, then serialize with compact output.
  // sortMapEntries: false preserves our manual ordering.
  const sorted = sortKeys(state as unknown as Record<string, unknown>, LOCAL_STATE_FIELD_ORDER);
  const yaml = stringifyYaml(sorted, { lineWidth: 0, sortMapEntries: false });

  await writeRegularFileAtomically(statePath, yaml);
}

/**
 * Update specific fields in local state (merge with existing).
 */
export async function updateLocalState(
  baseDir: string,
  updates: Partial<LocalState>,
): Promise<LocalState> {
  const current = await readLocalState(baseDir);
  const updated = { ...current, ...updates };
  await writeLocalState(baseDir, updated);
  return updated;
}

// =============================================================================
// Welcome State Operations
// =============================================================================

/**
 * Check if the user has seen the welcome message.
 */
export async function hasSeenWelcome(baseDir: string): Promise<boolean> {
  const state = await readLocalState(baseDir);
  return state.welcome_seen === true;
}

/**
 * Mark the welcome message as seen.
 */
export async function markWelcomeSeen(baseDir: string): Promise<void> {
  await updateLocalState(baseDir, { welcome_seen: true });
}
