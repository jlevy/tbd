import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DocCache } from '../src/file/doc-cache.js';
import { readConfig, readLocalState } from '../src/file/config.js';
import { syncDocsWithDefaults } from '../src/file/doc-sync.js';
import { DEFAULT_SHORTCUT_PATHS } from '../src/lib/paths.js';
import { CURRENT_FORMAT } from '../src/lib/tbd-format.js';
import { subprocessTestTimeout } from './test-helpers.js';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const bundled = 'shortcuts/standard/address-pr-review.md';
const unbundled = 'shortcuts/standard/available-in-a-newer-tbd.md';
const customDocs = `
# Keep this comment and the unknown key byte for byte.
docs_cache:
  future_option: true
  files:
    ${unbundled}: internal:${unbundled}
`;

describe('doc sync preserves tracked configuration', () => {
  let root: string;
  let configPath: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'tbd-doc-sync-config-'));
    configPath = join(root, '.tbd/config.yml');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function writeConfigFixture(): Promise<string> {
    const config = `tbd_format: ${CURRENT_FORMAT}\ntbd_version: 0.11.0\ndisplay:\n  id_prefix: test\n${customDocs}`;
    await mkdir(dirname(configPath));
    await writeFile(configPath, config);
    return config;
  }

  it('installs bundled defaults and preserves a cached copy of an unbundled entry', async () => {
    const config = await writeConfigFixture();
    const cachedCopy = join(root, '.tbd/docs', unbundled);
    await mkdir(dirname(cachedCopy), { recursive: true });
    await writeFile(cachedCopy, '# Copy from another tbd version\n');

    const result = await syncDocsWithDefaults(root);

    expect(await readFile(configPath, 'utf8')).toBe(config);
    expect(result).toMatchObject({ success: true, unbundled: [unbundled], errors: [] });
    expect(result.added).toContain(bundled);
    expect(await readFile(cachedCopy, 'utf8')).toBe('# Copy from another tbd version\n');
    expect((await readLocalState(root)).last_doc_sync_at).toBeDefined();
  });

  it.each([false, true])(
    'keeps config byte-identical during auto-sync (quiet=%s)',
    async (quiet) => {
      const config = await writeConfigFixture();
      const warn = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const cache = new DocCache(DEFAULT_SHORTCUT_PATHS, root);
        await cache.load({ quiet });
        await new DocCache(DEFAULT_SHORTCUT_PATHS, root).load({ quiet });

        expect(await readFile(configPath, 'utf8')).toBe(config);
        expect(cache.get('address-pr-review')).not.toBeNull();
        expect(warn).toHaveBeenCalledTimes(quiet ? 0 : 1);
        if (!quiet) {
          expect(warn).toHaveBeenCalledWith(expect.stringContaining(unbundled));
        }
      } finally {
        warn.mockRestore();
      }
    },
  );

  it(
    'keeps the same config through explicit doc sync and repeated setup',
    async () => {
      const git = (args: string[]) =>
        execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
      git(['init', '--initial-branch=main']);
      git(['config', 'user.name', 'Test']);
      git(['config', 'user.email', 'test@example.com']);
      const remote = join(root, '.git', 'fixture-remote.git');
      git(['init', '--bare', '--initial-branch=main', remote]);
      git(['remote', 'add', 'origin', remote]);
      const home = join(root, '.home');
      await mkdir(home);
      const tbd = (args: string[], expectedStatus = 0) => {
        const result = spawnSync('node', [join(packageDir, 'dist/bin.mjs'), ...args], {
          cwd: root,
          encoding: 'utf8',
          env: { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' },
        });
        expect(result.status, result.stderr || result.stdout).toBe(expectedStatus);
        return result;
      };

      tbd(['setup', '--auto', '--prefix=test']);
      expect((await readConfig(root)).docs_cache).toBeUndefined();

      const config = (await readFile(configPath, 'utf8')) + customDocs;
      await writeFile(configPath, config);
      git(['add', '--all']);
      git(['commit', '-m', 'test: track config fixture']);
      git(['push', '-u', 'origin', 'main']);
      for (const args of [['sync', '--docs'], ['docs', 'sync'], ['sync'], ['sync']]) {
        expect(tbd(args).stderr).toContain(unbundled);
        expect(await readFile(configPath, 'utf8')).toBe(config);
        expect(git(['status', '--porcelain']), args.join(' ')).toBe('');
      }

      expect(tbd(['setup', '--auto']).stderr).toContain(unbundled);
      expect(await readFile(configPath, 'utf8')).toBe(config);

      for (const quiet of [false, true]) {
        await rm(join(root, '.tbd/state.yml'));
        const listed = tbd(['docs', 'list', '--kind', 'shortcut', ...(quiet ? ['--quiet'] : [])]);
        expect(listed.stderr.split(unbundled)).toHaveLength(quiet ? 1 : 2);
        expect(await readFile(configPath, 'utf8')).toBe(config);
      }

      await rm(join(root, '.tbd/state.yml'));
      const references = tbd(['docs', 'list', '--kind', 'reference', '--json']);
      const map = JSON.parse(references.stdout) as {
        documents: { name: string; source: string }[];
      };
      expect(map.documents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'tbd-docs', source: 'internal:tbd-docs.md' }),
          expect.objectContaining({ name: 'tbd-design', source: 'internal:tbd-design.md' }),
        ]),
      );
      const warnings = references.stderr.trim().split('\n');
      expect(warnings).toHaveLength(1);
      expect(JSON.parse(warnings[0]!)).toEqual({ warning: expect.stringContaining(unbundled) });

      await rm(join(root, '.tbd/state.yml'));
      expect(tbd(['docs', 'fork', 'tbd-docs', '--kind', 'reference']).stderr).toContain(unbundled);
      await rm(join(root, '.tbd/state.yml'));
      expect(tbd(['docs', 'fork', 'tbd-design', '--kind', 'reference', '--quiet']).stderr).toBe('');
      const manifest = await readFile(join(root, '.tbd/doc-forks/forks.yml'), 'utf8');
      expect(manifest).toContain('source: internal:tbd-docs.md');
      expect(manifest).toContain('source: internal:tbd-design.md');

      const retainedPath = join(root, '.tbd/docs', unbundled);
      await writeFile(retainedPath, '# Retained contents\n');
      const retained = tbd([
        'docs',
        'show',
        'available-in-a-newer-tbd',
        '--kind',
        'shortcut',
        '--json',
      ]);
      const entry = JSON.parse(retained.stdout) as {
        content: string;
        path: string;
        source?: string;
      };
      expect(entry.content).toBe('# Retained contents\n');
      expect(entry.path).toBe(`.tbd/docs/${unbundled}`);
      expect(entry.source).toBeUndefined();
      const refused = tbd(['docs', 'fork', 'available-in-a-newer-tbd', '--kind', 'shortcut'], 1);
      expect(refused.stderr).toContain('cached source is unknown');
      expect(await readFile(configPath, 'utf8')).toBe(config);

      const forkedManual = join(root, 'docs/tbd/references/tbd-docs.md');
      const manualBase = join(root, '.tbd/doc-forks/base/reference/tbd-docs.md');
      const manual = await readFile(forkedManual, 'utf8');
      const base = await readFile(manualBase, 'utf8');
      const cachedManual = join(root, '.tbd/docs/references/tbd-docs.md');
      const design = await readFile(join(root, '.tbd/docs/references/tbd-design.md'), 'utf8');
      await writeFile(configPath, `${config}    references/tbd-docs.md: internal:tbd-design.md\n`);
      tbd(['docs', 'sync']);
      expect(await readFile(cachedManual, 'utf8')).toBe(design);
      await writeFile(
        configPath,
        `${config}    references/tbd-docs.md: internal:future-manual.md\n`,
      );
      tbd(['docs', 'update', 'tbd-docs']);
      expect(await readFile(forkedManual, 'utf8')).toBe(manual);
      expect(await readFile(manualBase, 'utf8')).toBe(base);
      expect(await readFile(join(root, '.tbd/doc-forks/forks.yml'), 'utf8')).toBe(manifest);

      await writeFile(configPath, config);
      const unverified = tbd(['docs', 'fork', 'tbd-docs', '--kind', 'reference', '--force'], 1);
      expect(unverified.stderr).toContain('cached source is unknown');
      tbd(['docs', 'update', 'tbd-docs']);
      expect(await readFile(forkedManual, 'utf8')).toBe(manual);
      expect(await readFile(manualBase, 'utf8')).toBe(base);

      await writeFile(
        configPath,
        `${config}    references/tbd-docs.md: internal:future-manual.md\n`,
      );
      tbd(['docs', 'sync']);
      expect(await readFile(cachedManual, 'utf8')).toBe(design);
      await writeFile(configPath, config);
      expect(
        tbd(['docs', 'fork', 'tbd-docs', '--kind', 'reference', '--force'], 1).stderr,
      ).toContain('cached source is unknown');
      // Simulate a cache last populated by a client that did not record provenance.
      for (const entry of await readdir(dirname(cachedManual))) {
        if (entry.endsWith('.tbd-source')) {
          await rm(join(dirname(cachedManual), entry));
        }
      }
      expect(
        tbd(['docs', 'fork', 'tbd-docs', '--kind', 'reference', '--force'], 1).stderr,
      ).toContain('cached source is unknown');
      tbd(['docs', 'update', 'tbd-docs']);
      expect(await readFile(forkedManual, 'utf8')).toBe(manual);
      expect(await readFile(manualBase, 'utf8')).toBe(base);
      tbd(['docs', 'sync']);
      tbd(['docs', 'fork', 'tbd-docs', '--kind', 'reference', '--force']);
      expect(await readFile(forkedManual, 'utf8')).toBe(manual);
      expect(await readFile(manualBase, 'utf8')).toBe(base);
    },
    subprocessTestTimeout(),
  );
});
