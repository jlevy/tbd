/** Beads reimports preserve native data and refuse incomplete source or destination state. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { resolveDataSyncDir } from '../src/lib/paths.js';
import type { Issue } from '../src/lib/types.js';
import { subprocessTestTimeout } from './test-helpers.js';

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let repo: string;
let dataDir: string;

function tbd(args: string[]): string {
  return execFileSync(process.execPath, [BIN, ...args], { cwd: repo, encoding: 'utf8' }).trim();
}

function fails(args: string[]): string {
  const result = spawnSync(process.execPath, [BIN, ...args], { cwd: repo, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stdout).not.toContain('Import complete');
  return `${result.stdout}${result.stderr}`;
}

async function source(id: string, fields: Record<string, unknown> = {}): Promise<string> {
  const path = join(repo, 'incoming.jsonl');
  await writeFile(
    path,
    JSON.stringify({
      id,
      title: 'Imported work',
      status: 'open',
      issue_type: 'task',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      ...fields,
    }) + '\n',
  );
  return path;
}

async function imported(id: string): Promise<{ path: string; issue: Issue }> {
  for (const file of await readdir(join(dataDir, 'issues'))) {
    if (!file.endsWith('.md')) {
      continue;
    }
    const path = join(dataDir, 'issues', file);
    const issue = parseIssue(await readFile(path, 'utf8'));
    if ((issue.extensions?.beads as { original_id?: string } | undefined)?.original_id === id) {
      return { path, issue };
    }
  }
  throw new Error(`No imported issue for ${id}`);
}

async function snapshot(): Promise<Record<string, string>> {
  const files = [
    join(repo, '.tbd/config.yml'),
    join(dataDir, 'mappings/ids.yml'),
    ...(await readdir(join(dataDir, 'issues'))).map((file) => join(dataDir, 'issues', file)),
  ];
  return Object.fromEntries(
    await Promise.all(files.map(async (file) => [file, await readFile(file, 'utf8')] as const)),
  );
}

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-import-safety-'));
  for (const args of [
    ['init', '-q'],
    ['config', 'user.email', 'test@example.com'],
    ['config', 'user.name', 'Test'],
    ['config', 'commit.gpgsign', 'false'],
    ['commit', '-q', '--allow-empty', '-m', 'init'],
  ]) {
    execFileSync('git', args, { cwd: repo });
  }
  tbd(['init', '--prefix=test']);
  dataDir = await resolveDataSyncDir(repo);
}, 120_000);

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('safe Beads reimport', { timeout: subprocessTestTimeout() }, () => {
  it.each([
    {
      id: 'src-inln',
      definition: { source: 'inline', text: '\uFEFF---\r\n## Notes\r\n\r\n' },
      merge: false,
    },
    {
      id: 'src-link',
      definition: { source: 'file', path: 'docs/design.md', branch: 'main' },
      merge: true,
    },
    {
      id: 'src-futr',
      definition: { source: 'future', ref: { opaque: ['keep', 42] } },
      merge: true,
    },
  ])('preserves native and opaque fields on $id', async ({ id, definition, merge }) => {
    tbd(['import', await source(id)]);
    const original = await imported(id);
    const native = {
      ...original.issue,
      definition,
      delegate: 'agent',
      refs: [{ kind: 'pr', url: 'https://example.com/review' }],
      future_native: { opaque: true },
      extensions: { ...original.issue.extensions, native: { keep: true } },
    };
    await writeFile(original.path, serializeIssue(native));
    const path = await source(id, {
      title: 'Updated upstream',
      updated_at: merge ? '2025-01-01T00:00:00Z' : '2099-01-01T00:00:00Z',
    });
    tbd(['import', path, ...(merge ? ['--merge'] : [])]);
    const next = (await imported(id)).issue;
    expect(next.id).toBe(native.id);
    expect(next.version).toBe(native.version + 1);
    expect(next.title).toBe('Updated upstream');
    expect(next.definition).toEqual(definition);
    expect(next.delegate).toBe('agent');
    expect(next.refs).toEqual(native.refs);
    expect(next.future_native).toEqual(native.future_native);
    expect(next.extensions?.native).toEqual({ keep: true });
    expect(next.approval ?? null).toBeNull();
  });

  it('refuses invalid source rows and f09 kinds before changing any stored state', async () => {
    tbd(['import', await source('src-seed')]);
    const path = await source('new-valid');
    const valid = await readFile(path, 'utf8');
    for (const row of [
      'not json',
      '{}',
      JSON.stringify({ id: 'new-dec', title: 'Decision', type: 'decision' }),
      Buffer.from('{"id":"new-bad","title":"BrokenUTF8"}').map((byte) =>
        byte === 0x42 ? 0xff : byte,
      ),
    ]) {
      await writeFile(
        path,
        Buffer.concat([
          Buffer.from(valid),
          typeof row === 'string' ? Buffer.from(row) : row,
          Buffer.from('\n'),
        ]),
      );
      const before = await snapshot();
      fails(['import', path]);
      expect(await snapshot()).toEqual(before);
    }
  });

  it('refuses unreadable destination records and mappings before changing the prefix', async () => {
    tbd(['import', await source('src-heal')]);
    tbd(['import', await source('src-badg')]);
    const path = await source('src-heal', { updated_at: '2099-02-01T00:00:00Z' });
    const damaged = await imported('src-badg');
    const configPath = join(repo, '.tbd/config.yml');
    await writeFile(
      configPath,
      (await readFile(configPath, 'utf8')).replace('id_prefix: src', 'id_prefix: dest'),
    );
    const mapping = join(dataDir, 'mappings/ids.yml');
    for (const [file, contents] of [
      [
        damaged.path,
        serializeIssue({ ...damaged.issue, answer: 'bad' }).replace('answer: bad', 'answer: 42'),
      ],
      [
        damaged.path,
        Buffer.from(serializeIssue({ ...damaged.issue, title: 'BrokenUTF8' })).map((byte) =>
          byte === 0x42 ? 0xff : byte,
        ),
      ],
      [mapping, 'invalid: not-a-ulid\n'],
    ] as const) {
      const saved = await readFile(file, 'utf8');
      await writeFile(file, contents);
      try {
        const before = await snapshot();
        fails(['import', path, '--merge']);
        expect(await snapshot()).toEqual(before);
      } finally {
        await writeFile(file, saved);
      }
    }
  });

  it('preserves a closed duplicate target when Beads retypes the issue', async () => {
    const id = 'src-dupl';
    tbd(['import', await source('src-canon')]);
    tbd(['import', await source(id, { status: 'closed' })]);
    const original = await imported(id);
    const canonical = (await imported('src-canon')).issue;
    await writeFile(
      original.path,
      serializeIssue({
        ...original.issue,
        resolution: 'duplicate',
        duplicate_of: canonical.id,
      }),
    );
    tbd(['import', await source(id, { issue_type: 'bug', status: 'closed' }), '--merge']);
    expect((await imported(id)).issue).toMatchObject({
      kind: 'bug',
      status: 'closed',
      resolution: 'duplicate',
      duplicate_of: canonical.id,
    });
  });

  it('reconciles lifecycle changes without granting an imported decision approval', async () => {
    for (const file of [join(repo, '.tbd/config.yml'), join(repo, '.git/tbd/layout.yml')]) {
      await writeFile(
        file,
        (await readFile(file, 'utf8')).replace(/tbd_format: f\d+/, 'tbd_format: f09'),
      );
    }
    const id = 'src-deci';
    tbd(['import', await source(id, { issue_type: 'decision' })]);
    const saved = await imported(id);
    const approved: Issue = {
      ...saved.issue,
      review: 'pending',
      answer: 'Chosen answer',
      approval: { answer: 'Chosen answer', by: 'reviewer', at: '2026-02-01T00:00:00Z' },
      review_changed_at: '2026-02-01T00:00:00Z',
      hold: 'paused',
      hold_until: '2099-01-01T00:00:00Z',
    };
    await writeFile(saved.path, serializeIssue(approved));
    tbd(['import', await source(id, { issue_type: 'decision', status: 'in_progress' }), '--merge']);
    let next = (await imported(id)).issue;
    expect(next).toMatchObject({
      status: 'in_progress',
      review: approved.review,
      approval: approved.approval,
      hold: approved.hold,
      hold_until: approved.hold_until,
      review_changed_at: approved.review_changed_at,
    });

    tbd(['import', await source(id, { issue_type: 'decision', status: 'closed' }), '--merge']);
    next = (await imported(id)).issue;
    expect(next.review).toBeNull();
    expect(next.hold).toBeNull();
    expect(next.hold_until).toBeNull();
    expect(next.answer).toBe('Chosen answer');
    // The same answer was already approved for release; import preserves that exact
    // evidence rather than claiming a new approval from the importing actor.
    expect(next.approval).toEqual(approved.approval);
    expect(next.review_changed_at).not.toBe(approved.review_changed_at);
    tbd(['import', await source(id, { issue_type: 'decision', status: 'open' }), '--merge']);
    next = (await imported(id)).issue;
    expect(next.resolution).toBeNull();
    expect(next.duplicate_of).toBeNull();
    expect(next.closed_at).toBeNull();
    expect(next.approval ?? null).toBeNull();
    tbd([
      'import',
      await source(id, { issue_type: 'decision', status: 'closed', approval: approved.approval }),
      '--merge',
    ]);
    next = (await imported(id)).issue;
    expect(next.approval ?? null).toBeNull();
    // Reimport cannot launder source-supplied approval after a reopen.
    expect(next.answer).toBe('Chosen answer');

    const ordinaryClose = await source(id, { issue_type: 'task', status: 'closed' });
    for (const state of [
      next,
      { ...next, status: 'open', review: 'pending', resolution: null, closed_at: null },
      { ...next, status: 'open', review: null, resolution: null, closed_at: null },
    ] as Issue[]) {
      await writeFile(saved.path, serializeIssue(state));
      const before = await snapshot();
      expect(fails(['import', ordinaryClose, '--merge'])).toContain(
        'reject or reopen the unapproved decision before retyping it',
      );
      expect(await snapshot()).toEqual(before);
    }

    await writeFile(saved.path, serializeIssue({ ...next, approval: approved.approval }));
    tbd(['import', await source(id, { issue_type: 'task', status: 'closed' }), '--merge']);
    expect((await imported(id)).issue.approval ?? null).toBeNull();
  });
});
