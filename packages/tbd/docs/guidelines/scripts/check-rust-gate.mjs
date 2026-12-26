#!/usr/bin/env node
/* global console */
// @ts-check

/**
 * Enforce Rust quality-gate contracts that are easy to implement incorrectly in shell.
 *
 * The commands verify that every Cargo workspace member declares a lint policy and
 * that the required cross-compilation targets are present before running Clippy. Local
 * mode reports unavailable targets as explicit skips; strict CI mode rejects any skip.
 *
 * `tbd setup` syncs this reference helper into `.tbd/docs/guidelines/scripts/`, which is
 * gitignored. Copy and commit it into your repository (for example,
 * `scripts/check-rust-gate.mjs`) so both local verification and clean CI checkouts run
 * the exact same versioned script.
 *
 * This file remains dependency-free JavaScript because projects copy it into Rust and
 * polyglot repositories that may not compile TypeScript. It is checked as strictly typed
 * JavaScript in the tbd repository. The narrow parser avoids making Commander.js a
 * runtime requirement for projects that use only this reference helper.
 *
 * Successful plans and results go to stdout. Diagnostics go to stderr. Invalid command
 * usage exits 2; a failed gate or child process exits 1.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** @typedef {'local' | 'strict'} GateMode */
/** @typedef {'lint-policy' | 'cross-targets' | 'plan-cross-targets'} GateCommand */

/**
 * @typedef {object} CliOptions
 * @property {string | undefined} manifestPath Cargo manifest used for metadata or Clippy.
 * @property {string | undefined} metadataFile Precomputed Cargo metadata used by tests.
 * @property {string | undefined} mode Strict CI enforcement or local target discovery.
 * @property {string[]} targets Rust target triples required by the support contract.
 * @property {string[] | undefined} installed Explicit installed-target set used by plan tests.
 * @property {boolean} allFeatures Whether Cargo should enable every feature.
 * @property {boolean} noDefaultFeatures Whether Cargo should disable default features.
 * @property {string[]} features Named Cargo features to enable.
 * @property {boolean} help Whether to print command help without running a gate.
 */

/** @typedef {{ id: string, manifest_path: string }} CargoPackage */

/**
 * @typedef {object} CargoMetadata
 * @property {string[]} workspace_members Cargo package IDs included in the workspace.
 * @property {CargoPackage[]} packages Packages returned by `cargo metadata`.
 */

/**
 * @typedef {object} CrossTargetPlan
 * @property {string[]} selected Required targets available on this runner.
 * @property {string[]} missing Required targets unavailable on this runner.
 */

/**
 * @typedef {{ type: 'bool', value: boolean }} TomlBool
 * @typedef {{ type: 'table', entries: Array<{ path: string[], value: TomlValue }> }} TomlTable
 * @typedef {{ type: 'other' }} TomlOther
 * @typedef {TomlBool | TomlTable | TomlOther} TomlValue
 */

/** Exit statuses distinguish invalid invocation from a gate that ran and failed. */
const EXIT_STATUS = Object.freeze({
  success: 0,
  operationalFailure: 1,
  usageError: 2,
});

/** Generous capture limit for `cargo metadata` on large workspaces (64 MiB). */
const CAPTURE_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

/** Options permitted for each subcommand so misplaced flags fail fast instead of being ignored. */
/** @type {Record<GateCommand, ReadonlySet<string>>} */
const ALLOWED_OPTIONS = {
  'lint-policy': new Set(['--manifest-path', '--metadata-file', '--help']),
  'cross-targets': new Set([
    '--manifest-path',
    '--mode',
    '--target',
    '--all-features',
    '--no-default-features',
    '--features',
    '--help',
  ]),
  'plan-cross-targets': new Set([
    '--mode',
    '--expected',
    '--installed',
    '--all-features',
    '--no-default-features',
    '--features',
    '--help',
  ]),
};

/** Invalid CLI input that should return the conventional usage-error status. */
class UsageError extends Error {}

