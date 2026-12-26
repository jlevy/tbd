/**
 * Unit and end-to-end CLI tests for configurable issue body size limits (`limits:`).
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import * as publicApi from '../src/index.js';
import {
  DEFAULT_BODY_WARN_BYTES,
  DEFAULT_MAX_BODY_BYTES,
  MAX_CONFIGURABLE_BODY_BYTES,
  MAX_ISSUE_FILE_BYTES,
} from '../src/lib/settings.js';
import {
  checkIssueBodyFields,
  formatByteSize,
  resolveIssueBodyLimits,
  utf8ByteLength,
} from '../src/lib/issue-body-limits.js';
import { ConfigSchema, IssueSchema, LimitsConfigSchema } from '../src/lib/schemas.js';
import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { listIssues, readIssue, writeIssue } from '../src/file/storage.js';
import { BoundedFileError } from '../src/file/bounded-file.js';
import { writeAtticEntryFile } from '../src/file/attic-entry.js';
import { initConfig, readConfig, writeConfig } from '../src/file/config.js';
import { readBeadsImportFile } from '../src/cli/commands/import.js';
import { CONFIG_FILE } from '../src/lib/paths.js';
import { subprocessTestTimeout, TEST_ULIDS, testId } from './test-helpers.js';

describe('issue body limits (unit)', () => {
  it('exposes prominent 256 KiB hard default, 64 KiB warn default, 3 MiB configurable max, and 8 MiB file ceiling', () => {
    expect(DEFAULT_MAX_BODY_BYTES).toBe(256 * 1024);
    expect(DEFAULT_BODY_WARN_BYTES).toBe(64 * 1024);
    expect(MAX_CONFIGURABLE_BODY_BYTES).toBe(3 * 1024 * 1024);
    expect(MAX_ISSUE_FILE_BYTES).toBe(8 * 1024 * 1024);
    // Deprecated backward-compatibility alias remains exported with matching value.
    expect((publicApi as Record<string, unknown>).ISSUE_BODY_MAX_LENGTH).toBe(
      DEFAULT_MAX_BODY_BYTES,
    );
  });

  it('re-exports only intended body-limit constants from src/index.ts without leaking internal settings', () => {
    expect(publicApi.DEFAULT_MAX_BODY_BYTES).toBe(DEFAULT_MAX_BODY_BYTES);
    expect(publicApi.DEFAULT_BODY_WARN_BYTES).toBe(DEFAULT_BODY_WARN_BYTES);
    expect(publicApi.MAX_CONFIGURABLE_BODY_BYTES).toBe(MAX_CONFIGURABLE_BODY_BYTES);
    expect(publicApi.MAX_ISSUE_FILE_BYTES).toBe(MAX_ISSUE_FILE_BYTES);

    const exportedKeys = Object.keys(publicApi);
    for (const internalKey of [
      'YAML_LINE_WIDTH',
      'YAML_DEFAULT_STRING_TYPE',
      'YAML_DEFAULT_KEY_TYPE',
      'YAML_STRINGIFY_OPTIONS',
      'YAML_STRINGIFY_OPTIONS_COMPACT',
      'TEXT_LINE_WIDTH',
      'PAGINATION_LINE_THRESHOLD',
      'PARENT_CONTEXT_MAX_LINES',
    ]) {
      expect(exportedKeys).not.toContain(internalKey);
    }
  });

  it('measures exact UTF-8 bytes rather than UTF-16 code units', () => {
    // 100 emojis = 200 UTF-16 code units, 400 UTF-8 bytes.
    const emojiText = '😀'.repeat(100);
    expect(emojiText.length).toBe(200);
    expect(utf8ByteLength(emojiText)).toBe(400);

    // 100 CJK chars = 100 UTF-16 code units, 300 UTF-8 bytes.
    const cjkText = '中'.repeat(100);
    expect(cjkText.length).toBe(100);
    expect(utf8ByteLength(cjkText)).toBe(300);

    const limits = { maxBodyBytes: 400, bodyWarnBytes: 250 };
    const atLimit = checkIssueBodyFields({ description: emojiText, notes: cjkText }, limits);
    expect(atLimit.violations).toEqual([]);
    expect(atLimit.warnings.map((w) => w.field)).toEqual(['description', 'notes']);

    const overLimit = checkIssueBodyFields({ description: `${emojiText}a` }, limits);
    expect(overLimit.violations).toHaveLength(1);
    expect(overLimit.violations[0]!.field).toBe('description');
    expect(overLimit.violations[0]!.bytes).toBe(401);
    expect(overLimit.warnings).toEqual([]);
  });

  it('formats byte counts deterministically, including the 1 MiB rounding boundary', () => {
    expect(formatByteSize(512)).toBe('512 bytes');
    expect(formatByteSize(65_536)).toBe('65,536 bytes (64 KiB)');
    expect(formatByteSize(262_144)).toBe('262,144 bytes (256 KiB)');
    expect(formatByteSize(3 * 1024 * 1024)).toBe('3,145,728 bytes (3 MiB)');
    expect(formatByteSize(8 * 1024 * 1024)).toBe('8,388,608 bytes (8 MiB)');
    expect(formatByteSize(70_000)).toBe('70,000 bytes (~68.4 KiB)');
    expect(formatByteSize(1_048_524)).toBe('1,048,524 bytes (~1023.9 KiB)');
    expect(formatByteSize(1_048_525)).toBe('1,048,525 bytes (~1.0 MiB)');
    expect(formatByteSize(1_048_575)).toBe('1,048,575 bytes (~1.0 MiB)');
  });

  it('omits raise-limit advice when already at MAX_CONFIGURABLE_BODY_BYTES', () => {
    const belowCap = checkIssueBodyFields(
      { description: 'x'.repeat(50_001) },
      { maxBodyBytes: 50_000, bodyWarnBytes: 0 },
    );
    expect(belowCap.violations[0]!.message).toContain('tbd config set limits.max_body_bytes');

    const atCap = checkIssueBodyFields(
      { description: 'x'.repeat(MAX_CONFIGURABLE_BODY_BYTES + 1) },
      { maxBodyBytes: MAX_CONFIGURABLE_BODY_BYTES, bodyWarnBytes: 0 },
    );
    expect(atCap.violations[0]!.message).not.toContain('tbd config set limits.max_body_bytes');
    expect(atCap.violations[0]!.message).toContain('--definition-path');
  });

  it('rejects NaN, non-finite, and out-of-range bounds in checkIssueBodyFields and resolveIssueBodyLimits', () => {
    for (const badMax of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 1.5]) {
      expect(() =>
        checkIssueBodyFields({ description: 'hello' }, { maxBodyBytes: badMax, bodyWarnBytes: 0 }),
      ).toThrow(RangeError);
      expect(() => resolveIssueBodyLimits({ limits: { max_body_bytes: badMax } })).toThrow(
        RangeError,
      );
    }
    for (const badWarn of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5]) {
      expect(() =>
        checkIssueBodyFields(
          { description: 'hello' },
          { maxBodyBytes: 1000, bodyWarnBytes: badWarn },
        ),
      ).toThrow(RangeError);
      expect(() => resolveIssueBodyLimits({ limits: { body_warn_bytes: badWarn } })).toThrow(
        RangeError,
      );
    }
  });

  it('disables soft warnings when body_warn_bytes is 0 and tolerates warn > max', () => {
    const disabled = checkIssueBodyFields(
      { description: 'x'.repeat(1000) },
      { maxBodyBytes: 2000, bodyWarnBytes: 0 },
    );
    expect(disabled.violations).toEqual([]);
    expect(disabled.warnings).toEqual([]);

    const warnAboveMax = checkIssueBodyFields(
      { description: 'x'.repeat(1500) },
      { maxBodyBytes: 1000, bodyWarnBytes: 2000 },
    );
    expect(warnAboveMax.violations).toHaveLength(1);
    expect(warnAboveMax.warnings).toEqual([]);
  });

  it('validates LimitsConfigSchema bounds (capped at 3 MiB per section) and preserves unknown keys', () => {
    expect(LimitsConfigSchema.parse({})).toEqual({
      max_body_bytes: DEFAULT_MAX_BODY_BYTES,
      body_warn_bytes: DEFAULT_BODY_WARN_BYTES,
    });
    expect(
      LimitsConfigSchema.parse({
        max_body_bytes: MAX_CONFIGURABLE_BODY_BYTES,
        body_warn_bytes: MAX_CONFIGURABLE_BODY_BYTES,
        future_cap: 123,
      }),
    ).toEqual({
      max_body_bytes: MAX_CONFIGURABLE_BODY_BYTES,
      body_warn_bytes: MAX_CONFIGURABLE_BODY_BYTES,
      future_cap: 123,
    });
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: 0 }).success).toBe(false);
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: -1 }).success).toBe(false);
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: 12.5 }).success).toBe(false);
    expect(
      LimitsConfigSchema.safeParse({ max_body_bytes: MAX_CONFIGURABLE_BODY_BYTES + 1 }).success,
    ).toBe(false);
    expect(LimitsConfigSchema.safeParse({ body_warn_bytes: -1 }).success).toBe(false);
    expect(
      LimitsConfigSchema.safeParse({ body_warn_bytes: MAX_CONFIGURABLE_BODY_BYTES + 1 }).success,
    ).toBe(false);
  });

  it('populates default limits when reading configs without a limits block and writes updated compatibility comments', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tbd-limits-config-'));
    try {
      const parsed = ConfigSchema.parse({
        tbd_format: 'f08',
        tbd_version: '0.14.0',
        display: { id_prefix: 'proj' },
      });
      expect(parsed.limits).toEqual({
        max_body_bytes: DEFAULT_MAX_BODY_BYTES,
        body_warn_bytes: DEFAULT_BODY_WARN_BYTES,
      });
      expect(resolveIssueBodyLimits(parsed)).toEqual({
        maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
        bodyWarnBytes: DEFAULT_BODY_WARN_BYTES,
      });

      await initConfig(dir, '0.15.0', 'proj');
      const raw = await readFile(join(dir, CONFIG_FILE), 'utf-8');
      expect(raw).toContain('# Issue body size limits');
      expect(raw).toContain('3145728 = 3 MiB per section');
      expect(raw).toContain('skip >50,000-char beads in list/ready');
      expect(raw).toContain('limits:');
      expect(raw).toContain(`max_body_bytes: ${DEFAULT_MAX_BODY_BYTES}`);
      expect(raw).toContain(`body_warn_bytes: ${DEFAULT_BODY_WARN_BYTES}`);

      const loaded = await readConfig(dir);
      loaded.limits.max_body_bytes = 524_288;
      await writeConfig(dir, loaded);
      const reloaded = await readConfig(dir);
      expect(reloaded.limits.max_body_bytes).toBe(524_288);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('documents 3 MiB configurable max, 8 MiB file ceiling, and <= v0.14.0 silent-skip risk in packaged docs', async () => {
    const docsDir = join(__dirname, '..', 'docs');
    for (const file of ['tbd-docs.md', 'tbd-design.md']) {
      const content = await readFile(join(docsDir, file), 'utf-8');
      expect(content).toContain('3 MiB');
      expect(content).toContain('blocks');
      expect(content).toContain('tbd sync');
      expect(content).toContain('limits.max_body_bytes');
    }
  });

  it('decouples read schema from write limits, enforces 8 MiB exact cutoff, and rejects symlinks/directories', async () => {
    const largeText = 'a'.repeat(300_000);
    const issue = IssueSchema.parse({
      type: 'is',
      id: testId(TEST_ULIDS.ULID_1),
      version: 1,
      title: 'Large body issue',
      description: largeText,
      notes: largeText,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    const roundTripped = parseIssue(serializeIssue(issue));
    expect(roundTripped.description).toHaveLength(300_000);
    expect(roundTripped.notes).toHaveLength(300_000);

    const dir = await mkdtemp(join(tmpdir(), 'tbd-limits-storage-'));
    try {
      await writeIssue(dir, issue);
      const loaded = await readIssue(dir, issue.id);
      expect(loaded.description).toHaveLength(300_000);

      // Exact 8 MiB regular file succeeds (single-allocation EOF probe path).
      const exactId = testId(TEST_ULIDS.ULID_3);
      const exactTemplate = IssueSchema.parse({
        type: 'is',
        id: exactId,
        version: 1,
        title: 'Exact 8 MiB issue',
        description: 'x',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      });
      const templateLen = Buffer.byteLength(serializeIssue(exactTemplate), 'utf8');
      const exactIssue = {
        ...exactTemplate,
        description: 'x'.repeat(MAX_ISSUE_FILE_BYTES - templateLen + 1),
      };
      const exactSerialized = serializeIssue(exactIssue);
      expect(Buffer.byteLength(exactSerialized, 'utf8')).toBe(MAX_ISSUE_FILE_BYTES);
      await writeFile(join(dir, 'issues', `${exactId}.md`), exactSerialized);
      const readExact = await readIssue(dir, exactId);
      expect(readExact.id).toBe(exactId);

      // Whole-file bound (8 MiB + 1) rejects before buffering.
      const hugeId = testId(TEST_ULIDS.ULID_2);
      const hugePath = join(dir, 'issues', `${hugeId}.md`);
      await writeFile(hugePath, Buffer.alloc(MAX_ISSUE_FILE_BYTES + 1, 0x78));
      await expect(readIssue(dir, hugeId)).rejects.toThrow(/exceeds/);

      // Directory occupying an issue path fails with BoundedFileError('not-regular').
      const dirId = testId(TEST_ULIDS.ULID_4);
      await mkdir(join(dir, 'issues', `${dirId}.md`));
      await expect(readIssue(dir, dirId)).rejects.toSatisfy(
        (error: unknown) => error instanceof BoundedFileError && error.code === 'not-regular',
      );

      // Symlink to an external valid issue file is rejected by readIssue and listIssues.
      const outsidePath = join(dir, 'outside-issue.md');
      const symlinkId = testId(TEST_ULIDS.ULID_5);
      await writeFile(
        outsidePath,
        serializeIssue({ ...exactTemplate, id: symlinkId, title: 'Escaped' }),
      );
      await symlink(outsidePath, join(dir, 'issues', `${symlinkId}.md`));
      await expect(readIssue(dir, symlinkId)).rejects.toSatisfy(
        (error: unknown) => error instanceof BoundedFileError && error.code === 'not-regular',
      );

      // Symlink to /dev/zero on POSIX is rejected immediately before reading bytes.
      if (process.platform !== 'win32' && existsSync('/dev/zero')) {
        const devZeroId = testId(TEST_ULIDS.ULID_6);
        await symlink('/dev/zero', join(dir, 'issues', `${devZeroId}.md`));
        await expect(readIssue(dir, devZeroId)).rejects.toSatisfy(
          (error: unknown) => error instanceof BoundedFileError && error.code === 'not-regular',
        );
      }

      const invalid: { file: string; reason: string }[] = [];
      const listed = await listIssues(dir, {
        warnOnInvalid: false,
        onInvalidIssue: (entry) => invalid.push(entry),
      });
      expect(listed.map((i) => i.id).sort()).toEqual([issue.id, exactId].sort());
      expect(invalid.some((entry) => entry.file === `${hugeId}.md`)).toBe(true);
      expect(
        invalid.some(
          (entry) => entry.file === `${symlinkId}.md` && entry.reason.includes('not a regular'),
        ),
      ).toBe(true);
      expect(
        invalid.some(
          (entry) => entry.file === `${dirId}.md` && entry.reason.includes('not a regular'),
        ),
      ).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('returns collected soft warnings from readBeadsImportFile so callers avoid duplicate validation (C2)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tbd-import-warnings-'));
    try {
      const jsonlPath = join(dir, 'beads.jsonl');
      await writeFile(
        jsonlPath,
        `${JSON.stringify({
          id: 'imp-w1',
          title: 'Warned bead',
          description: 'w'.repeat(70_000),
          status: 'open',
          priority: 2,
          issue_type: 'task',
        })}\n`,
      );
      const snapshot = await readBeadsImportFile(jsonlPath, 'f08', {
        maxBodyBytes: 100_000,
        bodyWarnBytes: 64_000,
      });
      expect(snapshot.issues).toHaveLength(1);
      expect(snapshot.warnings).toHaveLength(1);
      expect(snapshot.warnings[0]!.field).toBe('description');
      expect(snapshot.warnings[0]!.message).toContain('imp-w1');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('issue body limits (CLI e2e)', { timeout: subprocessTestTimeout() }, () => {
  let repoDir: string;
  const tbdBin = join(__dirname, '..', 'dist', 'bin.mjs');

  interface CommandResult {
    stdout: string;
    stderr: string;
    status: number;
  }

  function runCommand(command: string, args: string[], cwd = repoDir): CommandResult {
    const result = spawnSync(command, args, {
      cwd,
      encoding: 'utf-8',
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
      maxBuffer: 16 * 1024 * 1024,
      timeout: subprocessTestTimeout(),
      killSignal: 'SIGKILL',
    });
    if (result.error || result.signal) {
      throw new Error(
        `${command} ${args.join(' ')}: status=${result.status}, signal=${result.signal}, ` +
          `error=${result.error?.message ?? 'none'}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
      );
    }
    return {
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      status: result.status ?? 1,
    };
  }

  function tbd(args: string[], cwd = repoDir): CommandResult {
    return runCommand(process.execPath, [tbdBin, ...args], cwd);
  }

  function requireOk(args: string[], cwd = repoDir): CommandResult {
    const res = tbd(args, cwd);
    if (res.status !== 0) {
      throw new Error(
        `tbd ${args.join(' ')} failed (${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
    }
    return res;
  }

  function dataSyncDirOf(cwd = repoDir): string {
    const commonDir = runCommand(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      cwd,
    ).stdout.trim();
    return join(commonDir, 'tbd', 'data-sync-worktree', '.tbd', 'data-sync');
  }

  beforeEach(async () => {
    repoDir = await mkdtemp(join(tmpdir(), 'tbd-cli-body-limits-'));
    runCommand('git', ['init', '--initial-branch=main']);
    runCommand('git', ['config', 'user.email', 'test@example.com']);
    runCommand('git', ['config', 'user.name', 'Test User']);
    runCommand('git', ['config', 'commit.gpgsign', 'false']);
    requireOk(['init', '--prefix=test']);
  });

  afterEach(async () => {
    await rm(repoDir, { recursive: true, force: true });
  });

  it('exposes limits in config show/get/set, normalizes -0/hex values, warns when warn >= max, and rejects >3 MiB', async () => {
    const show = requireOk(['config', 'show']);
    expect(show.stdout).toContain('limits:');
    expect(show.stdout).toContain(`max_body_bytes: ${DEFAULT_MAX_BODY_BYTES}`);
    expect(show.stdout).toContain(`body_warn_bytes: ${DEFAULT_BODY_WARN_BYTES}`);

    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe(
      String(DEFAULT_MAX_BODY_BYTES),
    );
    expect(requireOk(['config', 'get', 'limits.body_warn_bytes']).stdout.trim()).toBe(
      String(DEFAULT_BODY_WARN_BYTES),
    );

    // Setting max_body_bytes below body_warn_bytes emits shadowed-warning notice on dry-run and real run.
    const shadowDry = requireOk(['config', 'set', 'limits.max_body_bytes', '50000', '--dry-run']);
    expect(shadowDry.stderr).toContain('shadowed');
    const shadowReal = requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);
    expect(shadowReal.stderr).toContain('shadowed');

    // Setting body_warn_bytes to -0 normalizes to canonical 0 in output and YAML without warning.
    const negZero = requireOk(['config', 'set', 'limits.body_warn_bytes', '-0']);
    expect(negZero.stdout).toContain('Set limits.body_warn_bytes = 0');
    expect(negZero.stderr).toBe('');
    const rawConfig = await readFile(join(repoDir, CONFIG_FILE), 'utf-8');
    expect(rawConfig).toContain('body_warn_bytes: 0');
    expect(rawConfig).not.toContain('body_warn_bytes: -0');

    // Non-decimal numeric literal prints normalized decimal value.
    const hexSet = requireOk(['config', 'set', 'limits.max_body_bytes', '0x1000']);
    expect(hexSet.stdout).toContain('Set limits.max_body_bytes = 4096');
    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe('4096');

    // Ceiling is 3 MiB (3,145,728); 3,145,729 is rejected.
    requireOk(['config', 'set', 'limits.max_body_bytes', String(MAX_CONFIGURABLE_BODY_BYTES)]);
    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe(
      String(MAX_CONFIGURABLE_BODY_BYTES),
    );

    for (const bad of [
      '0',
      '-10',
      'notanumber',
      '',
      String(MAX_CONFIGURABLE_BODY_BYTES + 1),
      String(MAX_ISSUE_FILE_BYTES),
    ]) {
      const failed = tbd(['config', 'set', 'limits.max_body_bytes', bad]);
      expect(failed.status).toBe(2);
      expect(failed.stderr).toContain('Invalid value for limits.max_body_bytes');
    }
    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe(
      String(MAX_CONFIGURABLE_BODY_BYTES),
    );
  });

  it('warns on stderr above 64 KiB, allows up to 256 KiB, and rejects above 256 KiB', async () => {
    const smallPath = join(repoDir, 'small.md');
    const warnPath = join(repoDir, 'warn.md');
    const exactPath = join(repoDir, 'exact.md');
    const overPath = join(repoDir, 'over.md');

    await writeFile(smallPath, 'a'.repeat(DEFAULT_BODY_WARN_BYTES));
    await writeFile(warnPath, 'b'.repeat(DEFAULT_BODY_WARN_BYTES + 100));
    await writeFile(exactPath, 'c'.repeat(DEFAULT_MAX_BODY_BYTES));
    await writeFile(overPath, 'd'.repeat(DEFAULT_MAX_BODY_BYTES + 1));

    // At 64 KiB: no warning.
    const small = requireOk(['create', 'Small body', '--description-file', smallPath]);
    expect(small.stderr).toBe('');

    // Just above 64 KiB (and > old 50k cap): succeeds with soft stderr warning; stdout JSON stays valid.
    const warned = requireOk(['create', 'Warned body', '--description-file', warnPath, '--json']);
    const createdWarn = JSON.parse(warned.stdout) as { id: string };
    expect(createdWarn.id).toMatch(/^test-/);
    expect(warned.stderr).toContain('description');
    expect(warned.stderr).toContain('soft warning threshold');

    // --quiet suppresses soft warning.
    const quiet = requireOk(['create', 'Quiet warned', '--description-file', warnPath, '--quiet']);
    expect(quiet.stderr).toBe('');

    // Exactly 256 KiB: succeeds with warning.
    const exact = requireOk(['create', 'Exact 256 KiB', '--description-file', exactPath]);
    expect(exact.stderr).toContain('soft warning threshold');

    // Above 256 KiB: rejected cleanly with exit code 2 on both real run and --dry-run.
    for (const extraArgs of [[], ['--dry-run']]) {
      const over = tbd(['create', 'Too large', '--description-file', overPath, ...extraArgs]);
      expect(over.status).toBe(2);
      expect(over.stderr).toContain('description');
      expect(over.stderr).toContain('limits.max_body_bytes');
      expect(over.stderr).toContain('tbd config set limits.max_body_bytes');
    }
  });

  it('normalizes trailing newlines and CRLF identically across --description-file, --notes-file, and --from-file', async () => {
    requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);
    requireOk(['config', 'set', 'limits.body_warn_bytes', '0']);

    const trailingNewline = `${'a'.repeat(50_000)}\n`;
    const crlfPayload = `${'a'.repeat(49_500)}${'\r\n'.repeat(300)}z`; // 50,101 raw bytes, 49,801 LF bytes
    const nlPath = join(repoDir, 'nl.md');
    const crlfPath = join(repoDir, 'crlf.md');
    await writeFile(nlPath, trailingNewline);
    await writeFile(crlfPath, crlfPayload);

    // Both pass create --description-file.
    const createdNl = JSON.parse(
      requireOk(['create', 'Trailing NL', '--description-file', nlPath, '--json']).stdout,
    ) as { id: string };
    const createdCrlf = JSON.parse(
      requireOk(['create', 'CRLF body', '--description-file', crlfPath, '--json']).stdout,
    ) as { id: string };

    // Both pass update --description-file and --notes-file.
    requireOk(['update', createdNl.id, '--notes-file', crlfPath]);
    requireOk(['update', createdCrlf.id, '--description-file', nlPath]);

    // Persisted raw file has LF endings and exact normalized lengths.
    const shown = JSON.parse(requireOk(['show', createdNl.id, '--json']).stdout) as {
      description: string;
      notes: string;
    };
    expect(shown.description).toHaveLength(50_000);
    expect(shown.notes).toHaveLength(49_801);
    expect(shown.notes).not.toContain('\r');

    // --from-file agrees on the exact same payloads.
    const fromFilePath = join(repoDir, 'from-file.md');
    await writeFile(
      fromFilePath,
      `---\r\ntitle: From file CRLF\r\n---\r\n\r\n${trailingNewline}\r\n## Notes\r\n\r\n${crlfPayload}\r\n`,
    );
    requireOk(['update', createdNl.id, '--from-file', fromFilePath]);
  });

  it('decouples read from write, rejects >8 MiB --from-file with exit 2, and preflights combined 8 MiB serialized size on update', async () => {
    const bigPath = join(repoDir, 'big.md');
    const bigText = 'x'.repeat(280_000);
    await writeFile(bigPath, bigText);

    // Raise limit to 300 KB and create the bead.
    requireOk(['config', 'set', 'limits.max_body_bytes', '300000']);
    const created = JSON.parse(
      requireOk(['create', 'Grandfathered bead', '--description-file', bigPath, '--json']).stdout,
    ) as { id: string; internalId: string };

    // Lower limit well below the existing bead's description size.
    requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);

    // Reading, listing, and doctor all still succeed cleanly.
    const shown = JSON.parse(requireOk(['show', created.id, '--json']).stdout) as {
      description: string;
    };
    expect(shown.description).toHaveLength(280_000);
    const listed = JSON.parse(requireOk(['list', '--json']).stdout) as { id: string }[];
    expect(listed.map((i) => i.id)).toContain(created.id);
    requireOk(['doctor']);

    // Metadata-only updates and notes within the limit succeed on the grandfathered bead.
    requireOk(['update', created.id, '--priority', '1']);
    requireOk(['update', created.id, '--notes', 'Short follow-up note']);
    requireOk(['start', created.id]);

    // Updating description above the lowered limit fails with exit 2.
    const overUpdate = tbd(['update', created.id, '--description-file', bigPath]);
    expect(overUpdate.status).toBe(2);
    expect(overUpdate.stderr).toContain('limits.max_body_bytes');

    // --from-file editing title without changing description succeeds on the grandfathered bead.
    const exportPath = join(repoDir, 'export.md');
    await writeFile(
      exportPath,
      `---\ntitle: Renamed grandfathered bead\n---\n\n${bigText}\n\n## Notes\n\nShort follow-up note\n`,
    );
    requireOk(['update', created.id, '--from-file', exportPath]);
    const renamed = JSON.parse(requireOk(['show', created.id, '--json']).stdout) as {
      title: string;
      description: string;
    };
    expect(renamed.title).toBe('Renamed grandfathered bead');
    expect(renamed.description).toHaveLength(280_000);

    // --from-file modifying description above the lowered limit fails with exit 2.
    const modifiedExportPath = join(repoDir, 'export-modified.md');
    await writeFile(
      modifiedExportPath,
      `---\ntitle: Renamed grandfathered bead\n---\n\n${bigText}!\n`,
    );
    const overFromFile = tbd(['update', created.id, '--from-file', modifiedExportPath]);
    expect(overFromFile.status).toBe(2);
    expect(overFromFile.stderr).toContain('limits.max_body_bytes');

    // --from-file exceeding 8 MiB fails bounded read directly with ValidationError (exit 2, not "Failed to parse file").
    const hugeFromFilePath = join(repoDir, 'huge-export.md');
    await writeFile(hugeFromFilePath, Buffer.alloc(MAX_ISSUE_FILE_BYTES + 1024, 0x61));
    const hugeFromFile = tbd(['update', created.id, '--from-file', hugeFromFilePath]);
    expect(hugeFromFile.status).toBe(2);
    expect(hugeFromFile.stderr).toContain(`File exceeds ${MAX_ISSUE_FILE_BYTES} bytes`);
    expect(hugeFromFile.stderr).not.toContain('Failed to parse file');

    // Combined serialized >8 MiB on a grandfathered 6 MiB bead fails preflight on BOTH --dry-run and real run with exit 2.
    requireOk(['config', 'set', 'limits.max_body_bytes', String(MAX_CONFIGURABLE_BODY_BYTES)]);
    const dataSyncDir = dataSyncDirOf();
    const existingIssue = await readIssue(dataSyncDir, created.internalId);
    await writeIssue(dataSyncDir, { ...existingIssue, description: 'g'.repeat(6 * 1024 * 1024) });
    const bigNotesPath = join(repoDir, 'big-notes.md');
    await writeFile(bigNotesPath, 'n'.repeat(2_500_000));
    for (const extraArgs of [['--dry-run'], []]) {
      const overWholeFile = tbd(['update', created.id, '--notes-file', bigNotesPath, ...extraArgs]);
      expect(overWholeFile.status).toBe(2);
      expect(overWholeFile.stderr).toContain(
        `Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`,
      );
    }
    const stillUnchanged = await readIssue(dataSyncDir, created.internalId);
    expect(stillUnchanged.notes).toBe('Short follow-up note');
  });

  it('applies single-ID updates consistently across dry-run preflight and persistence (C3)', async () => {
    await mkdir(join(repoDir, 'docs'), { recursive: true });
    await writeFile(join(repoDir, 'docs', 'spec.md'), '# Spec\n');
    const parent = JSON.parse(
      requireOk(['create', 'Parent epic', '--spec', 'docs/spec.md', '--json']).stdout,
    ) as { id: string; internalId: string };
    const child = JSON.parse(
      requireOk(['create', 'Child task', '--label', 'keep', '--label', 'drop', '--json']).stdout,
    ) as { id: string; internalId: string };

    // Self-parenting cycle is rejected on BOTH --dry-run and real run.
    for (const extraArgs of [['--dry-run'], []]) {
      const cycle = tbd(['update', child.id, '--parent', child.id, ...extraArgs]);
      expect(cycle.status).toBe(2);
    }

    // Re-parenting inherits parent's spec_path, applies label add/remove, and closes cleanly.
    requireOk([
      'update',
      child.id,
      '--parent',
      parent.id,
      '--add-label',
      'added',
      '--remove-label',
      'drop',
      '--status',
      'closed',
    ]);
    const closedChild = JSON.parse(requireOk(['show', child.id, '--json']).stdout) as {
      parent_id?: string | null;
      spec_path?: string | null;
      labels: string[];
      status: string;
      closed_at?: string | null;
    };
    expect(closedChild.parent_id).toBe(parent.internalId);
    expect(closedChild.spec_path).toBe('docs/spec.md');
    expect(closedChild.labels).toEqual(['keep', 'added']);
    expect(closedChild.status).toBe('closed');
    expect(closedChild.closed_at).toBeTruthy();

    // Moving back from closed to open clears closed_at via the shared applySingleUpdates path.
    requireOk(['update', child.id, '--status', 'open']);
    const reopenedChild = JSON.parse(requireOk(['show', child.id, '--json']).stdout) as {
      status: string;
      closed_at?: string | null;
    };
    expect(reopenedChild.status).toBe('open');
    expect(reopenedChild.closed_at ?? null).toBeNull();
  });

  it('preflights pause, resume, and reopen across full batches with dry-run parity and exit code 2', async () => {
    requireOk(['config', 'set', 'limits.max_body_bytes', '1000']);
    requireOk(['config', 'set', 'limits.body_warn_bytes', '500']);

    const b1 = JSON.parse(requireOk(['create', 'Batch item 1', '--json']).stdout) as { id: string };
    const b2 = JSON.parse(requireOk(['create', 'Batch item 2', '--json']).stdout) as { id: string };

    // Put b2 near the 1000-byte notes limit; b1 remains empty.
    requireOk(['update', b2.id, '--notes', 'n'.repeat(980)]);

    // Bulk pause fails preflight on BOTH --dry-run and real run with exit 2 and leaves b1 unpaused!
    for (const extraArgs of [['--dry-run'], []]) {
      const bulkPause = tbd([
        'pause',
        b1.id,
        b2.id,
        '--reason',
        'This reason pushes b2 over 1000 bytes',
        ...extraArgs,
      ]);
      expect(bulkPause.status).toBe(2);
      expect(bulkPause.stderr).toContain(b2.id);
      expect(bulkPause.stderr).toContain('limits.max_body_bytes');
    }
    const b1AfterFailedPause = JSON.parse(requireOk(['show', b1.id, '--json']).stdout) as {
      hold?: string | null;
      notes?: string;
    };
    expect(b1AfterFailedPause.hold ?? null).toBeNull();
    expect(b1AfterFailedPause.notes).toBeUndefined();

    // Soft warning emitted on both --dry-run and real pause.
    const warnPauseDry = requireOk(['pause', b1.id, '--reason', 'w'.repeat(600), '--dry-run']);
    expect(warnPauseDry.stderr).toContain('soft warning threshold');
    const warnPauseReal = requireOk(['pause', b1.id, '--reason', 'w'.repeat(600)]);
    expect(warnPauseReal.stderr).toContain('soft warning threshold');

    // Resume overflow fails on both --dry-run and real run with exit 2.
    for (const extraArgs of [['--dry-run'], []]) {
      const overResume = tbd(['resume', b1.id, '--reason', 'r'.repeat(500), ...extraArgs]);
      expect(overResume.status).toBe(2);
      expect(overResume.stderr).toContain('limits.max_body_bytes');
    }
    requireOk(['resume', b1.id]);

    // Close both, then test bulk reopen preflight and --reason-file.
    requireOk(['close', b1.id, b2.id]);
    const reasonFile = join(repoDir, 'reopen-reason.txt');
    await writeFile(reasonFile, 'This reopen reason pushes b2 past 1000 bytes');
    for (const extraArgs of [['--dry-run'], []]) {
      const bulkReopen = tbd(['reopen', b1.id, b2.id, '--reason-file', reasonFile, ...extraArgs]);
      expect(bulkReopen.status).toBe(2);
      expect(bulkReopen.stderr).toContain(b2.id);
      expect(bulkReopen.stderr).toContain('limits.max_body_bytes');
    }
    // b1 must still be closed (no partial batch mutation).
    const b1AfterFailedReopen = JSON.parse(requireOk(['show', b1.id, '--json']).stdout) as {
      status: string;
    };
    expect(b1AfterFailedReopen.status).toBe('closed');

    // Soft warning on reopen --dry-run and real reopen.
    const warnReopenDry = requireOk(['reopen', b1.id, '--reason', 'r'.repeat(10), '--dry-run']);
    expect(warnReopenDry.stderr).toContain('soft warning threshold');
    const warnReopenReal = requireOk(['reopen', b1.id, '--reason', 'r'.repeat(10)]);
    expect(warnReopenReal.stderr).toContain('soft warning threshold');
  });

  it('preflights attic restore before dry-run and before writing reverse attic files (section cap and 8 MiB ceiling)', async () => {
    const created = JSON.parse(
      requireOk(['create', 'Attic target', '--description', 'initial', '--json']).stdout,
    ) as { id: string; internalId: string };
    const dataSyncDir = dataSyncDirOf();
    const atticDir = join(dataSyncDir, 'attic');

    // Case 1: Restoring a section above limits.max_body_bytes fails on --dry-run and real run without writing reverse attic.
    requireOk(['config', 'set', 'limits.max_body_bytes', '1000']);
    requireOk(['config', 'set', 'limits.body_warn_bytes', '500']);
    const tsOverLimit = '2026-06-01T10:00:00Z';
    await writeAtticEntryFile(atticDir, {
      entity_id: created.internalId,
      timestamp: tsOverLimit,
      field: 'description',
      lost_value: JSON.stringify('x'.repeat(1500)),
      winner_source: 'remote',
      loser_source: 'local',
      context: {
        local_version: 1,
        remote_version: 2,
        local_updated_at: tsOverLimit,
        remote_updated_at: tsOverLimit,
      },
    });
    const atticBefore1 = (await readdir(atticDir)).length;
    for (const extraArgs of [['--dry-run'], []]) {
      const res = tbd(['attic', 'restore', created.id, tsOverLimit, ...extraArgs]);
      expect(res.status).toBe(2);
      expect(res.stderr).toContain(created.id);
      expect(res.stderr).toContain('limits.max_body_bytes');
    }
    expect((await readdir(atticDir)).length).toBe(atticBefore1);

    // Case 2 (B6): Restoring a 3 MiB description onto a grandfathered 6 MiB notes bead passes section cap
    // (3 MiB <= 3 MiB) yet exceeds 8 MiB whole-file ceiling; must fail preflight on --dry-run and real run
    // with exit 2 and ZERO new reverse attic files.
    requireOk(['config', 'set', 'limits.max_body_bytes', String(MAX_CONFIGURABLE_BODY_BYTES)]);
    const stored = await readIssue(dataSyncDir, created.internalId);
    await writeIssue(dataSyncDir, { ...stored, notes: 'n'.repeat(6 * 1024 * 1024) });
    const tsOverWhole = '2026-06-01T11:00:00Z';
    await writeAtticEntryFile(atticDir, {
      entity_id: created.internalId,
      timestamp: tsOverWhole,
      field: 'description',
      lost_value: JSON.stringify('d'.repeat(MAX_CONFIGURABLE_BODY_BYTES)),
      winner_source: 'remote',
      loser_source: 'local',
      context: {
        local_version: 2,
        remote_version: 3,
        local_updated_at: tsOverWhole,
        remote_updated_at: tsOverWhole,
      },
    });
    const atticBefore2 = (await readdir(atticDir)).length;
    for (const extraArgs of [['--dry-run'], []]) {
      const res = tbd(['attic', 'restore', created.id, tsOverWhole, ...extraArgs]);
      expect(res.status).toBe(2);
      expect(res.stderr).toContain(`Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`);
    }
    expect((await readdir(atticDir)).length).toBe(atticBefore2);

    // Case 3: Soft warning emitted on both --dry-run and real restore.
    await writeIssue(dataSyncDir, { ...stored, notes: 'short' });
    const tsWarn = '2026-06-01T12:00:00Z';
    await writeAtticEntryFile(atticDir, {
      entity_id: created.internalId,
      timestamp: tsWarn,
      field: 'description',
      lost_value: JSON.stringify('w'.repeat(700)),
      winner_source: 'remote',
      loser_source: 'local',
      context: {
        local_version: 3,
        remote_version: 4,
        local_updated_at: tsWarn,
        remote_updated_at: tsWarn,
      },
    });
    const warnDry = requireOk(['attic', 'restore', created.id, tsWarn, '--dry-run']);
    expect(warnDry.stderr).toContain('soft warning threshold');
    const warnReal = requireOk(['attic', 'restore', created.id, tsWarn]);
    expect(warnReal.stderr).toContain('soft warning threshold');
  });

  it('enforces configured limits on tbd import (including --dry-run warnings and all-or-nothing 8 MiB preflight)', async () => {
    const jsonlPath = join(repoDir, 'beads.jsonl');
    const entry = {
      id: 'test-101',
      title: 'Imported 80KB bead',
      description: 'z'.repeat(80_000),
      status: 'open',
      priority: 2,
      issue_type: 'task',
    };
    await writeFile(jsonlPath, `${JSON.stringify(entry)}\n`);

    // A8: --dry-run emits soft warning on stderr.
    const dryOk = requireOk(['import', jsonlPath, '--dry-run']);
    expect(dryOk.stderr).toContain('soft warning threshold');

    // Real import succeeds under default 256 KiB limit (emits soft warning above 64 KiB).
    const ok = requireOk(['import', jsonlPath]);
    expect(ok.stderr).toContain('soft warning threshold');

    // Fails when repo lowers max_body_bytes below 80 KB.
    requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);
    const tooBig = tbd(['import', jsonlPath, '--merge']);
    expect(tooBig.status).toBe(2);
    expect(tooBig.stderr).toContain('limits.max_body_bytes');

    // B2: All-or-nothing preflight when row 2 exceeds 8 MiB whole-file ceiling even though each section <= 3 MiB.
    const freshRepo = await mkdtemp(join(tmpdir(), 'tbd-cli-import-b2-'));
    try {
      runCommand('git', ['init', '--initial-branch=main'], freshRepo);
      runCommand('git', ['config', 'user.email', 'test@example.com'], freshRepo);
      runCommand('git', ['config', 'user.name', 'Test User'], freshRepo);
      runCommand('git', ['config', 'commit.gpgsign', 'false'], freshRepo);
      requireOk(['init', '--prefix=imp'], freshRepo);
      requireOk(
        ['config', 'set', 'limits.max_body_bytes', String(MAX_CONFIGURABLE_BODY_BYTES)],
        freshRepo,
      );

      // 3 MiB description + 3 MiB notes + ~2.6 MiB labels => > 8 MiB serialized while each section <= 3 MiB.
      const bigLabels = Array.from({ length: 2600 }, (_, i) => `lbl-${i}-${'L'.repeat(1000)}`);
      const b2Jsonl = join(freshRepo, 'b2.jsonl');
      await writeFile(
        b2Jsonl,
        [
          JSON.stringify({
            id: 'imp-b1',
            title: 'Small row 1',
            status: 'open',
            issue_type: 'task',
          }),
          JSON.stringify({
            id: 'imp-b2',
            title: 'Combined >8 MiB row 2',
            description: 'd'.repeat(MAX_CONFIGURABLE_BODY_BYTES),
            notes: 'n'.repeat(MAX_CONFIGURABLE_BODY_BYTES),
            labels: bigLabels,
            status: 'open',
            issue_type: 'task',
          }),
        ].join('\n') + '\n',
      );

      for (const extraArgs of [['--dry-run'], []]) {
        const res = tbd(['import', b2Jsonl, ...extraArgs], freshRepo);
        expect(res.status).toBe(2);
        expect(res.stderr).toContain(`Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`);
      }

      // Zero issues, zero reservations written.
      const listed = JSON.parse(requireOk(['list', '--json'], freshRepo).stdout) as unknown[];
      expect(listed).toEqual([]);
      const commonDir = runCommand(
        'git',
        ['rev-parse', '--path-format=absolute', '--git-common-dir'],
        freshRepo,
      ).stdout.trim();
      expect(existsSync(join(commonDir, 'tbd', 'beads-import-pending.json'))).toBe(false);

      // C2: --merge --dry-run must also preflight merged serialized size against existing beads
      // (a 7.5 MiB row passing standalone validation that overflows 8 MiB when merged onto an
      // existing bead with a ~950 KiB inline definition must fail exit 2 on BOTH --dry-run and real run).
      const seedJsonl = join(freshRepo, 'seed.jsonl');
      await writeFile(
        seedJsonl,
        `${JSON.stringify({
          id: 'imp-m1',
          title: 'Existing merge target',
          description: 'initial',
          status: 'open',
          issue_type: 'task',
        })}\n`,
      );
      requireOk(['import', seedJsonl], freshRepo);
      const seededList = JSON.parse(requireOk(['list', '--json'], freshRepo).stdout) as {
        id: string;
        internalId: string;
      }[];
      const existingDataSyncDir = dataSyncDirOf(freshRepo);
      const seededIssue = await readIssue(existingDataSyncDir, seededList[0]!.internalId);
      await writeIssue(existingDataSyncDir, {
        ...seededIssue,
        definition: { source: 'inline', content: 'D'.repeat(950 * 1024) },
      });

      const mergeLabels = Array.from({ length: 1600 }, (_, i) => `ml-${i}-${'M'.repeat(1000)}`);
      const mergeJsonl = join(freshRepo, 'merge-overflow.jsonl');
      await writeFile(
        mergeJsonl,
        `${JSON.stringify({
          id: 'imp-m1',
          title: 'Merged >8 MiB row',
          description: 'd'.repeat(MAX_CONFIGURABLE_BODY_BYTES),
          notes: 'n'.repeat(MAX_CONFIGURABLE_BODY_BYTES),
          labels: mergeLabels,
          status: 'open',
          issue_type: 'task',
        })}\n`,
      );
      for (const extraArgs of [['--merge', '--dry-run'], ['--merge']]) {
        const res = tbd(['import', mergeJsonl, ...extraArgs], freshRepo);
        expect(res.status).toBe(2);
        expect(res.stderr).toContain(`Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`);
      }
      const afterFailedMerge = await readIssue(existingDataSyncDir, seededList[0]!.internalId);
      expect(afterFailedMerge.title).toBe('Existing merge target');
      expect(afterFailedMerge.description).toBe('initial');
    } finally {
      await rm(freshRepo, { recursive: true, force: true });
    }
  });

  it('honors configured limits.max_body_bytes in tbd setup --from-beads on an initialized repo', async () => {
    const beadsDir = join(repoDir, '.beads');
    await mkdir(beadsDir, { recursive: true });
    const jsonlPath = join(beadsDir, 'issues.jsonl');

    // Case 1: Lowered limit (50 KB) rejects 80 KB Beads row on BOTH --dry-run and real run, leaving .beads intact.
    requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);
    await writeFile(
      jsonlPath,
      `${JSON.stringify({
        id: 'test-b80',
        title: '80KB Beads issue',
        description: 'q'.repeat(80_000),
        status: 'open',
        priority: 2,
        issue_type: 'task',
      })}\n`,
    );
    for (const extraArgs of [['--dry-run'], []]) {
      const rejected = tbd(['setup', '--from-beads', '--prefix=test', '--no-gh-cli', ...extraArgs]);
      expect(rejected.status).toBe(2);
      expect(rejected.stderr).toContain('limits.max_body_bytes');
      expect(existsSync(jsonlPath)).toBe(true);
    }

    // Case 2: Raised limit (300 KB) accepts 280 KB Beads row (does NOT fail against default 256 KiB).
    requireOk(['config', 'set', 'limits.max_body_bytes', '300000']);
    await writeFile(
      jsonlPath,
      `${JSON.stringify({
        id: 'test-b280',
        title: '280KB Beads issue',
        description: 'r'.repeat(280_000),
        status: 'open',
        priority: 2,
        issue_type: 'task',
      })}\n`,
    );
    requireOk(['setup', '--from-beads', '--prefix=test', '--no-gh-cli']);
    const listed = JSON.parse(requireOk(['list', '--json']).stdout) as { title: string }[];
    expect(listed.map((i) => i.title)).toContain('280KB Beads issue');
  });

  // Standalone runtime is ~15s (three git repos + 3 MiB/5 MiB multi-clone syncs);
  // under full-suite parallel load on macOS it exceeded the 30s default timeout.
  it(
    'converges concurrent max-limit 3 MiB description + 3 MiB notes merges and aborts MERGE_HEAD cleanly on >8 MiB manual conflicts',
    async () => {
      const workspace = await mkdtemp(join(tmpdir(), 'tbd-cli-sync-b1-'));
      const bareRemote = join(workspace, 'remote.git');
      const cloneA = join(workspace, 'clone-a');
      const cloneB = join(workspace, 'clone-b');

      try {
        const requireGit = (args: string[], cwd: string) => {
          const res = runCommand('git', args, cwd);
          if (res.status !== 0) {
            throw new Error(
              `git ${args.join(' ')} failed (${res.status}):\n${res.stdout}\n${res.stderr}`,
            );
          }
          return res;
        };

        requireGit(['init', '--bare', '--initial-branch=main', bareRemote], workspace);
        requireGit(['clone', bareRemote, cloneA], workspace);
        for (const args of [
          ['config', 'user.email', 'a@example.com'],
          ['config', 'user.name', 'Clone A'],
          ['config', 'commit.gpgsign', 'false'],
        ]) {
          requireGit(args, cloneA);
        }
        await writeFile(join(cloneA, 'README.md'), '# test\n');
        requireGit(['add', 'README.md'], cloneA);
        requireGit(['commit', '-m', 'init'], cloneA);
        requireGit(['push', '-u', 'origin', 'main'], cloneA);

        requireOk(['init', '--prefix=syn'], cloneA);
        requireOk(
          ['config', 'set', 'limits.max_body_bytes', String(MAX_CONFIGURABLE_BODY_BYTES)],
          cloneA,
        );
        requireOk(['config', 'set', 'limits.body_warn_bytes', '0'], cloneA);
        requireGit(['add', '.tbd/config.yml', '.tbd/.gitignore'], cloneA);
        requireGit(['commit', '-m', 'add tbd config'], cloneA);
        requireGit(['push', 'origin', 'main'], cloneA);

        const created = JSON.parse(
          requireOk(['create', 'Concurrent merge bead', '--json'], cloneA).stdout,
        ) as { id: string; internalId: string };
        requireOk(['sync'], cloneA);

        requireGit(['clone', bareRemote, cloneB], workspace);
        for (const args of [
          ['config', 'user.email', 'b@example.com'],
          ['config', 'user.name', 'Clone B'],
          ['config', 'commit.gpgsign', 'false'],
        ]) {
          requireGit(args, cloneB);
        }
        requireOk(['sync'], cloneB);

        // Part 1: Concurrent 3 MiB description (Clone A) + 3 MiB notes (Clone B) converges cleanly (~6 MiB < 8 MiB).
        const desc3m = join(cloneA, 'desc3m.md');
        const notes3m = join(cloneB, 'notes3m.md');
        await writeFile(desc3m, 'D'.repeat(MAX_CONFIGURABLE_BODY_BYTES));
        await writeFile(notes3m, 'N'.repeat(MAX_CONFIGURABLE_BODY_BYTES));

        requireOk(['update', created.id, '--description-file', desc3m], cloneA);
        requireOk(['sync'], cloneA);
        requireOk(['update', created.id, '--notes-file', notes3m], cloneB);
        requireOk(['sync'], cloneB);

        const merged = JSON.parse(requireOk(['show', created.id, '--json'], cloneB).stdout) as {
          description: string;
          notes: string;
        };
        expect(merged.description).toHaveLength(MAX_CONFIGURABLE_BODY_BYTES);
        expect(merged.notes).toHaveLength(MAX_CONFIGURABLE_BODY_BYTES);

        // Part 2: Forced manual >8 MiB conflict (Clone A changes ONLY description to 5 MiB,
        // Clone B changes ONLY notes to 5 MiB from a shared small base) fails loudly during
        // three-way merge AND aborts the in-progress merge so MERGE_HEAD does not wedge Clone B.
        const created2 = JSON.parse(
          requireOk(['create', 'Forced >8 MiB merge bead', '--json'], cloneA).stdout,
        ) as { id: string; internalId: string };
        requireOk(['sync'], cloneA);
        requireOk(['sync'], cloneB);

        const dataSyncA = dataSyncDirOf(cloneA);
        const dataSyncB = dataSyncDirOf(cloneB);
        const issueA = await readIssue(dataSyncA, created2.internalId);
        const issueB = await readIssue(dataSyncB, created2.internalId);
        await writeIssue(dataSyncA, {
          ...issueA,
          description: 'X'.repeat(5 * 1024 * 1024),
          version: issueA.version + 1,
          updated_at: '2026-12-26T05:00:00Z',
        });
        requireOk(['sync'], cloneA);

        await writeIssue(dataSyncB, {
          ...issueB,
          notes: 'Y'.repeat(5 * 1024 * 1024),
          version: issueB.version + 1,
          updated_at: '2026-12-26T05:01:00Z',
        });
        const failedSync = tbd(['sync'], cloneB);
        expect(failedSync.status).not.toBe(0);
        expect(failedSync.stderr).toContain(
          `Serialized issue exceeds ${MAX_ISSUE_FILE_BYTES} bytes`,
        );

        // Verify MERGE_HEAD was aborted cleanly inside Clone B's data-sync worktree!
        const worktreeB = join(
          runCommand(
            'git',
            ['rev-parse', '--path-format=absolute', '--git-common-dir'],
            cloneB,
          ).stdout.trim(),
          'tbd',
          'data-sync-worktree',
        );
        const mergeHeadCheck = runCommand(
          'git',
          ['-C', worktreeB, 'rev-parse', '--verify', 'MERGE_HEAD'],
          cloneB,
        );
        expect(mergeHeadCheck.status).not.toBe(0);
        // Confirm subsequent `tbd sync --status` and `tbd doctor` are NOT wedged.
        requireOk(['sync', '--status'], cloneB);
        requireOk(['doctor'], cloneB);
      } finally {
        await rm(workspace, { recursive: true, force: true });
      }
    },
    subprocessTestTimeout(60_000),
  );
});
