import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { expect, it } from 'vitest';

const scriptPath = join(import.meta.dirname, '..', '..', '..', 'scripts/check-package-age.mjs');

it.each([
  ['a malformed value', 'not-a-date', 1],
  ['an invalid calendar month', '2026-13-01T00:00:00.000Z', 1],
  ['a non-string value', 0, 1],
  ['a mature release', '2020-01-01T00:00:00.000Z', 0],
  ['a future release', '2999-01-01T00:00:00.000Z', 1],
])('checks the fallback publication time with %s', async (_label, publishedAt, status) => {
  const root = await mkdtemp(join(tmpdir(), 'tbd-package-age-'));
  try {
    const scripts = join(root, 'scripts');
    await mkdir(scripts);
    await cp(scriptPath, join(scripts, 'check-package-age.mjs'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'get-tbd', config: { tbdFallbackVersion: '0.11.0' } }),
    );
    const registry = join(root, 'registry.mjs');
    await writeFile(
      registry,
      `globalThis.fetch = async () => ({ok: true, json: async () => (${JSON.stringify({
        time: { '0.11.0': publishedAt },
      })})});\n`,
    );
    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(registry).href, join(scripts, 'check-package-age.mjs')],
      { cwd: root, encoding: 'utf8' },
    );
    expect(result.status, result.stdout + result.stderr).toBe(status);
    expect(result.stdout).toContain('1 pin(s) checked');
    if (status === 1) {
      expect(result.stdout).toContain('1 violation(s)');
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