/**
 * Stop a gate after an operational or contract failure.
 *
 * @param {string} message User-visible failure with enough context to locate the cause.
 * @returns {never}
 */
function fail(message) {
  throw new Error(message);
}

/**
 * Stop before running a gate because the command line is invalid.
 *
 * @param {string} message Specific option or command defect.
 * @returns {never}
 */
function failUsage(message) {
  throw new UsageError(message);
}

/** @param {unknown} error */
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Split a comma-separated option value and reject empty lists such as `,`.
 *
 * @param {string} value
 * @param {string} option
 */
function splitCsv(value, option) {
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) {
    failUsage(`${option} requires at least one non-empty value`);
  }
  return items;
}

/**
 * Validate an option value from either `--flag=value` or `--flag value`.
 *
 * @param {string[]} args
 * @param {number} index
 * @param {string} option
 * @param {string | undefined} inlineValue
 * @returns {{ value: string, consumedNext: boolean }}
 */
function nextOptionValue(args, index, option, inlineValue) {
  if (inlineValue !== undefined) {
    if (inlineValue.trim() === '') {
      failUsage(`${option} requires a non-empty value`);
    }
    return { value: inlineValue, consumedNext: false };
  }
  const value = args[index + 1];
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    failUsage(`${option} requires a value`);
  }
  return { value, consumedNext: true };
}

/**
 * Parse the dependency-free command surface into one explicit option record,
 * rejecting options that do not belong to the selected subcommand.
 *
 * @param {GateCommand} command
 * @param {string[]} args Arguments after the subcommand.
 * @returns {CliOptions}
 */
function parseOptions(command, args) {
  const allowed = ALLOWED_OPTIONS[command];

  /** @type {CliOptions} */
  const options = {
    manifestPath: undefined,
    metadataFile: undefined,
    mode: undefined,
    targets: [],
    installed: undefined,
    allFeatures: false,
    noDefaultFeatures: false,
    features: [],
    help: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const rawArg = args[index];
    if (rawArg === undefined) {
      fail('argument traversal exceeded the parsed command line');
    }

    let option = rawArg;
    /** @type {string | undefined} */
    let inlineValue;
    if (rawArg.startsWith('--')) {
      const equalsIndex = rawArg.indexOf('=');
      if (equalsIndex !== -1) {
        option = rawArg.slice(0, equalsIndex);
        inlineValue = rawArg.slice(equalsIndex + 1);
      }
    }

    if (!allowed.has(option)) {
      if (
        option === '--manifest-path' ||
        option === '--metadata-file' ||
        option === '--mode' ||
        option === '--target' ||
        option === '--expected' ||
        option === '--installed' ||
        option === '--all-features' ||
        option === '--no-default-features' ||
        option === '--features'
      ) {
        failUsage(`${option} is not valid for ${command}`);
      }
      failUsage(`unknown option: ${option}`);
    }

    switch (option) {
      case '--manifest-path': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.manifestPath = parsed.value;
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--metadata-file': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.metadataFile = parsed.value;
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--mode': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.mode = parsed.value;
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--target': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.targets.push(parsed.value.trim());
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--expected': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.targets.push(...splitCsv(parsed.value, option));
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--installed': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.installed = splitCsv(parsed.value, option);
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--all-features':
        if (inlineValue !== undefined) {
          failUsage(`${option} does not take a value`);
        }
        options.allFeatures = true;
        break;
      case '--no-default-features':
        if (inlineValue !== undefined) {
          failUsage(`${option} does not take a value`);
        }
        options.noDefaultFeatures = true;
        break;
      case '--features': {
        const parsed = nextOptionValue(args, index, option, inlineValue);
        options.features.push(...splitCsv(parsed.value, option));
        if (parsed.consumedNext) {
          index += 1;
        }
        break;
      }
      case '--help':
        if (inlineValue !== undefined) {
          failUsage(`${option} does not take a value`);
        }
        options.help = true;
        break;
      default:
        failUsage(`unknown option: ${option}`);
    }
  }
  return options;
}

