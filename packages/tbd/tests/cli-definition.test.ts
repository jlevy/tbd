/** Built CLI coverage for included and committed bead documents. */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let repo: string;

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
}

function tbd(args: string[], input?: string | Buffer): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd: repo,
    encoding: 'utf8',
    input,
  });
}

function refuse(args: string[], input?: string | Buffer): string {
  try {
    tbd(args, input);
  } catch (error) {
    return (error as { stderr: string }).stderr;
  }
  throw new Error(`Expected tbd ${args[0]} to fail`);
}

function create(title: string, options: string[] = [], input?: string): string {
  return (JSON.parse(tbd(['create', title, ...options, '--json'], input)) as { id: string }).id;
}

function showDefinition(id: string): string {
  return tbd(['show', id, '--definition']);
}

async function put(path: string, text: string): Promise<void> {
  await mkdir(dirname(join(repo, path)), { recursive: true });
  await writeFile(join(repo, path), text);
  git('add', '--', path);
}

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-definition-'));
  git('init', '-q', '--initial-branch=main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'core.autocrlf', 'false');
  await put('team/case/REVIEW', 'committed report\n');
  await put('team/one/handoff.md', 'one\n');
  await put('team/two/handoff.md', 'two\n');
  git('commit', '-qm', 'Fixture documents');
  tbd(['init', '--prefix=docs']);
});

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

it('uses definitions on ordinary beads while f08 protects new kinds', () => {
  const task = create('Ordinary bead', ['--definition', 'ordinary text']);
  expect(showDefinition(task)).toBe('ordinary text');
  for (const kind of ['review', 'handoff']) {
    expect(refuse(['create', 'New kind', '--type', kind])).toContain('needs repository format f09');
  }
});

it('rejects the former create export option before writing an issue', () => {
  const title = 'Unexpected create from YAML export';
  expect(refuse(['create', title, '--from-file', 'bead.md'])).toContain(
    "unknown option '--from-file'",
  );
  expect(tbd(['list', '--all'])).not.toContain(title);
});

it('copies descriptions and complete documents from local files or redirected stdin', async () => {
  const draft = 'draft with spaces.md';
  const text = 'price=$9 `command` "quotes"\n\n## Notes\n\n';
  await writeFile(join(repo, draft), text);
  const id = create('Draft input', ['--description-file', draft, '--definition-file', draft]);
  const bead = () => JSON.parse(tbd(['show', id, '--json'])) as { description: string };
  expect(bead().description).toContain('price=$9 `command` "quotes"');
  expect(showDefinition(id)).toBe(text);

  await writeFile(join(repo, draft), 'Updated $PRICE');
  tbd(['update', id, '--description-file', draft, '--definition-file', '-'], text);
  expect(bead().description).toBe('Updated $PRICE');
  expect(showDefinition(id)).toBe(text);
  tbd(['update', id, '--description-file', '-', '--definition-file', draft], 'Piped $PRICE');
  expect(bead().description).toBe('Piped $PRICE');
  expect(showDefinition(id)).toBe('Updated $PRICE');

  expect(refuse(['create', 'Conflict', '--file', draft, '--description-file', draft])).toContain(
    'Use either --description-file or --file',
  );
  expect(
    refuse(['update', id, '--definition', '-', '--description', 'x', '--description-file', draft]),
  ).toContain('Use either --description or --description-file');
  expect(refuse(['update', id, '--description-file', '-', '--definition-file', '-'])).toContain(
    'Cannot read both --description and --definition from stdin',
  );
  expect(
    refuse(['update', id, '--definition-file', draft, '--definition-path', 'REVIEW']),
  ).toContain('Use one of');

  await writeFile(join(repo, draft), Buffer.from([0xff]));
  expect(refuse(['update', id, '--definition-file', draft])).toContain('not valid UTF-8');
  await writeFile(join(repo, draft), 'x'.repeat(1024 * 1024 + 1));
  expect(refuse(['update', id, '--definition-file', draft])).toContain('exceeds 1048576 bytes');
  expect(showDefinition(id)).toBe('Updated $PRICE');
});

