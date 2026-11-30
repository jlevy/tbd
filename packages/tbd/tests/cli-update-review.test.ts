/** Selected-file publication and transition clocks for review-bearing field updates. */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Command } from 'commander';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { updateCommand } from '../src/cli/commands/update.js';
import { reviewCommand } from '../src/cli/commands/review.js';
import { closeCommand } from '../src/cli/commands/close.js';
import { reopenCommand } from '../src/cli/commands/reopen.js';
import * as time from '../src/utils/time-utils.js';
import * as errors from '../src/cli/lib/errors.js';
import * as storage from '../src/file/storage.js';
import {
  addIdMapping,
  generateUniqueShortId,
  loadIdMapping,
  saveIdMapping,
} from '../src/file/id-mapping.js';
import { extractUlidFromInternalId, generateInternalId } from '../src/lib/ids.js';
import type { Issue } from '../src/lib/types.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
const program = new Command()
  .option('--json')
  .option('--dry-run')
  .addCommand(updateCommand)
  .addCommand(reviewCommand)
  .addCommand(closeCommand)
  .addCommand(reopenCommand);
let repo: string;
let dataDir: string;
const realRead = storage.readIssueSnapshot;
const realWrite = storage.writeIssue;

async function create(title: string, overrides: Partial<Issue> = {}): Promise<Issue> {
  const id = generateInternalId();
  const mapping = await loadIdMapping(dataDir);
  addIdMapping(mapping, extractUlidFromInternalId(id), generateUniqueShortId(mapping));
  await saveIdMapping(dataDir, mapping);
  const issue: Issue = {
    type: 'is',
    id,
    title,
    kind: 'task',
    status: 'open',
    priority: 2,
    version: 1,
    created_at: '2026-11-30T00:00:00.000Z',
    updated_at: '2026-11-30T00:00:00.000Z',
    labels: [],
    dependencies: [],
    ...overrides,
  };
  await realWrite(dataDir, issue);
  return issue;
}

async function run(command: string, args: string[]): Promise<void> {
  const init = vi.spyOn(errors, 'requireInit').mockResolvedValue(repo);
  const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const stderr = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await program.parseAsync([command, ...args, '--json'], { from: 'user' });
  } finally {
    init.mockRestore();
    output.mockRestore();
    stderr.mockRestore();
  }
}

const update = (args: string[]) => run('update', args);

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-update-review-'));
  for (const args of [
    ['init', '-q', '.'],
    ['config', 'user.email', 'test@example.com'],
    ['config', 'user.name', 'Test'],
    ['commit', '-q', '--allow-empty', '-m', 'init'],
  ]) {
    execFileSync('git', args, { cwd: repo });
  }
  execFileSync(process.execPath, [BIN, 'init', '--prefix=rev'], { cwd: repo, stdio: 'pipe' });
  dataDir = join(repo, '.git', 'tbd', 'data-sync-worktree', '.tbd', 'data-sync');
}, 120_000);

afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('selected snapshots for review updates', () => {
  it.each(['single', 'bulk', 'file'] as const)(
    'binds %s review writes to all selected snapshots',
    async (mode) => {
      const issues = [await create(`Selected ${mode}`)];
      if (mode === 'bulk') {
        issues.push(await create('Selected bulk second'));
      }
      const ids = issues.map((issue) => issue.id);
      const selected = new Map<string, storage.IssueFileSnapshot>();
      vi.spyOn(storage, 'readIssueSnapshot').mockImplementation(async (...args) => {
        const snapshot = await realRead(...args);
        selected.set(snapshot.id, snapshot);
        return snapshot;
      });
      const writes = vi
        .spyOn(storage, 'writeIssue')
        .mockImplementation(async (dir, issue, expected) => {
          expect(selected.size).toBe(issues.length);
          expect(expected).toBe(selected.get(issue.id));
          expect(expected?.id).toBe(issue.id);
          expect(expected?.maxBytes).toBe(storage.REVIEW_MAX_ISSUE_BYTES);
          return realWrite(dir, issue, expected);
        });
      const file = join(repo, 'review-edit.md');
      const args = async (review: 'pending' | 'none') => {
        if (mode !== 'file') {
          return [...ids, '--review', review];
        }
        await writeFile(file, `---\nreview: ${review === 'none' ? 'null' : review}\n---\n`);
        return [...ids, '--from-file', file];
      };
      await update(await args('pending'));
      const pending = await storage.readIssue(dataDir, ids[0]!);
      expect(pending.review).toBe('pending');
      expect(pending.review_changed_at).toBe(pending.updated_at);
      const transition = pending.review_changed_at;
      await update(await args('pending'));
      expect((await storage.readIssue(dataDir, ids[0]!)).review_changed_at).toBe(transition);
      await update(await args('none'));
      for (const id of ids) {
        const cleared = await storage.readIssue(dataDir, id);
        expect(cleared.review ?? null).toBeNull();
        expect(cleared.review_changed_at).toBe(cleared.updated_at);
      }
      expect(writes).toHaveBeenCalledTimes(issues.length * 3);
    },
  );

  it.each([false, true])(
    'preflights every selected file before bulk writes (ignore-missing=%s)',
    async (ignoreMissing) => {
      const first = await create('Preflight first');
      const second = await create('Preflight second');
      const before = await storage.readIssue(dataDir, first.id);
      vi.spyOn(storage, 'readIssueSnapshot').mockImplementation(async (...args) => {
        if (args[1] === second.id) {
          throw new Error('EIO: selected record unavailable');
        }
        return realRead(...args);
      });
      const writes = vi.spyOn(storage, 'writeIssue');
      await expect(
        update([
          first.id,
          second.id,
          '--review',
          'pending',
          ...(ignoreMissing ? ['--ignore-missing'] : []),
        ]),
      ).rejects.toThrow('selected record unavailable');
      expect(writes).not.toHaveBeenCalled();
      expect(await storage.readIssue(dataDir, first.id)).toEqual(before);
    },
  );

  it('retains per-target results when a later conditional publication fails', async () => {
    const first = await create('Published first');
    const second = await create('Failed second');
    const before = await storage.readIssue(dataDir, second.id);
    vi.spyOn(storage, 'writeIssue').mockImplementation(async (dir, issue, expected) => {
      expect(expected?.id).toBe(issue.id);
      if (issue.id === second.id) {
        throw new Error('EIO: conditional publication unavailable');
      }
      return realWrite(dir, issue, expected);
    });
    await expect(update([first.id, second.id, '--review', 'pending'])).rejects.toThrow(
      '1 of 2 attempted update writes failed',
    );
    expect((await storage.readIssue(dataDir, first.id)).review).toBe('pending');
    expect(await storage.readIssue(dataDir, second.id)).toEqual(before);
  });

  it('preflights all display mappings before publishing a review update', async () => {
    const first = await create('Mapped first');
    const second = await create('Unmapped second');
    const mappingPath = join(dataDir, 'mappings', 'ids.yml');
    const original = await readFile(mappingPath, 'utf-8');
    const before = await storage.readIssue(dataDir, first.id);
    await writeFile(
      mappingPath,
      original
        .split('\n')
        .filter((line) => !line.includes(second.id.slice(3)))
        .join('\n'),
    );
    const writes = vi.spyOn(storage, 'writeIssue');
    try {
      for (const ids of [[second.id], [first.id, second.id]]) {
        await expect(update([...ids, '--review', 'pending'])).rejects.toThrow(
          'No short ID mapping',
        );
      }
      expect(writes).not.toHaveBeenCalled();
      expect(await storage.readIssue(dataDir, first.id)).toEqual(before);
    } finally {
      await writeFile(mappingPath, original);
    }
  });

  it('binds an implicit pending terminal clear and stamps only the transition', async () => {
    const issue = await create('Implicit clear', {
      review: 'pending',
      review_changed_at: '2026-11-30T00:00:00.000Z',
    });
    const writes = vi.spyOn(storage, 'writeIssue');
    await update([issue.id, '--status', 'closed']);
    expect(writes.mock.calls[0]?.[2]?.id).toBe(issue.id);
    const closed = await storage.readIssue(dataDir, issue.id);
    expect(closed.review ?? null).toBeNull();
    expect(closed.review_changed_at).toBe(closed.updated_at);
  });

  it('retains ordinary I/O and the transition timestamp for unrelated edits', async () => {
    const issue = await create('Unrelated edit', {
      review: 'pending',
      review_changed_at: '2026-11-30T00:00:00.000Z',
    });
    const reads = vi.spyOn(storage, 'readIssueSnapshot');
    const writes = vi.spyOn(storage, 'writeIssue');
    await update([issue.id, '--priority', '1']);
    expect(reads).not.toHaveBeenCalled();
    expect(writes.mock.calls[0]?.[2]).toBeUndefined();
    const edited = await storage.readIssue(dataDir, issue.id);
    expect(edited.priority).toBe(1);
    expect(edited.review_changed_at).toBe(issue.review_changed_at);
  });

  it('keeps unrelated bulk and YAML edits on ordinary I/O without changing the review clock', async () => {
    const first = await create('Unrelated bulk first', {
      review: 'pending',
      review_changed_at: '2026-11-30T00:00:00.000Z',
    });
    const second = await create('Unrelated bulk second', {
      review: 'pending',
      review_changed_at: '2026-11-30T00:00:00.000Z',
    });
    const reads = vi.spyOn(storage, 'readIssueSnapshot');
    const writes = vi.spyOn(storage, 'writeIssue');
    await update([first.id, second.id, '--priority', '1', '--add-label', 'ordinary']);
    const file = join(repo, 'ordinary-edit.md');
    await writeFile(file, '---\npriority: 3\n---\n');
    await update([first.id, '--from-file', file]);
    expect(reads).not.toHaveBeenCalled();
    expect(writes.mock.calls.every((call) => call[2] === undefined)).toBe(true);
    for (const original of [first, second]) {
      const edited = await storage.readIssue(dataDir, original.id);
      expect(edited.labels).toContain('ordinary');
      expect(edited.review).toBe('pending');
      expect(edited.review_changed_at).toBe(original.review_changed_at);
    }
  });

  it('does not add a transition timestamp when an already-clear field is cleared', async () => {
    const issue = await create('Already clear');
    await update([issue.id, '--review', 'none']);
    expect((await storage.readIssue(dataDir, issue.id)).review_changed_at).toBeUndefined();
  });
});