/**
 * Run one required tool without a shell and capture its stdout.
 *
 * @param {string} command Executable resolved by the caller's pinned toolchain.
 * @param {string[]} args Argument array passed without shell interpolation.
 * @param {string} cwd Working directory for the child process.
 */
function runCapture(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: CAPTURE_MAX_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) {
    fail(`${command} failed to start: ${result.error.message}`);
  }
  if (result.status === null) {
    fail(`${command} terminated by ${result.signal ?? 'an unknown signal'}`);
  }
  if (result.status !== EXIT_STATUS.success) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    fail(`${command} exited ${result.status}${detail ? `:\n${detail}` : ''}`);
  }
  return result.stdout;
}

/**
 * Run one required tool without a shell and stream stdout/stderr live.
 *
 * Streaming avoids buffering large compiler/Clippy diagnostics in memory and preserves
 * live progress output in CI logs.
 *
 * @param {string} command Executable resolved by the caller's pinned toolchain.
 * @param {string[]} args Argument array passed without shell interpolation.
 * @param {string} cwd Working directory for the child process.
 */
function runStreaming(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (result.error) {
    fail(`${command} failed to start: ${result.error.message}`);
  }
  if (result.status === null) {
    fail(`${command} terminated by ${result.signal ?? 'an unknown signal'}`);
  }
  if (result.status !== EXIT_STATUS.success) {
    fail(`${command} exited ${result.status}`);
  }
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return typeof value === 'object' && value !== null;
}

/** @param {unknown} value @returns {value is string[]} */
function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Parse and validate only the Cargo metadata fields this gate trusts.
 *
 * JSON is untyped input even under `checkJs`; validating here prevents malformed or
 * partial metadata from becoming an empty, falsely passing workspace.
 *
 * @param {string} content
 * @param {string} source Description of the file or command that produced the JSON.
 * @returns {CargoMetadata}
 */
function parseCargoMetadata(content, source) {
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    fail(`failed to parse Cargo metadata from ${source}: ${errorMessage(error)}`);
  }

  if (!isRecord(parsed)) {
    fail(`Cargo metadata from ${source} must be a JSON object`);
  }

  const workspaceMembers = parsed.workspace_members;
  if (!isStringArray(workspaceMembers)) {
    fail(`Cargo metadata from ${source} has no string workspace_members array`);
  }

  const packageValues = parsed.packages;
  if (!Array.isArray(packageValues)) {
    fail(`Cargo metadata from ${source} has no packages array`);
  }

  const packages = packageValues.map((value, index) => {
    if (
      !isRecord(value) ||
      typeof value.id !== 'string' ||
      typeof value.manifest_path !== 'string'
    ) {
      fail(`Cargo metadata from ${source} has an invalid package at index ${index}`);
    }
    return { id: value.id, manifest_path: value.manifest_path };
  });

  return { workspace_members: workspaceMembers, packages };
}

/**
 * Load Cargo metadata from an injected fixture or from the requested manifest.
 *
 * @param {CliOptions} options
 * @returns {CargoMetadata}
 */
function loadMetadata(options) {
  if (options.manifestPath !== undefined && options.metadataFile !== undefined) {
    failUsage('--manifest-path cannot be combined with --metadata-file');
  }

  if (options.metadataFile) {
    const metadataFile = resolve(options.metadataFile);
    return parseCargoMetadata(readFileSync(metadataFile, 'utf8'), metadataFile);
  }

  const manifestPath = resolve(options.manifestPath ?? 'Cargo.toml');
  const stdout = runCapture(
    'cargo',
    ['metadata', '--locked', '--format-version=1', '--no-deps', '--manifest-path', manifestPath],
    dirname(manifestPath),
  );
  return parseCargoMetadata(stdout, 'cargo metadata');
}

