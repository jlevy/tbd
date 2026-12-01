import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import {
  DocSync,
  internalDocExists,
  resolveEffectiveDocs,
  syncDocsWithDefaults,
} from '../src/file/doc-sync.js';
import { initConfig, readLocalState, updateLocalState } from '../src/file/config.js';
import { DocCache } from '../src/file/doc-cache.js';
import { cachedDocSource } from '../src/cli/lib/doc-serve.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tbd-refresh-boundaries-'));
  await initConfig(root, '0.11.0', 'test');
});
afterEach(async () => rm(root, { recursive: true, force: true }));

it('retains canonical cache bytes for a dotted unavailable destination', async () => {
  const destination = 'guidelines/from-another-version.md';
  const path = join(root, '.tbd/docs', destination);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, 'retained bytes');
  await writeFile(
    join(root, '.tbd/config.yml'),
    (await readFile(join(root, '.tbd/config.yml'), 'utf8')) +
      `\ndocs_cache:\n  files:\n    ./${destination}: internal:${destination}\n`,
  );
  const result = await syncDocsWithDefaults(root);
  expect(result.unbundled).toContain(destination);
  expect(await readFile(path, 'utf8')).toBe('retained bytes');
});

it('preserves a case alias only when the alternate spelling denotes the same file', async () => {
  const lower = 'guidelines/newer-doc.md';
  const upper = 'guidelines/Newer-Doc.md';
  const docPath = join(root, '.tbd/docs', lower);
  await mkdir(dirname(docPath), { recursive: true });
  await writeFile(docPath, 'retained bytes');
  const isAlias = await stat(join(root, '.tbd/docs', upper)).then(
    () => true,
    () => false,
  );
  const resolved = await resolveEffectiveDocs(root, { [upper]: 'internal:tbd-docs.md' });
  const resolvedPath = isAlias ? lower : upper;
  expect(resolved.files[resolvedPath]).toBe('internal:tbd-docs.md');

  const result = await new DocSync(root, {}).sync({ retain: [upper] });
  if (isAlias) {
    expect(result.removed).toEqual([]);
    expect(await readFile(docPath, 'utf8')).toBe('retained bytes');
  } else {
    expect(result.removed).toEqual([lower]);
    await expect(readFile(docPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  }

  const configured = { [upper]: 'internal:tbd-docs.md' };
  const configPath = join(root, '.tbd/config.yml');
  const config = await readFile(configPath, 'utf8');
  await writeFile(
    configPath,
    `${config}\ndocs_cache:\n  files:\n    ${upper}: internal:tbd-docs.md\n`,
  );
  expect((await syncDocsWithDefaults(root)).success).toBe(true);
  const cache = new DocCache(['.tbd/docs/guidelines'], root);
  await cache.load({ skipAutoSync: true });
  const doc = cache.list().find((entry) => entry.name.toLowerCase() === 'newer-doc');
  expect(doc?.path).toBe(join(root, '.tbd/docs', resolvedPath));
  expect(cachedDocSource(root, (await resolveEffectiveDocs(root, configured)).files, doc!)).toBe(
    'internal:tbd-docs.md',
  );
});

it('rejects non-cache destinations while continuing an ordinary cache write', async () => {
  const sentinel = join(root, 'sentinel.md');
  await writeFile(sentinel, 'independent bytes');
  const result = await new DocSync(root, {
    '../../sentinel.md': 'internal:tbd-docs.md',
    './references/manual.md': 'internal:tbd-docs.md',
  }).sync();
  expect(result.success).toBe(false);
  expect(result.errors).toEqual([expect.objectContaining({ path: '../../sentinel.md' })]);
  expect(await readFile(sentinel, 'utf8')).toBe('independent bytes');
  expect(await readFile(join(root, '.tbd/docs/references/manual.md'), 'utf8')).toContain('tbd');
});

it.skipIf(process.platform === 'win32')('rejects linked cache parents and files', async () => {
  const outside = join(root, 'independent');
  await mkdir(outside);
  const sentinel = join(outside, 'sentinel.md');
  await writeFile(sentinel, 'independent bytes');
  await mkdir(join(root, '.tbd/docs'));
  await symlink(outside, join(root, '.tbd/docs/linked'));
  await symlink(sentinel, join(root, '.tbd/docs/final.md'));
  const result = await new DocSync(root, {
    'linked/sentinel.md': 'internal:tbd-docs.md',
    'final.md': 'internal:tbd-docs.md',
  }).sync();
  expect(result.success).toBe(false);
  expect(result.errors).toHaveLength(2);
  expect(await readFile(sentinel, 'utf8')).toBe('independent bytes');
});

it.skipIf(process.platform === 'win32')('rejects linked state and tbd directories', async () => {
  const sentinel = join(root, 'sentinel.yml');
  await writeFile(sentinel, 'independent bytes');
  await symlink(sentinel, join(root, '.tbd/state.yml'));
  await expect(
    updateLocalState(root, { last_doc_sync_at: '2026-11-30T00:00:00Z' }),
  ).rejects.toThrow();
  expect(await readFile(sentinel, 'utf8')).toBe('independent bytes');
  await rm(join(root, '.tbd/state.yml'));
  await updateLocalState(root, { last_doc_sync_at: '2026-11-30T00:00:00Z' });
  expect((await readLocalState(root)).last_doc_sync_at).toBe('2026-11-30T00:00:00Z');
  const child = join(root, 'child');
  await mkdir(child);
  await symlink(join(root, '.tbd'), join(child, '.tbd'));
  await expect(
    updateLocalState(child, { last_doc_sync_at: '2026-12-01T00:00:00Z' }),
  ).rejects.toThrow();
  expect((await readLocalState(root)).last_doc_sync_at).toBe('2026-11-30T00:00:00Z');
});

it('recognizes only regular contained bundle members', async () => {
  expect(await internalDocExists('tbd-docs.md')).toBe(true);
  expect(await internalDocExists('not-in-this-bundle.md')).toBe(false);
  expect(await internalDocExists('../package.json')).toBe(false);
  expect(await internalDocExists('guidelines')).toBe(false);
});