describe('review outcome clocks across lifecycle writers', () => {
  it('advances a reviewed bead through rejection, later close/reopen, and explicit status transitions', async () => {
    const issue = await create('Review history');
    let timestamp = '2026-11-30T01:00:00.000Z';
    vi.spyOn(time, 'now').mockImplementation(() => timestamp);
    const expectClock = async (expected: string) => {
      const stored = await storage.readIssue(dataDir, issue.id);
      expect(stored.review_changed_at).toBe(expected);
      expect(stored.updated_at).toBe(timestamp);
    };
    await run('review', ['request', issue.id]);
    await expectClock(timestamp);
    timestamp = '2026-11-30T02:00:00.000Z';
    await run('review', ['reject', issue.id, '--reason', 'Rework']);
    await expectClock(timestamp);
    timestamp = '2026-11-30T03:00:00.000Z';
    await run('close', [issue.id]);
    await expectClock(timestamp);
    timestamp = '2026-11-30T04:00:00.000Z';
    await run('reopen', [issue.id]);
    await expectClock(timestamp);
    timestamp = '2026-11-30T05:00:00.000Z';
    await update([issue.id, '--status', 'closed']);
    await expectClock(timestamp);
    timestamp = '2026-11-30T06:00:00.000Z';
    await update([issue.id, '--status', 'open']);
    await expectClock(timestamp);
    timestamp = '2026-11-30T07:00:00.000Z';
    await update([
      issue.id,
      '--title',
      'Still reblocked',
      '--notes',
      'Context',
      '--add-label',
      'context',
      '--status',
      'in_progress',
    ]);
    await expectClock('2026-11-30T06:00:00.000Z');
    timestamp = '2026-11-30T08:00:00.000Z';
    await update([issue.id, '--review', 'pending']);
    await expectClock(timestamp);
    timestamp = '2026-11-30T09:00:00.000Z';
    await update([
      issue.id,
      '--status',
      'open',
      '--title',
      'Still pending',
      '--add-label',
      'pending',
    ]);
    await expectClock('2026-11-30T08:00:00.000Z');
  });

  it('leaves never-reviewed close, reopen, and status edits without a review clock', async () => {
    const issue = await create('Never reviewed');
    for (const [command, args] of [
      ['close', [issue.id]],
      ['reopen', [issue.id]],
      ['update', [issue.id, '--status', 'closed']],
      ['update', [issue.id, '--status', 'open']],
    ] as const) {
      await run(command, [...args]);
      expect((await storage.readIssue(dataDir, issue.id)).review_changed_at).toBeUndefined();
    }
  });
});