/**
 * Minimal dependency-free TOML v1.0 scanner used to inspect `[lints]` declarations
 * accurately without false positives from comments or strings.
 */
class TomlScanner {
  /** @param {string} content */
  constructor(content) {
    this.input = content.startsWith('\uFEFF') ? content.slice(1) : content;
    this.pos = 0;
    this.len = this.input.length;
  }

  /** @param {string} prefix */
  peek(prefix) {
    return this.input.startsWith(prefix, this.pos);
  }

  skipHorizontalWhitespace() {
    while (this.pos < this.len) {
      const ch = this.input[this.pos];
      if (ch === ' ' || ch === '\t') {
        this.pos += 1;
      } else {
        break;
      }
    }
  }

  skipWhitespaceAndComments() {
    while (this.pos < this.len) {
      const ch = this.input[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.pos += 1;
      } else if (ch === '#') {
        this.skipToNextLine();
      } else {
        break;
      }
    }
  }

  skipToNextLine() {
    while (this.pos < this.len) {
      const ch = this.input[this.pos];
      this.pos += 1;
      if (ch === '\n') {
        break;
      }
    }
  }

  /** @returns {string} */
  readBasicString() {
    if (this.peek('"""')) {
      this.pos += 3;
      if (this.peek('\r\n')) {
        this.pos += 2;
      } else if (this.peek('\n')) {
        this.pos += 1;
      }
      let out = '';
      while (this.pos < this.len) {
        const ch = this.input[this.pos];
        if (ch === '\\') {
          this.pos += 1;
          if (this.pos < this.len) {
            const next = this.input[this.pos];
            if (next === ' ' || next === '\t' || next === '\r' || next === '\n') {
              // Line-ending backslash trims whitespace and newlines until next non-whitespace.
              while (this.pos < this.len) {
                const ws = this.input[this.pos];
                if (ws === ' ' || ws === '\t' || ws === '\r' || ws === '\n') {
                  this.pos += 1;
                } else {
                  break;
                }
              }
            } else {
              out += this.readEscape();
            }
          }
        } else if (this.peek('"""')) {
          let quotes = 0;
          while (this.pos + quotes < this.len && this.input[this.pos + quotes] === '"') {
            quotes += 1;
          }
          const extra = Math.min(quotes - 3, 2);
          out += '"'.repeat(extra);
          this.pos += extra + 3;
          return out;
        } else {
          out += ch ?? '';
          this.pos += 1;
        }
      }
      return out;
    }

    // Single-line basic string.
    this.pos += 1;
    let out = '';
    while (this.pos < this.len) {
      const ch = this.input[this.pos];
      if (ch === '\\') {
        this.pos += 1;
        if (this.pos < this.len) {
          out += this.readEscape();
        }
      } else if (ch === '"') {
        this.pos += 1;
        return out;
      } else if (ch === '\n') {
        return out;
      } else {
        out += ch ?? '';
        this.pos += 1;
      }
    }
    return out;
  }

