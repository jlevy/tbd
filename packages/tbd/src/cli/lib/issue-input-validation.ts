/**
 * CLI validation helpers for user-provided issue fields.
 */

import {
  checkIssueBodyFields,
  formatByteSize,
  type IssueBodyLimitWarning,
  type IssueBodyLimits,
} from '../../lib/issue-body-limits.js';
import { ISSUE_TITLE_MAX_LENGTH, IssueSchema, IssueTitle } from '../../lib/schemas.js';
import { MAX_ISSUE_FILE_BYTES } from '../../lib/settings.js';
import type { Issue } from '../../lib/types.js';
import { serializeIssue } from '../../file/parser.js';
import { normalizeLineEndings } from '../../utils/markdown-utils.js';
import { formatZodError } from '../../utils/zod-error-utils.js';
import { ValidationError } from './errors.js';

interface IssueTitleValidationOptions {
  /** Error message used when the title is empty. */
  emptyMessage: string;
  /** When true, whitespace-only titles are treated as empty. */
  rejectBlank?: boolean;
}

function normalizeBodyFieldForWrite(value: string | null | undefined): string | null | undefined {
  return typeof value === 'string' ? normalizeLineEndings(value).trim() : value;
}

/**
 * Validate CLI-provided issue body fields (`description` and/or `notes`) against
 * the repository's configured limits.
 *
 * Normalizes line endings and trims whitespace to match canonical `serializeIssue`
 * persistence so `--description-file`, `--notes-file`, and `--from-file` agree at
 * exact byte boundaries.
 *
 * Throws `ValidationError` when a field exceeds `limits.maxBodyBytes`, and
 * returns soft warnings for any field above `limits.bodyWarnBytes` so the caller
 * can emit them via `this.output.warn(...)`.
 */
export function validateIssueBodyFields(
  fields: { description?: string | null; notes?: string | null },
  limits: IssueBodyLimits,
  options?: { label?: string },
): IssueBodyLimitWarning[] {
  const { violations, warnings } = checkIssueBodyFields(
    {
      description: normalizeBodyFieldForWrite(fields.description),
      notes: normalizeBodyFieldForWrite(fields.notes),
    },
    limits,
    options,
  );
  if (violations.length > 0) {
    throw new ValidationError(violations.map((v) => v.message).join('\n'));
  }
  return warnings;
}

/**
 * Validate an issue against `IssueSchema` and confirm its serialized Markdown
 * representation fits within the whole-file ceiling (`MAX_ISSUE_FILE_BYTES` by default).
 *
 * Throws `ValidationError` (exit 2) so callers can preflight before `--dry-run`
 * and before mutating any disk state.
 */
export function validateSerializedIssueSize(
  issue: Issue,
  options?: { maxBytes?: number; label?: string },
): Issue {
  const prefix = options?.label ? `${options.label}: ` : '';
  const result = IssueSchema.safeParse(issue);
  if (!result.success) {
    throw new ValidationError(`${prefix}${formatZodError(result.error)}`);
  }
  const maxBytes = options?.maxBytes ?? MAX_ISSUE_FILE_BYTES;
  const serializedBytes = Buffer.byteLength(serializeIssue(result.data), 'utf8');
  if (serializedBytes > maxBytes) {
    throw new ValidationError(
      `${prefix}Serialized issue exceeds ${maxBytes} bytes ` +
        `(${formatByteSize(serializedBytes)} vs whole-file limit ${formatByteSize(maxBytes)}).`,
    );
  }
  return result.data;
}

/** Emit any soft issue body limit warnings via a command's OutputManager. */
export function emitIssueBodyWarnings(
  warnings: readonly IssueBodyLimitWarning[],
  output: { warn(message: string): void },
): void {
  for (const warning of warnings) {
    output.warn(warning.message);
  }
}

/**
 * Validate a CLI-provided issue title with actionable user-facing errors.
 */
export function validateIssueTitle(title: string, options: IssueTitleValidationOptions): string {
  const isEmpty = options.rejectBlank ? title.trim().length === 0 : title.length === 0;
  if (isEmpty) {
    throw new ValidationError(options.emptyMessage);
  }

  if (title.length > ISSUE_TITLE_MAX_LENGTH) {
    throw new ValidationError(
      `Title is too long (${title.length} chars, max ${ISSUE_TITLE_MAX_LENGTH}). Move detail into the description body.`,
    );
  }

  const result = IssueTitle.safeParse(title);
  if (!result.success) {
    throw new ValidationError(`Invalid title: ${formatZodError(result.error)}`);
  }

  return title;
}

/**
 * Parse a user-supplied date flag into a normalized ISO timestamp.
 *
 * The stored field is an ISO datetime, but nobody types one: `--due 2026-12-01` is what
 * a person writes, and rejecting it for want of a time of day is the tool being pedantic
 * about its own storage format. Anything `Date` can parse is accepted and normalized;
 * anything it cannot is refused by name, rather than reaching the schema and coming back
 * as "Invalid datetime".
 *
 * Shared by every date-valued flag so an unusable value fails loudly at the CLI
 * boundary. A filter that silently accepts garbage and then matches everything is
 * indistinguishable to the caller from a filter that did not run.
 */
export function parseDateOption(value: string, flag: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    throw new ValidationError(`Invalid ${flag} value: ${value}. Expected a date or timestamp.`);
  }
  return new Date(parsed).toISOString();
}
