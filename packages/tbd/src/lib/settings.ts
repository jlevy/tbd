/**
 * Global settings and configuration constants.
 *
 * Centralized location for project-wide defaults that may need tuning.
 * Some defaults (such as issue body limits) can also be overridden per
 * repository in `.tbd/config.yml`.
 */

import type { DocumentOptions, SchemaOptions, ToStringOptions } from 'yaml';

// =============================================================================
// Issue Body Limits
// =============================================================================

/**
 * Default hard write limit (in UTF-8 bytes) for a single issue body section
 * (`description` or `notes`) when authoring or importing issues.
 *
 * Configurable per repository in `.tbd/config.yml` via `limits.max_body_bytes`
 * (or `tbd config set limits.max_body_bytes <bytes>`).
 *
 * Why 256 KiB:
 * - Clears GitHub's 65,536-character and Linear's ~200 KB description ceilings
 *   so inbound tracker sync does not reject valid remote issues.
 * - Blocks accidental multi-MB log or binary dumps from entering `tbd-sync`.
 * - Enforced on write only; reads accept up to `MAX_ISSUE_FILE_BYTES` (8 MiB)
 *   so raising or adjusting this setting never hides existing beads.
 *
 * Compatibility note: tbd clients <= v0.14.0 enforce a 50,000-character read
 * cap on `description` and `notes`. Repositories with older clients should
 * upgrade before authoring >50 KB bodies (or set `limits.max_body_bytes` to
 * 50000 until all collaborators have upgraded).
 */
export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

/**
 * Default soft warning threshold (in UTF-8 bytes) for a single issue body
 * section (`description` or `notes`) when authoring via the CLI.
 *
 * Configurable per repository in `.tbd/config.yml` via `limits.body_warn_bytes`
 * (set to 0 to disable warnings).
 *
 * Writes above this threshold still succeed, emitting a stderr warning that
 * nudges authors toward committed repository files (`--definition-path`, `docs`,
 * or `spec_path`) for large living documents.
 */
export const DEFAULT_BODY_WARN_BYTES = 64 * 1024;

/**
 * Hard ceiling (in UTF-8 bytes) for raw issue file reads/writes and for the
 * configurable `limits.max_body_bytes` setting (8 MiB).
 */
export const MAX_ISSUE_FILE_BYTES = 8 * 1024 * 1024;

// =============================================================================
// YAML Formatting
// =============================================================================

/**
 * Default line width for YAML serialization.
 * 88 characters is a good balance between readability and avoiding excessive wrapping.
 * (Matches Python's Black formatter default.)
 */
export const YAML_LINE_WIDTH = 88;

/**
 * Default string type for YAML serialization.
 * 'PLAIN' means no forced quoting - YAML only quotes when necessary.
 */
export const YAML_DEFAULT_STRING_TYPE = 'PLAIN' as const;

/**
 * Default key type for YAML serialization.
 * 'PLAIN' means object keys are unquoted unless required.
 */
export const YAML_DEFAULT_KEY_TYPE = 'PLAIN' as const;

/**
 * Combined options type for YAML stringify.
 */
export type YamlStringifyOptions = DocumentOptions & SchemaOptions & ToStringOptions;

/**
 * Default YAML serialization options for readable output.
 *
 * Design principles:
 * - No forced quoting: YAML only quotes when necessary for special characters
 * - Reasonable line wrapping: 88 chars prevents overly long lines
 * - Plain keys: No unnecessary quotes around object keys
 * - Sorted keys: Deterministic output for diffs and version control
 */
export const YAML_STRINGIFY_OPTIONS: YamlStringifyOptions = {
  lineWidth: YAML_LINE_WIDTH,
  defaultStringType: YAML_DEFAULT_STRING_TYPE,
  defaultKeyType: YAML_DEFAULT_KEY_TYPE,
  sortMapEntries: true,
};

/**
 * YAML serialization options for compact output (e.g., frontmatter).
 * Uses lineWidth: 0 to prevent wrapping within values.
 */
export const YAML_STRINGIFY_OPTIONS_COMPACT: YamlStringifyOptions = {
  lineWidth: 0, // No wrapping
  defaultStringType: YAML_DEFAULT_STRING_TYPE,
  defaultKeyType: YAML_DEFAULT_KEY_TYPE,
  sortMapEntries: true,
};

// =============================================================================
// Text Formatting
// =============================================================================

/**
 * Default line width for text output (terminal, markdown).
 * Same as YAML for consistency.
 */
export const TEXT_LINE_WIDTH = 88;

// =============================================================================
// CLI Output
// =============================================================================

/**
 * Minimum content length (in lines) before pagination is triggered.
 * ~50 lines is slightly more than one terminal screen.
 */
export const PAGINATION_LINE_THRESHOLD = 50;

/**
 * Maximum lines to display when showing parent bead context in `tbd show`.
 * The parent's full serialized output is truncated to this many lines,
 * with an ellipsis and omitted-line count appended if exceeded.
 */
export const PARENT_CONTEXT_MAX_LINES = 50;