  readEscape() {
    const ch = this.input[this.pos++];
    switch (ch) {
      case 'b':
        return '\b';
      case 't':
        return '\t';
      case 'n':
        return '\n';
      case 'f':
        return '\f';
      case 'r':
        return '\r';
      case '"':
        return '"';
      case '\\':
        return '\\';
      case 'u':
      case 'U': {
        const width = ch === 'u' ? 4 : 8;
        const digits = this.input.slice(this.pos, this.pos + width);
        const codePoint = Number.parseInt(digits, 16);
        if (
          digits.length !== width ||
          !/^[0-9A-Fa-f]+$/u.test(digits) ||
          codePoint > 0x10ffff ||
          (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ) {
          return ch;
        }
        this.pos += width;
        return String.fromCodePoint(codePoint);
      }
      default:
        return ch ?? '';
    }
  }

  /** @returns {string} */
  readLiteralString() {
    if (this.peek("'''")) {
      this.pos += 3;
      if (this.peek('\r\n')) {
        this.pos += 2;
      } else if (this.peek('\n')) {
        this.pos += 1;
      }
      let out = '';
      while (this.pos < this.len) {
        if (this.peek("'''")) {
          let quotes = 0;
          while (this.pos + quotes < this.len && this.input[this.pos + quotes] === "'") {
            quotes += 1;
          }
          const extra = Math.min(quotes - 3, 2);
          out += "'".repeat(extra);
          this.pos += extra + 3;
          return out;
        }
        out += this.input.charAt(this.pos);
        this.pos += 1;
      }
      return out;
    }

    // Single-line literal string.
    this.pos += 1;
    let out = '';
    while (this.pos < this.len) {
      const ch = this.input[this.pos];
      if (ch === "'") {
        this.pos += 1;
        return out;
      }
      if (ch === '\n') {
        return out;
      }
      out += ch ?? '';
      this.pos += 1;
    }
    return out;
  }

  /** @returns {string | null} */
  readKeySegment() {
    this.skipHorizontalWhitespace();
    if (this.pos >= this.len) {
      return null;
    }
    const ch = this.input[this.pos];
    if (ch === '"') {
      if (this.peek('"""')) {
        return null;
      }
      return this.readBasicString();
    }
    if (ch === "'") {
      if (this.peek("'''")) {
        return null;
      }
      return this.readLiteralString();
    }
    const start = this.pos;
    while (this.pos < this.len) {
      const c = this.input[this.pos];
      if (
        c !== undefined &&
        ((c >= 'A' && c <= 'Z') ||
          (c >= 'a' && c <= 'z') ||
          (c >= '0' && c <= '9') ||
          c === '_' ||
          c === '-')
      ) {
        this.pos += 1;
      } else {
        break;
      }
    }
    return this.pos > start ? this.input.slice(start, this.pos) : null;
  }

  /** @returns {string[] | null} */
  readDottedKey() {
    const first = this.readKeySegment();
    if (first === null) {
      return null;
    }
    const segments = [first];
    while (this.pos < this.len) {
      this.skipHorizontalWhitespace();
      if (this.input[this.pos] !== '.') {
        break;
      }
      this.pos += 1;
      const next = this.readKeySegment();
      if (next === null) {
        return null;
      }
      segments.push(next);
    }
    return segments;
  }

  /** @returns {TomlValue} */
  readValue() {
    this.skipHorizontalWhitespace();
    if (this.pos >= this.len) {
      return { type: 'other' };
    }
    const ch = this.input[this.pos];
    if (ch === '"') {
      this.readBasicString();
      return { type: 'other' };
    }
    if (ch === "'") {
      this.readLiteralString();
      return { type: 'other' };
    }
    if (ch === '[') {
      this.skipArray();
      return { type: 'other' };
    }
    if (ch === '{') {
      return this.readInlineTable();
    }
    const start = this.pos;
    while (this.pos < this.len) {
      const c = this.input[this.pos];
      if (
        c === ' ' ||
        c === '\t' ||
        c === '\r' ||
        c === '\n' ||
        c === '#' ||
        c === ',' ||
        c === '}' ||
        c === ']'
      ) {
        break;
      }
      this.pos += 1;
    }
    const raw = this.input.slice(start, this.pos);
    if (raw === 'true') {
      return { type: 'bool', value: true };
    }
    if (raw === 'false') {
      return { type: 'bool', value: false };
    }
    return { type: 'other' };
  }

  skipArray() {
    this.pos += 1;
    while (this.pos < this.len) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.len) {
        return;
      }
      const ch = this.input[this.pos];
      if (ch === ']') {
        this.pos += 1;
        return;
      }
      if (ch === ',') {
        this.pos += 1;
        continue;
      }
      const before = this.pos;
      this.readValue();
      if (this.pos === before) {
        this.pos += 1;
      }
    }
  }

  /** @returns {TomlTable} */
  readInlineTable() {
    this.pos += 1;
    /** @type {Array<{ path: string[], value: TomlValue }>} */
    const entries = [];
    while (this.pos < this.len) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.len) {
        break;
      }
      const ch = this.input[this.pos];
      if (ch === '}') {
        this.pos += 1;
        break;
      }
      if (ch === ',') {
        this.pos += 1;
        continue;
      }
      const before = this.pos;
      const key = this.readDottedKey();
      this.skipHorizontalWhitespace();
      if (key && this.input[this.pos] === '=') {
        this.pos += 1;
        const value = this.readValue();
        entries.push({ path: key, value });
      } else if (this.pos === before) {
        this.pos += 1;
      }
    }
    return { type: 'table', entries };
  }
}

