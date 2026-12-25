/**
 * Unit and end-to-end CLI tests for configurable issue body size limits (`limits:`).
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  DEFAULT_BODY_WARN_BYTES,
  DEFAULT_MAX_BODY_BYTES,
  MAX_ISSUE_FILE_BYTES,
} from '../src/lib/settings.js';
import {
  checkIssueBodyFields,
  formatByteSize,
  resolveIssueBodyLimits,
  utf8ByteLength,
} from '../src/lib/issue-body-limits.js';
import {
  ConfigSchema,
  ISSUE_BODY_MAX_LENGTH,
  IssueSchema,
  LimitsConfigSchema,
} from '../src/lib/schemas.js';
import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { listIssues, readIssue, writeIssue } from '../src/file/storage.js';
import { initConfig, readConfig, writeConfig } from '../src/file/config.js';
import { CONFIG_FILE } from '../src/lib/paths.js';
import { subprocessTestTimeout, TEST_ULIDS, testId } from './test-helpers.js';

describe('issue body limits (unit)', () => {
  it('exposes prominent 256 KiB hard default, 64 KiB warn default, and 8 MiB file ceiling', () => {
    expect(DEFAULT_MAX_BODY_BYTES).toBe(256 * 1024);
    expect(DEFAULT_BODY_WARN_BYTES).toBe(64 * 1024);
    expect(MAX_ISSUE_FILE_BYTES).toBe(8 * 1024 * 1024);
    expect(ISSUE_BODY_MAX_LENGTH).toBe(DEFAULT_MAX_BODY_BYTES);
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

  it('formats byte counts deterministically', () => {
    expect(formatByteSize(512)).toBe('512 bytes');
    expect(formatByteSize(65_536)).toBe('65,536 bytes (64 KiB)');
    expect(formatByteSize(262_144)).toBe('262,144 bytes (256 KiB)');
    expect(formatByteSize(8 * 1024 * 1024)).toBe('8,388,608 bytes (8 MiB)');
    expect(formatByteSize(70_000)).toBe('70,000 bytes (~68.4 KiB)');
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

  it('validates LimitsConfigSchema bounds and preserves unknown keys', () => {
    expect(LimitsConfigSchema.parse({})).toEqual({
      max_body_bytes: DEFAULT_MAX_BODY_BYTES,
      body_warn_bytes: DEFAULT_BODY_WARN_BYTES,
    });
    expect(
      LimitsConfigSchema.parse({ max_body_bytes: 50_000, body_warn_bytes: 0, future_cap: 123 }),
    ).toEqual({
      max_body_bytes: 50_000,
      body_warn_bytes: 0,
      future_cap: 123,
    });
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: 0 }).success).toBe(false);
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: -1 }).success).toBe(false);
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: 12.5 }).success).toBe(false);
    expect(LimitsConfigSchema.safeParse({ max_body_bytes: MAX_ISSUE_FILE_BYTES + 1 }).success).toBe(
      false,
    );
    expect(LimitsConfigSchema.safeParse({ body_warn_bytes: -1 }).success).toBe(false);
    expect(
      LimitsConfigSchema.safeParse({ body_warn_bytes: MAX_ISSUE_FILE_BYTES + 1 }).success,
    ).toBe(false);
  });

  it('populates default limits when reading configs without a limits block and writes comments', async () => {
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

  it('decouples read schema from write limits while enforcing the 8 MiB whole-file storage ceiling', async () => {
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

      const listed = await listIssues(dir);
      expect(listed).toHaveLength(1);
      expect(listed[0]!.description).toHaveLength(300_000);

      // Whole-file bound (8 MiB) still protects readIssue and listIssues.
      const hugeId = testId(TEST_ULIDS.ULID_2);
      const hugePath = join(dir, 'issues', `${hugeId}.md`);
      await writeFile(hugePath, Buffer.alloc(MAX_ISSUE_FILE_BYTES + 1, 0x78));

      await expect(readIssue(dir, hugeId)).rejects.toThrow(/exceeds/);
      const invalid: { file: string; reason: string }[] = [];
      const afterHuge = await listIssues(dir, {
        warnOnInvalid: false,
        onInvalidIssue: (entry) => invalid.push(entry),
      });
      expect(afterHuge).toHaveLength(1);
      expect(invalid).toHaveLength(1);
      expect(invalid[0]!.file).toBe(`${hugeId}.md`);
      expect(invalid[0]!.reason).toContain('exceeds');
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

  function tbd(args: string[]): CommandResult {
    return runCommand(process.execPath, [tbdBin, ...args]);
  }

  function requireOk(args: string[]): CommandResult {
    const res = tbd(args);
    if (res.status !== 0) {
      throw new Error(
        `tbd ${args.join(' ')} failed (${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
    }
    return res;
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

  it('exposes limits in config show/get/set and rejects invalid values', () => {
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

    requireOk(['config', 'set', 'limits.max_body_bytes', '300000']);
    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe('300000');

    requireOk(['config', 'set', 'limits.body_warn_bytes', '0']);
    expect(requireOk(['config', 'get', 'limits.body_warn_bytes']).stdout.trim()).toBe('0');

    for (const bad of ['0', '-10', 'notanumber', '', String(MAX_ISSUE_FILE_BYTES + 1)]) {
      const failed = tbd(['config', 'set', 'limits.max_body_bytes', bad]);
      expect(failed.status).not.toBe(0);
      expect(failed.stderr).toContain('Invalid value for limits.max_body_bytes');
    }
    expect(requireOk(['config', 'get', 'limits.max_body_bytes']).stdout.trim()).toBe('300000');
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

    // Above 256 KiB: rejected cleanly on both real run and --dry-run.
    for (const extraArgs of [[], ['--dry-run']]) {
      const over = tbd(['create', 'Too large', '--description-file', overPath, ...extraArgs]);
      expect(over.status).not.toBe(0);
      expect(over.stderr).toContain('description');
      expect(over.stderr).toContain('limits.max_body_bytes');
      expect(over.stderr).toContain('tbd config set limits.max_body_bytes');
    }
  });

  it('decouples read from write when limits.max_body_bytes is raised and later lowered', async () => {
    const bigPath = join(repoDir, 'big.md');
    const bigText = 'x'.repeat(280_000);
    await writeFile(bigPath, bigText);

    // Raise limit to 300 KB and create the bead.
    requireOk(['config', 'set', 'limits.max_body_bytes', '300000']);
    const created = JSON.parse(
      requireOk(['create', 'Grandfathered bead', '--description-file', bigPath, '--json']).stdout,
    ) as { id: string };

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

    // Updating description above the lowered limit fails.
    const overUpdate = tbd(['update', created.id, '--description-file', bigPath]);
    expect(overUpdate.status).not.toBe(0);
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

    // --from-file modifying description above the lowered limit fails.
    const modifiedExportPath = join(repoDir, 'export-modified.md');
    await writeFile(
      modifiedExportPath,
      `---\ntitle: Renamed grandfathered bead\n---\n\n${bigText}!\n`,
    );
    const overFromFile = tbd(['update', created.id, '--from-file', modifiedExportPath]);
    expect(overFromFile.status).not.toBe(0);
    expect(overFromFile.stderr).toContain('limits.max_body_bytes');

    // Pausing/reopening with a reason that pushes notes past max_body_bytes is rejected.
    const nearLimitNotes = join(repoDir, 'near-limit-notes.md');
    await writeFile(nearLimitNotes, 'n'.repeat(49_995));
    requireOk(['update', created.id, '--notes-file', nearLimitNotes]);
    const overPause = tbd(['pause', created.id, '--reason', 'This pushes notes past 50,000 bytes']);
    expect(overPause.status).not.toBe(0);
    expect(overPause.stderr).toContain('notes');
  });

  it('enforces configured limits.max_body_bytes during tbd import', async () => {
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

    // Succeeds under default 256 KiB limit (emits soft warning above 64 KiB).
    const ok = requireOk(['import', jsonlPath]);
    expect(ok.stderr).toContain('soft warning threshold');

    // Fails when repo lowers max_body_bytes below 80 KB.
    requireOk(['config', 'set', 'limits.max_body_bytes', '50000']);
    const tooBig = tbd(['import', jsonlPath, '--merge']);
    expect(tooBig.status).not.toBe(0);
    expect(tooBig.stderr).toContain('limits.max_body_bytes');
  });
});
