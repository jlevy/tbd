/**
 * Guards the CLI startup path. Every `tbd` invocation reads, compiles, and evaluates
 * dist/bin.mjs and every chunk it imports statically, so code there costs every command.
 * These checks inspect the built bundle and use no timing.
 *
 * See docs/project/research/current/research-cli-startup-performance.md.
 */

import { readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

/** Packages that render Markdown for a terminal; only colorized doc output needs them. */
const TERMINAL_MARKDOWN_PACKAGES = [
  'marked-terminal',
  'cli-highlight',
  'highlight.js',
  'parse5',
  'emojilib',
  'node-emoji',
];

/**
 * Bytes of dist/bin.mjs plus its static imports: the code loaded before any dynamic
 * import() runs. Measured at 2,374,874 bytes (2026-12-02) after the terminal Markdown
 * renderer moved to a lazy chunk and every dependency was bundled; before that change
 * it was 4,013,772. The budget is the measurement plus 10% (2,612,361), rounded down:
 * ordinary growth passes, and about 235 KB more eager code, such as one more mid-sized
 * dependency, fails.
 */
const STARTUP_BYTES_BUDGET = 2_610_000;

// rolldown writes each import and re-export on one line.
const STATIC_IMPORT = /^(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?["']([^"']+)["'];?$/gm;
// rolldown's require() shim for CommonJS modules it bundled.
const BUNDLED_REQUIRE = /\b__require\(\s*["']([^"']+)["']\s*\)/g;
const PACKAGE_IN_PATH = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/;
const OWN_SOURCE = 'get-tbd (src)';

/** Inspect the emitted JavaScript so JSDoc import types and quoted examples are ignored. */
function literalDynamicImports(text: string): string[] {
  const file = ts.createSourceFile(
    'chunk.mjs',
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  );
  const imports: string[] = [];
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const spec = node.arguments[0];
      if (spec && ts.isStringLiteralLike(spec)) {
        imports.push(spec.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return imports;
}

interface ChunkGraph {
  /** Chunk file name to its text. */
  files: Map<string, string>;
  /** Specifiers that Node would resolve from node_modules at run time. */
  packageImports: Set<string>;
  /** Bytes inside each package's `//#region` blocks; own source is OWN_SOURCE. */
  bytesByPackage: Map<string, number>;
  /** Number of `//#region` markers, so an output-format change cannot pass silently. */
  regionCount: number;
}

/** Read chunks reachable from `roots`, following static imports and, if asked, import(). */
function readChunkGraph(roots: string[], followDynamic: boolean): ChunkGraph {
  const files = new Map<string, string>();
  const packageImports = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (files.has(file)) {
      continue;
    }
    const text = readFileSync(join(distDir, file), 'utf8');
    files.set(file, text);
    for (const [, spec] of text.matchAll(STATIC_IMPORT)) {
      if (spec!.startsWith('./')) {
        queue.push(spec!.slice(2));
      } else if (!isBuiltin(spec!)) {
        packageImports.add(spec!);
      }
    }
    for (const [, spec] of text.matchAll(BUNDLED_REQUIRE)) {
      if (!isBuiltin(spec!)) {
        packageImports.add(spec!);
      }
    }
    if (followDynamic) {
      for (const spec of literalDynamicImports(text)) {
        if (spec.startsWith('./')) {
          queue.push(spec.slice(2));
        } else if (!isBuiltin(spec)) {
          packageImports.add(spec);
        }
      }
    }
  }

  const bytesByPackage = new Map<string, number>();
  let regionCount = 0;
  for (const text of files.values()) {
    let current: string | undefined;
    for (const line of text.split('\n')) {
      if (line.startsWith('//#region ')) {
        regionCount++;
        current = PACKAGE_IN_PATH.exec(line.replaceAll('\\', '/'))?.[1] ?? OWN_SOURCE;
      } else if (line === '//#endregion') {
        current = undefined;
      } else if (current) {
        bytesByPackage.set(
          current,
          (bytesByPackage.get(current) ?? 0) + Buffer.byteLength(line) + 1,
        );
      }
    }
  }
  return { files, packageImports, bytesByPackage, regionCount };
}

describe('CLI startup bundle', () => {
  const startup = readChunkGraph(['bin.mjs'], false);
  const wholeCli = readChunkGraph(['bin.mjs'], true);
  const lazyOnly = readChunkGraph(
    [...wholeCli.files.keys()].filter((file) => !startup.files.has(file)),
    false,
  );

  it('can see bundled package boundaries, so the checks below are live', () => {
    expect(startup.regionCount).toBeGreaterThan(100);
    expect(startup.bytesByPackage.get('commander')).toBeGreaterThan(0);
    expect(startup.bytesByPackage.get(OWN_SOURCE)).toBeGreaterThan(0);
  });

  it('detects literal dynamic package imports in executable code', () => {
    expect(
      literalDynamicImports(
        [
          '/** @type {import("type-only").Shape} */',
          'const example = "import(\'quoted-example\')";',
          'await import("@scope/external");',
          'await import("./renderer.mjs");',
        ].join('\n'),
      ),
    ).toEqual(['@scope/external', './renderer.mjs']);
  });

  it('bundles every runtime dependency (nothing resolves from node_modules)', () => {
    expect([...wholeCli.packageImports]).toEqual([]);
  });

  it('loads terminal Markdown rendering lazily', () => {
    const eager = TERMINAL_MARKDOWN_PACKAGES.filter((name) => startup.bytesByPackage.has(name));
    expect(eager).toEqual([]);
    // The renderer is still bundled, in a chunk that only import() reaches.
    expect(lazyOnly.bytesByPackage.get('marked-terminal')).toBeGreaterThan(0);
  });

  it('stays within the startup byte budget', () => {
    const bytes = [...startup.files.values()].reduce(
      (sum, text) => sum + Buffer.byteLength(text),
      0,
    );
    const largest = [...startup.bytesByPackage]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, size]) => `${name} ${Math.round(size / 1024)} KB`)
      .join(', ');
    expect(bytes, `startup chunks total ${bytes} bytes; largest: ${largest}`).toBeLessThanOrEqual(
      STARTUP_BYTES_BUDGET,
    );
  });
});