/**
 * Return true when a key-value entry under `lints` declares at least one active policy.
 *
 * Accepts `[lints] workspace = true`, `[lints.<tool>]` tables with at least one lint key,
 * `lints.workspace = true`, `lints = { workspace = true }`, and inline tool tables with
 * keys. Rejects empty `[lints]`, empty `[lints.<tool>]`, and `workspace = false`.
 *
 * @param {string[]} subPath Path segments below `lints`.
 * @param {TomlValue} value Parsed TOML value.
 * @returns {boolean}
 */
function hasActiveLintEntry(subPath, value) {
  if (subPath.length === 0) {
    return (
      value.type === 'table' &&
      value.entries.some((entry) => hasActiveLintEntry(entry.path, entry.value))
    );
  }
  if (subPath[0] === 'workspace') {
    return subPath.length === 1 && value.type === 'bool' && value.value;
  }
  if (subPath.length === 1) {
    return (
      value.type === 'table' &&
      value.entries.some((entry) => hasActiveLintEntry([...subPath, ...entry.path], entry.value))
    );
  }
  if (value.type === 'table') {
    return value.entries.length > 0;
  }
  return true;
}

/** @param {string} content */
function manifestDeclaresLintPolicy(content) {
  const scanner = new TomlScanner(content);
  /** @type {string[]} */
  let currentTable = [];
  let currentIsArrayTable = false;

  while (scanner.pos < scanner.len) {
    scanner.skipWhitespaceAndComments();
    if (scanner.pos >= scanner.len) {
      break;
    }

    const before = scanner.pos;
    if (scanner.peek('[[')) {
      scanner.pos += 2;
      const key = scanner.readDottedKey();
      scanner.skipHorizontalWhitespace();
      if (key && scanner.peek(']]')) {
        scanner.pos += 2;
        currentTable = key;
        currentIsArrayTable = true;
      }
      scanner.skipToNextLine();
      continue;
    }

    if (scanner.peek('[')) {
      scanner.pos += 1;
      const key = scanner.readDottedKey();
      scanner.skipHorizontalWhitespace();
      if (key && scanner.peek(']')) {
        scanner.pos += 1;
        currentTable = key;
        currentIsArrayTable = false;
      }
      scanner.skipToNextLine();
      continue;
    }

    const key = scanner.readDottedKey();
    scanner.skipHorizontalWhitespace();
    if (key && scanner.peek('=')) {
      scanner.pos += 1;
      const value = scanner.readValue();
      if (!currentIsArrayTable) {
        const fullPath = [...currentTable, ...key];
        if (fullPath[0] === 'lints' && hasActiveLintEntry(fullPath.slice(1), value)) {
          return true;
        }
      }
    } else if (scanner.pos === before) {
      scanner.skipToNextLine();
    }
  }

  return false;
}

/**
 * Return each workspace manifest that lacks a `[lints]` or `[lints.*]` policy.
 *
 * An empty workspace is rejected here because an empty result must not make this gate
 * indistinguishable from a fully checked workspace.
 *
 * @param {CargoMetadata} metadata
 */
