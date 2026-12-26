/**
 * Pure, node-free helpers for enforcing configurable issue body size limits.
 *
 * Limits apply per body section (`description` or `notes`) in UTF-8 bytes and
 * are enforced on write/import only. Reads remain bounded by the whole-file
 * safety ceiling (`MAX_ISSUE_FILE_BYTES`, 8 MiB) so changing `limits.*` never
 * hides existing beads.
 */

import {
  DEFAULT_BODY_WARN_BYTES,
  DEFAULT_MAX_BODY_BYTES,
  MAX_CONFIGURABLE_BODY_BYTES,
} from './settings.js';

const BYTES_PER_KIB = 1024;
const BYTES_PER_MIB = BYTES_PER_KIB * 1024;

export type IssueBodyField = 'description' | 'notes';

export interface IssueBodyLimits {
  /** Hard write limit in UTF-8 bytes per body section (`description` or `notes`). */
  maxBodyBytes: number;
  /** Soft warning threshold in UTF-8 bytes per body section (`0` disables warnings). */
  bodyWarnBytes: number;
}

export interface IssueBodyLimitViolation {
  field: IssueBodyField;
  bytes: number;
  maxBytes: number;
  message: string;
}

export interface IssueBodyLimitWarning {
  field: IssueBodyField;
  bytes: number;
  warnBytes: number;
  maxBytes: number;
  message: string;
}

export interface IssueBodyLimitCheckResult {
  violations: IssueBodyLimitViolation[];
  warnings: IssueBodyLimitWarning[];
}

export interface IssueBodyLimitConfigSource {
  limits?: {
    max_body_bytes?: number;
    body_warn_bytes?: number;
  };
}

const utf8Encoder = new TextEncoder();

/** Return the exact UTF-8 byte length of a string (node-free). */
export function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

function assertValidMaxBodyBytes(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`maxBodyBytes must be a positive safe integer, got ${value}`);
  }
  return value;
}

function assertValidBodyWarnBytes(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`bodyWarnBytes must be a nonnegative safe integer, got ${value}`);
  }
  return value;
}

function formatGroupedInteger(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Format a byte count deterministically for CLI errors and warnings. */
export function formatByteSize(bytes: number): string {
  const exact = `${formatGroupedInteger(bytes)} bytes`;
  if (bytes >= BYTES_PER_MIB && bytes % BYTES_PER_MIB === 0) {
    return `${exact} (${bytes / BYTES_PER_MIB} MiB)`;
  }
  if (bytes >= BYTES_PER_KIB && bytes % BYTES_PER_KIB === 0) {
    return `${exact} (${bytes / BYTES_PER_KIB} KiB)`;
  }
  if (bytes >= BYTES_PER_MIB) {
    return `${exact} (~${(bytes / BYTES_PER_MIB).toFixed(1)} MiB)`;
  }
  if (bytes >= BYTES_PER_KIB) {
    const kib = (bytes / BYTES_PER_KIB).toFixed(1);
    if (kib === '1024.0') {
      return `${exact} (~1.0 MiB)`;
    }
    return `${exact} (~${kib} KiB)`;
  }
  return exact;
}

/** Resolve effective issue body limits from config, falling back to compile-time defaults. */
export function resolveIssueBodyLimits(
  config?: IssueBodyLimitConfigSource | null,
): IssueBodyLimits {
  const maxBodyBytes =
    config?.limits?.max_body_bytes === undefined
      ? DEFAULT_MAX_BODY_BYTES
      : assertValidMaxBodyBytes(config.limits.max_body_bytes);
  const bodyWarnBytes =
    config?.limits?.body_warn_bytes === undefined
      ? DEFAULT_BODY_WARN_BYTES
      : assertValidBodyWarnBytes(config.limits.body_warn_bytes);
  return { maxBodyBytes, bodyWarnBytes };
}

/**
 * Evaluate `description` and/or `notes` against the repository's write limits.
 *
 * Returns violations (above `maxBodyBytes`) and soft warnings (above
 * `bodyWarnBytes` when warnings are enabled and within the hard cap).
 */
export function checkIssueBodyFields(
  fields: { description?: string | null; notes?: string | null },
  limits: IssueBodyLimits,
  options?: { label?: string },
): IssueBodyLimitCheckResult {
  assertValidMaxBodyBytes(limits.maxBodyBytes);
  assertValidBodyWarnBytes(limits.bodyWarnBytes);

  const violations: IssueBodyLimitViolation[] = [];
  const warnings: IssueBodyLimitWarning[] = [];
  const prefix = options?.label ? `${options.label}: ` : '';

  for (const field of ['description', 'notes'] as const) {
    const value = fields[field];
    if (typeof value !== 'string' || value.length === 0) {
      continue;
    }
    const bytes = utf8ByteLength(value);
    if (bytes > limits.maxBodyBytes) {
      const remediation =
        limits.maxBodyBytes >= MAX_CONFIGURABLE_BODY_BYTES
          ? 'Move large documents into a committed file (link with --definition-path or docs), ' +
            'or use --definition-file (up to 1 MiB).'
          : 'Move large documents into a committed file (link with --definition-path or docs), ' +
            'use --definition-file (up to 1 MiB), or raise the limit with ' +
            '`tbd config set limits.max_body_bytes <bytes>`.';
      violations.push({
        field,
        bytes,
        maxBytes: limits.maxBodyBytes,
        message:
          `${prefix}${field} is ${formatByteSize(bytes)}, exceeding limits.max_body_bytes ` +
          `(${formatByteSize(limits.maxBodyBytes)}). ${remediation}`,
      });
    } else if (limits.bodyWarnBytes > 0 && bytes > limits.bodyWarnBytes) {
      warnings.push({
        field,
        bytes,
        warnBytes: limits.bodyWarnBytes,
        maxBytes: limits.maxBodyBytes,
        message:
          `${prefix}${field} is ${formatByteSize(bytes)} (soft warning threshold: ` +
          `${formatByteSize(limits.bodyWarnBytes)}; hard limit: ` +
          `${formatByteSize(limits.maxBodyBytes)}). Consider storing large living documents ` +
          `in the repo (--definition-path, docs, or spec_path), or adjust ` +
          `limits.body_warn_bytes in .tbd/config.yml.`,
      });
    }
  }

  return { violations, warnings };
}