describe('f09 artifact kinds', () => {
  beforeAll(async () => {
    for (const path of [
      join(repo, '.tbd', 'config.yml'),
      join(repo, '.git', 'tbd', 'layout.yml'),
    ]) {
      const text = await readFile(path, 'utf8');
      await writeFile(path, text.replace(/^tbd_format: f08$/mu, 'tbd_format: f09'));
    }
  });

  it('includes exact Markdown, supports edits and a clear, and filters artifact kinds', () => {
    const markdown = '\uFEFF---\r\ntitle: Review\r\n---\r\n\r\n## Notes\r\n\r\n';
    const id = create('Included review', ['--type', 'review', '--definition', '-'], markdown);
    expect(showDefinition(id)).toBe(markdown);
    expect(tbd(['list', '--type', 'review'])).toContain(id);
    expect(tbd(['show', id, '--json'])).toContain('"source": "inline"');
    tbd(['update', id, '--definition', '-'], '\n# Revised\n\n');
    expect(showDefinition(id)).toBe('\n# Revised\n\n');
    tbd(['update', id, '--clear-definition']);
    expect(refuse(['show', id, '--definition'])).toContain('no definition');
  });

  it('links files outside docs and reads committed content without touching the working copy', async () => {
    const path = 'team/case/REVIEW';
    const id = create('Linked handoff', ['--type', 'handoff', '--definition-path', 'case/REVIEW']);
    expect(tbd(['list', '--type', 'handoff'])).toContain(id);
    expect(tbd(['show', id, '--json'])).toContain(path);
    await writeFile(join(repo, path), 'uncommitted draft\n');
    try {
      expect(showDefinition(id)).toBe('committed report\n');
    } finally {
      await writeFile(join(repo, path), 'committed report\n');
    }
    expect(refuse(['update', id, '--definition-path', 'handoff.md'])).toContain(
      'Ambiguous definition path',
    );
    tbd(['update', id, '--definition-path', 'team/two/handoff.md']);
    expect(showDefinition(id)).toBe('two\n');
    expect(refuse(['update', id, '--definition-path', '../outside.md'])).toContain(
      'relative to the repository root',
    );
  });

  it('follows an explicit branch, including a local remote-tracking ref, without checkout', async () => {
    const previous = git('rev-parse', 'HEAD');
    await put('team/case/REVIEW', 'new committed report\n');
    git('commit', '-qm', 'Update fixture report');
    const current = git('rev-parse', 'HEAD');
    git('remote', 'add', 'origin', 'https://example.invalid/repository');
    git('update-ref', 'refs/remotes/origin/docs/topic', previous);
    const id = create('Future review', [
      '--type',
      'review',
      '--definition-path',
      'team/case/REVIEW',
      '--definition-branch',
      'docs/topic',
    ]);
    expect(showDefinition(id)).toBe('committed report\n');
    git('update-ref', 'refs/heads/docs/topic', current);
    expect(showDefinition(id)).toBe('new committed report\n');
    expect(git('branch', '--show-current')).toBe('main');
    git('update-ref', '-d', 'refs/heads/docs/topic');
    git('update-ref', '-d', 'refs/remotes/origin/docs/topic');
    expect(refuse(['show', id, '--definition'])).toContain('Definition branch not found locally');
    tbd(['update', id, '--definition-path', 'team/case/REVIEW']);
    expect(showDefinition(id)).toBe('new committed report\n');
  });

  it('rejects conflicts and non-text or symbolic links before changing the definition', () => {
    const id = create('Safe definition', ['--type', 'handoff', '--definition', 'preserve']);
    expect(refuse(['update', id, '--description', '-', '--definition', '-'], 'body')).toContain(
      'Cannot read both',
    );
    expect(refuse(['update', id, '--definition-branch', 'main'])).toContain(
      '--definition-branch requires --definition-path',
    );
    expect(refuse(['update', id, '--definition', '-', '--definition-path', 'REVIEW'])).toContain(
      'Use one of',
    );
    expect(refuse(['update', id, '--definition', '-'], Buffer.from([0xff]))).toContain(
      'not valid UTF-8',
    );
    const targetOid = execFileSync('git', ['hash-object', '-w', '--stdin'], {
      cwd: repo,
      encoding: 'utf8',
      input: 'team/case/REVIEW',
    }).trim();
    git('update-index', '--add', '--cacheinfo', `120000,${targetOid},review-link`);
    git('commit', '-qm', 'Add symbolic link fixture');
    expect(refuse(['update', id, '--definition-path', 'review-link'])).toContain('regular file');
    expect(showDefinition(id)).toBe('preserve');
    expect(refuse(['show', id, id, '--definition'])).toContain('one issue ID');
  });

  it('edits and clears a YAML export, while rejecting malformed changed definitions atomically', async () => {
    const id = create('Exported artifact', ['--type', 'review', '--definition', 'Before']);
    const exported = tbd(['show', id, '--no-parent']);
    const file = join(repo, 'bead-edit.md');
    await writeFile(file, exported.replace('text: Before', 'text: After'));
    tbd(['update', id, '--from-file', file]);
    expect(showDefinition(id)).toBe('After');

    await writeFile(
      file,
      '---\nstatus: closed\ndefinition: { source: inline, path: wrong }\n---\n',
    );
    expect(refuse(['update', id, '--from-file', file])).toContain('invalid definition');
    expect(showDefinition(id)).toBe('After');
    expect(tbd(['show', id, '--json'])).toContain('"status": "open"');

    await writeFile(file, '---\ndefinition: { source: inline, text: "\\uD800" }\n---\n');
    expect(refuse(['update', id, '--from-file', file])).toContain('well-formed Unicode');
    await writeFile(file, Buffer.from([0xff]));
    expect(refuse(['update', id, '--from-file', file])).toContain('not valid UTF-8');
    expect(showDefinition(id)).toBe('After');

    await writeFile(file, '---\ndefinition: null\n---\n');
    tbd(['update', id, '--from-file', file]);
    expect(refuse(['show', id, '--definition'])).toContain('no definition');
  });

  it.skipIf(process.platform === 'win32')(
    'keeps literal backslash and colon characters in Git paths',
    async () => {
      await put('team/paths/review.md', 'different file');
      const oid = execFileSync('git', ['hash-object', '-w', '--stdin'], {
        cwd: repo,
        encoding: 'utf8',
        input: 'literal filename',
      }).trim();
      const literal = 'team/paths\\review.md';
      git('update-index', '--add', '--cacheinfo', `100644,${oid},${literal}`);
      const invalidPath = Buffer.concat([
        Buffer.from(`100644 ${oid}\tother/`),
        Buffer.from([0xff]),
        Buffer.from('/REVIEW\0'),
      ]);
      execFileSync('git', ['update-index', '-z', '--index-info'], {
        cwd: repo,
        input: invalidPath,
      });
      git('update-index', '--add', '--cacheinfo', `100644,${oid},a:notes/HANDOFF`);
      git('commit', '-qm', 'Add unusual Git paths');
      const id = create('Literal path', ['--definition-path', 'paths\\review.md']);
      expect(showDefinition(id)).toBe('literal filename');
      const colon = create('Discovered colon path', ['--definition-path', 'HANDOFF']);
      expect(showDefinition(colon)).toBe('literal filename');
      const discovered = create('Valid UTF-8 path', ['--definition-path', 'REVIEW']);
      expect(showDefinition(discovered)).toMatch(/committed report/u);
    },
  );

  it('bounds raw native definitions and binds the selected embedded ID', async () => {
    const id = create('Native definition', ['--definition', 'small']);
    const selected = JSON.parse(tbd(['show', id, '--json'])) as { id: string };
    const path = join(
      repo,
      '.git',
      'tbd',
      'data-sync-worktree',
      '.tbd',
      'data-sync',
      'issues',
      `${selected.id}.md`,
    );
    const original = await readFile(path, 'utf8');
    try {
      await writeFile(
        path,
        original.replace('text: small', `text: ${'x'.repeat(1024 * 1024 + 1)}`),
      );
      expect(refuse(['show', id, '--definition'])).toContain('Definition exceeds');
      await writeFile(path, original.replace(selected.id, 'is-01aaaaaaaaaaaaaaaaaaaaaaaa'));
      expect(refuse(['show', id, '--definition'])).toContain(
        'file name does not match embedded ID',
      );
    } finally {
      await writeFile(path, original);
    }
  });
});