function missingLintPolicies(metadata) {
  const members = new Set(metadata.workspace_members);
  const packages = metadata.packages.filter((pkg) => members.has(pkg.id));
  if (packages.length === 0) {
    fail('cargo metadata returned no workspace member packages');
  }

  return packages
    .filter((pkg) => !manifestDeclaresLintPolicy(readFileSync(pkg.manifest_path, 'utf8')))
    .map((pkg) => pkg.manifest_path)
    .sort();
}

/** @param {string} value @returns {value is GateMode} */
function isGateMode(value) {
  return value === 'local' || value === 'strict';
}

/**
 * Select installed required targets and enforce the strict-versus-local skip contract.
 *
 * @param {string[]} expectedTargets Targets promised by the project's support policy.
 * @param {string[]} installedTargets Targets reported by rustup on this runner.
 * @param {string} mode
 * @returns {CrossTargetPlan}
 */
function planCrossTargets(expectedTargets, installedTargets, mode) {
  if (!isGateMode(mode)) {
    failUsage(`--mode must be local or strict, got: ${mode}`);
  }
  const expected = [...new Set(expectedTargets)].sort();
  if (expected.length === 0) {
    failUsage('at least one expected target is required');
  }
  const installed = new Set(installedTargets);
  const selected = expected.filter((target) => installed.has(target));
  const missing = expected.filter((target) => !installed.has(target));
  if (mode === 'strict' && missing.length > 0) {
    fail(`required Rust targets are not installed: ${missing.join(', ')}`);
  }
  return { selected, missing };
}

/**
 * Build the exact Cargo feature arguments for one declared support combination.
 *
 * @param {CliOptions} options
 */
function cargoFeatureArgs(options) {
  const features = [...new Set(options.features)].sort();
  if (options.allFeatures && (options.noDefaultFeatures || features.length > 0)) {
    failUsage('--all-features cannot be combined with --no-default-features or --features');
  }
  if (options.allFeatures) {
    return ['--all-features'];
  }

  const args = [];
  if (options.noDefaultFeatures) {
    args.push('--no-default-features');
  }
  if (features.length > 0) {
    args.push('--features', features.join(','));
  }
  return args;
}

/**
 * Verify that every Cargo workspace member opts into an explicit lint policy.
 *
 * @param {CliOptions} options
 */
function checkLintPolicy(options) {
  const missing = missingLintPolicies(loadMetadata(options));
  if (missing.length > 0) {
    for (const manifest of missing) {
      console.error(`NO LINT POLICY: ${manifest}`);
    }
    fail(`${missing.length} workspace member(s) have no [lints] policy`);
  }
  console.log('Rust lint policy: every workspace member declares [lints]');
}

/**
 * Return rustup's installed target set for the toolchain active at `cwd`.
 *
 * Running rustup inside the manifest directory ensures `rust-toolchain.toml` overrides
 * in that repository control which toolchain's installed targets are inspected.
 *
 * @param {string} cwd Working directory containing the target Cargo manifest.
 */
function installedRustTargets(cwd) {
  return runCapture('rustup', ['target', 'list', '--installed'], cwd)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Print every selected target and every local-mode skip for an auditable gate log.
 *
 * @param {CrossTargetPlan} plan
 */
function printTargetPlan(plan) {
  for (const target of plan.selected) {
    console.log(`LINT TARGET: ${target}`);
  }
  for (const target of plan.missing) {
    console.log(`SKIP TARGET: ${target}`);
  }
}

/**
 * Plan required cross targets and optionally execute Clippy for every selected target.
 *
 * @param {CliOptions} options
 * @param {boolean} execute False for the deterministic planning command used in tests.
 */
function checkCrossTargets(options, execute) {
  const mode = options.mode ?? 'strict';
  const manifestPath = resolve(options.manifestPath ?? 'Cargo.toml');
  const manifestDir = dirname(manifestPath);
  const installed = execute ? installedRustTargets(manifestDir) : (options.installed ?? []);
  const plan = planCrossTargets(options.targets, installed, mode);
  const featureArgs = cargoFeatureArgs(options);
  printTargetPlan(plan);

  if (!execute) {
    return;
  }
  if (mode === 'local' && plan.selected.length === 0) {
    console.log('No optional cross-target lint ran; install a listed target to enable it locally.');
    return;
  }

  for (const target of plan.selected) {
    runStreaming(
      'cargo',
      [
        'clippy',
        '--locked',
        '--workspace',
        '--all-targets',
        ...featureArgs,
        '--manifest-path',
        manifestPath,
        '--target',
        target,
        '--',
        '-D',
        'warnings',
      ],
      manifestDir,
    );
  }
}

/** Complete command and option help for this standalone gate helper. */
function usage() {
  return `Usage:
  check-rust-gate.mjs lint-policy [--manifest-path <Cargo.toml> | --metadata-file <cargo-metadata.json>]
  check-rust-gate.mjs cross-targets --mode strict|local --target <triple> [...]
    [--manifest-path <Cargo.toml>]
    [--all-features | [--no-default-features] [--features <csv>]]
  check-rust-gate.mjs plan-cross-targets --mode strict|local
    --expected <csv> --installed <csv>
    [--all-features | [--no-default-features] [--features <csv>]]

Commands:
  lint-policy        Fail unless every workspace member declares an active [lints] policy.
  cross-targets      Plan targets via rustup, then run Clippy once for every selected target.
  plan-cross-targets Print the target plan without invoking Cargo or rustup; intended for tests.

Options:
  --mode <mode>           strict rejects missing targets; local reports explicit skips.
  --target <triple>       Add one required target to cross-targets.
  --expected <csv>        Add required targets to plan-cross-targets.
  --installed <csv>       Supply installed targets to plan-cross-targets.
  --manifest-path <path>  Select the Cargo manifest; defaults to ./Cargo.toml.
  --metadata-file <path>  Read saved Cargo metadata instead of invoking Cargo.
  --all-features          Run the supported all-feature combination.
  --no-default-features   Disable Cargo's default features for this combination.
  --features <csv>        Enable the named feature combination.
  --help                  Print this help and exit successfully.

Options that accept a value may be passed as either \`--flag value\` or \`--flag=value\`.

Exit status:
  0  The requested plan or gate completed successfully.
  1  A gate contract, input file, or required child process failed.
  2  Invalid command usage exits before any gate runs.

Use strict mode in CI. Local mode is discovery-only and may skip missing targets.`;
}

/**
 * Dispatch exactly one gate command after parsing and validating its options.
 *
 * @param {string[]} args User arguments after the Node executable and script path.
 */
function main(args) {
  const [command, ...optionArgs] = args;
  if (command === undefined || command === 'help' || command === '--help') {
    console.log(usage());
    return;
  }

  if (
    command !== 'lint-policy' &&
    command !== 'cross-targets' &&
    command !== 'plan-cross-targets'
  ) {
    failUsage(`unknown command: ${command}\n\n${usage()}`);
  }

  const options = parseOptions(command, optionArgs);
  if (options.help) {
    console.log(usage());
    return;
  }

  switch (command) {
    case 'lint-policy':
      checkLintPolicy(options);
      break;
    case 'cross-targets':
      checkCrossTargets(options, true);
      break;
    case 'plan-cross-targets':
      if (!options.installed) {
        failUsage('plan-cross-targets requires --installed');
      }
      checkCrossTargets(options, false);
      break;
  }
}

/**
 * Resolve symlinks when comparing the entry script path so invoking the gate through a
 * symlinked workspace or binary path still executes `main()`.
 *
 * @param {string} path
 */
function canonicalPath(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export { cargoFeatureArgs, manifestDeclaresLintPolicy, missingLintPolicies, planCrossTargets };

const entryPath = process.argv[1];
if (entryPath && canonicalPath(entryPath) === canonicalPath(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode =
      error instanceof UsageError ? EXIT_STATUS.usageError : EXIT_STATUS.operationalFailure;
  }
}
