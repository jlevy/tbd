/**
 * `tbd docs`, manage tbd-served docs: browse, fork into the repo, sync the
 * cache, and pull upstream updates into forks.
 *
 * Surface (the f05 reorganization of the old manual viewer):
 *   tbd docs                     status overview of managed docs (landing page)
 *   tbd docs show <name>         read any doc by name (kind-agnostic; --section)
 *   tbd docs show tbd-docs       the CLI manual (old bare `tbd docs`)
 *   tbd docs manual [topic]      alias for `tbd docs show tbd-docs`
 *   tbd docs sync                refresh the gitignored cache (canonical form of
 *                                the deprecated `tbd sync --docs` alias)
 *   tbd docs list/status/fork/unfork/update/diff   (see docs-fork.ts)
 */

import { Command } from 'commander';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

import { BaseCommand } from '../lib/base-command.js';
import { registerForkSubcommands, parseKindOption, RESOLVABLE_KINDS } from './docs-fork.js';
import { shouldUseInteractiveOutput } from '../lib/context.js';
import {
  CLIError,
  NotFoundError,
  NotInitializedError,
  ValidationError,
  requireInit,
} from '../lib/errors.js';
import { renderMarkdown, paginateOutput } from '../lib/output.js';
import {
  printDocSyncDryRun,
  printDocSyncResult,
  printForkDriftNotice,
} from '../lib/docs-sync-output.js';
import { syncDocsWithDefaults } from '../../file/doc-sync.js';
import { addDoc, type DocType } from '../../file/doc-add.js';
import { parseDocRef } from '../../docref/index.js';
import { DocCache } from '../../file/doc-cache.js';
import { FORK_DIR } from '../../lib/paths.js';
import { readForkManifest, type ForkKind } from '../../file/fork-manifest.js';
import { computeForkDriftSummary } from '../../file/doc-fork.js';
import { servedEntryFor, loadServeContext, effectiveServePaths } from '../lib/doc-serve.js';
import { docsPostureMenuLines } from '../lib/docs-menu.js';
import { createDocMap, type DocMapEntry } from '../../docmap/index.js';
import type { DocSection } from '../../lib/types.js';
import GithubSlugger from 'github-slugger';

/** Reserved name that serves the CLI manual (`tbd-docs.md`). */
const MANUAL_DOC_NAME = 'tbd-docs';

/**
 * Self-docs: served as `reference` docs from the cache like everything else
 * (so forks shadow them), but with a bundled fallback so they stay readable
 * before init or before the first cache sync.
 */
const BUNDLED_ROOT_DOCS: Record<string, string> = {
  [MANUAL_DOC_NAME]: 'tbd-docs.md',
  'tbd-design': 'tbd-design.md',
};

/**
 * Read a doc bundled at the docs root. Copied to dist/docs/ during build; in
 * development read from the package docs/ directory.
 */
async function readBundledRootDoc(filename: string): Promise<string> {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  try {
    return await readFile(join(__dirname, 'docs', filename), 'utf-8');
  } catch {
    try {
      return await readFile(join(__dirname, '..', '..', '..', 'docs', filename), 'utf-8');
    } catch {
      throw new CLIError('Documentation file not found. Please rebuild the CLI.');
    }
  }
}

/** Extract `## ` section metadata (title + GitHub slug) from a markdown doc. */
function extractSections(content: string): DocSection[] {
  const sections: DocSection[] = [];
  const slugger = new GithubSlugger();
  for (const line of content.split('\n')) {
    if (line.startsWith('## ')) {
      const title = line.slice(3).trim();
      sections.push({ title, slug: slugger.slug(title) });
    }
  }
  return sections;
}

/**
 * Extract one `## ` section (header through the next header), matching by slug
 * or partial title. Returns null when no section matches.
 */
function extractSection(content: string, sections: DocSection[], query: string): string | null {
  const lowerQuery = query.toLowerCase();
  const matched =
    sections.find((s) => s.slug === lowerQuery) ??
    sections.find((s) => s.title.toLowerCase().includes(lowerQuery));
  if (!matched) {
    return null;
  }

  const lines = content.split('\n');
  let inSection = false;
  const sectionLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (inSection) {
        break;
      }
      if (line.slice(3).trim() === matched.title) {
        inSection = true;
        sectionLines.push(line);
      }
    } else if (inSection) {
      sectionLines.push(line);
    }
  }
  while (sectionLines.length > 0 && sectionLines[sectionLines.length - 1]?.trim() === '') {
    sectionLines.pop();
  }
  return sectionLines.length > 0 ? sectionLines.join('\n') : null;
}

/**
 * Bare `tbd docs`: the status overview / landing page for managed docs.
 * Mirrors `tbd status`: a summary plus pointers, never the full table.
 */
class DocsOverviewHandler extends BaseCommand {
  async run(): Promise<void> {
    await this.execute(async () => {
      let tbdRoot: string;
      try {
        tbdRoot = await requireInit();
      } catch (err) {
        if (!(err instanceof NotInitializedError)) {
          throw err;
        }
        // The overview stays useful before setup (the old viewer worked
        // anywhere): point at the bundled manual and at initialization.
        const colors = this.output.getColors();
        console.log(`${colors.bold('tbd docs')}: managed documentation`);
        console.log('');
        console.log('  tbd is not initialized in this repo (run: tbd setup --auto).');
        console.log('  The CLI manual is bundled and always available:');
        console.log('');
        console.log('  Learn more: tbd docs show tbd-docs   (alias: tbd docs manual)');
        return;
      }
      const manifest = await readForkManifest(tbdRoot);

      const { files, localDirs } = await loadServeContext(tbdRoot);
      let total = 0;
      const entries: DocMapEntry[] = [];
      const seenLocal = new Set<string>();
      for (const kind of RESOLVABLE_KINDS) {
        const cache = new DocCache(effectiveServePaths(kind, localDirs), tbdRoot);
        await cache.load(this.docCacheOptions);
        for (const doc of cache.list()) {
          // local_dirs serve every kind; inventory counts each local doc once.
          if (localDirs.includes(doc.sourceDir)) {
            if (seenLocal.has(doc.path)) {
              continue;
            }
            seenLocal.add(doc.path);
          }
          total += 1;
          if (this.ctx.json) {
            entries.push(servedEntryFor(tbdRoot, kind, doc, manifest, files, localDirs).entry);
          }
        }
      }

      if (this.ctx.json) {
        // The overview is the docmap rendered in summary form; --json emits
        // the docmap itself (one data model, one renderer).
        this.output.data(createDocMap(entries, { name: 'tbd-docs' }));
        return;
      }

      const drift = await computeForkDriftSummary(tbdRoot, FORK_DIR, manifest);
      const colors = this.output.getColors();
      console.log(`${colors.bold('tbd docs')}: managed documentation`);
      console.log('');

      if (drift.forks === 0) {
        console.log(
          `  ${total} docs available in the cache (.tbd/docs/, gitignored); none forked into the repo.`,
        );
        // One menu, shared with the setup Docs summary (docs-menu.ts).
        const [intro, ...postures] = docsPostureMenuLines();
        console.log(`  ${intro}`);
        console.log('');
        for (const line of postures.slice(0, -1)) {
          console.log(`  ${line}`);
        }
        console.log('');
        console.log(`  ${postures[postures.length - 1]}`);
        console.log(
          `  Learn more:    tbd docs show tbd-docs   (the manual; alias: tbd docs manual)`,
        );
        return;
      }

      const upstream = total - drift.forks;
      console.log(
        `  ${total} available  (${upstream} upstream, ${drift.forks} forked into ${FORK_DIR}/)`,
      );
      const parts = [`${drift.customized} customized`];
      if (drift.stale > 0) {
        parts.push(`${drift.stale} with upstream updates; run 'tbd docs update'`);
      }
      if (drift.conflicted > 0) {
        parts.push(`${drift.conflicted} conflict pending`);
      }
      if (drift.missing > 0) {
        parts.push(`${drift.missing} missing; see 'tbd docs status'`);
      }
      if (drift.local > 0) {
        parts.push(`${drift.local} local`);
      }
      console.log(`  ${drift.forks} forked: ${parts.join(', ')}`);
      console.log('');
      console.log('  Inspect:    tbd docs status');
      console.log('  Browse:     tbd docs list');
      console.log('  Update:     tbd docs update');
      console.log('  Learn more: tbd docs show tbd-docs');
    }, 'Failed to read docs overview');
  }
}

interface ShowOptions {
  section?: string;
  sections?: boolean;
  kind?: string;
}

/**
 * `tbd docs show <names...>`: kind-agnostic read of any managed doc. The
 * reserved `tbd-docs` name serves the bundled CLI manual (with `--section`
 * navigation, relocated here from the old bare `tbd docs` viewer). Several
 * names read as one all-or-nothing batch; section navigation stays
 * single-doc.
 */
class DocsShowHandler extends BaseCommand {
  async run(names: string[], options: ShowOptions): Promise<void> {
    if (names.length === 1) {
      await this.runSingle(names[0]!, options);
      return;
    }
    await this.runMulti(names, options);
  }

  /**
   * Multi-name read: every name must resolve before anything prints (the same
   * fail-closed rule as the other multi-target reads); duplicates render
   * once. Kind caches load once per kind, not per name.
   */
  private async runMulti(names: string[], options: ShowOptions): Promise<void> {
    await this.execute(async () => {
      if (options.section !== undefined || options.sections) {
        throw new ValidationError('--section/--sections apply to a single doc; pass one name');
      }

      // Self-docs stay readable before init in the multi form too: a batch
      // made up entirely of bundled root docs never needs a repository.
      // Mixed batches require init because managed names need the cache.
      let tbdRoot: string;
      try {
        tbdRoot = await requireInit();
      } catch (err) {
        if (!(err instanceof NotInitializedError)) {
          throw err;
        }
        if (!names.every((name) => BUNDLED_ROOT_DOCS[name])) {
          throw err;
        }
        const seen = new Set<string>();
        const bundled: { name: string; content: string }[] = [];
        for (const name of names) {
          if (seen.has(name)) {
            continue;
          }
          seen.add(name);
          bundled.push({ name, content: await readBundledRootDoc(BUNDLED_ROOT_DOCS[name]!) });
        }
        if (this.ctx.json) {
          this.output.data(bundled);
          return;
        }
        const combined = bundled.map((b) => b.content).join('\n\n');
        if (shouldUseInteractiveOutput(this.ctx)) {
          await paginateOutput(await renderMarkdown(combined, this.ctx.color), true);
        } else {
          console.log(combined);
        }
        return;
      }
      const requestedKind = parseKindOption(options.kind);
      const kinds = requestedKind ? [requestedKind] : RESOLVABLE_KINDS;
      const serveCtx = await loadServeContext(tbdRoot);
      const caches = new Map<ForkKind, DocCache>();
      for (const kind of kinds) {
        const cache = new DocCache(effectiveServePaths(kind, serveCtx.localDirs), tbdRoot);
        await cache.load(this.docCacheOptions);
        caches.set(kind, cache);
      }

      interface ResolvedManagedDoc {
        name: string;
        content: string;
        kind?: ForkKind;
        sourceDir: string;
        path: string;
        cacheSource?: string | null;
      }
      const resolvedDocs: ResolvedManagedDoc[] = [];
      const misses: string[] = [];
      const seenPaths = new Set<string>();
      const seenNames = new Set<string>();
      for (const name of names) {
        // Bundled root docs carry no path, so dedupe by name as well.
        if (seenNames.has(name)) {
          continue;
        }
        seenNames.add(name);
        const matches: ResolvedManagedDoc[] = [];
        for (const kind of kinds) {
          const hit = caches.get(kind)!.get(name);
          if (hit) {
            matches.push({
              name,
              kind,
              content: hit.doc.content,
              sourceDir: hit.doc.sourceDir,
              path: hit.doc.path,
              cacheSource: hit.doc.cacheSource,
            });
          }
        }
        // local_dirs serve every kind, so one local file matches under each
        // kind probe; identical paths are one doc, not an ambiguity.
        const uniquePaths = new Set(matches.map((m) => m.path));
        if (uniquePaths.size === 1 && matches.length > 1) {
          matches.length = 1;
        }
        if (matches.length === 0) {
          const bundledFallback = BUNDLED_ROOT_DOCS[name];
          if (bundledFallback) {
            matches.push({
              name,
              content: await readBundledRootDoc(bundledFallback),
              sourceDir: '',
              path: '',
            });
          } else {
            misses.push(name);
            continue;
          }
        } else if (matches.length > 1) {
          const kindList = matches.map((m) => m.kind).join(', ');
          throw new CLIError(
            `"${name}" exists in multiple kinds (${kindList}). Use --kind to disambiguate.`,
          );
        }
        const match = matches[0]!;
        if (match.path) {
          if (seenPaths.has(match.path)) {
            continue;
          }
          seenPaths.add(match.path);
        }
        resolvedDocs.push(match);
      }
      if (misses.length > 0) {
        throw new NotFoundError('Doc', `${misses.join(', ')} (run \`tbd docs list\` to see names)`);
      }

      if (this.ctx.json) {
        this.output.data(
          resolvedDocs.map((m) => {
            if (!m.path || !m.kind) {
              return { name: m.name, content: m.content };
            }
            const { entry } = servedEntryFor(
              tbdRoot,
              m.kind,
              m,
              serveCtx.manifest,
              serveCtx.files,
              serveCtx.localDirs,
            );
            return { ...entry, content: m.content };
          }),
        );
        return;
      }

      if (!this.ctx.quiet) {
        for (const m of resolvedDocs) {
          if (!m.path) {
            continue;
          }
          const rel = relative(tbdRoot, m.path).split('\\').join('/');
          if (m.sourceDir.startsWith(FORK_DIR)) {
            process.stderr.write(`(serving forked copy: ${rel})\n`);
          } else if (serveCtx.localDirs.includes(m.sourceDir)) {
            process.stderr.write(`(serving local doc: ${rel})\n`);
          }
        }
      }
      const combined = resolvedDocs.map((m) => m.content).join('\n\n');
      if (shouldUseInteractiveOutput(this.ctx)) {
        await paginateOutput(await renderMarkdown(combined, this.ctx.color), true);
      } else {
        console.log(combined);
      }
    }, 'Failed to show doc');
  }

  private async runSingle(name: string, options: ShowOptions): Promise<void> {
    await this.execute(async () => {
      let content: string;
      let provenance: string | null = null;

      const bundledFallback = BUNDLED_ROOT_DOCS[name];
      let tbdRoot: string | null = null;
      if (bundledFallback) {
        try {
          tbdRoot = await requireInit();
        } catch (err) {
          if (!(err instanceof NotInitializedError)) {
            throw err;
          }
        }
      } else {
        tbdRoot = await requireInit();
      }

      if (tbdRoot === null) {
        // Self-docs stay readable before init.
        content = await readBundledRootDoc(bundledFallback!);
      } else {
        const requestedKind = parseKindOption(options.kind);
        const kinds = requestedKind ? [requestedKind] : RESOLVABLE_KINDS;
        const {
          manifest: showManifest,
          files: showFiles,
          localDirs,
        } = await loadServeContext(tbdRoot);
        const matches: {
          kind: ForkKind;
          content: string;
          sourceDir: string;
          path: string;
          cacheSource?: string | null;
        }[] = [];
        for (const kind of kinds) {
          const cache = new DocCache(effectiveServePaths(kind, localDirs), tbdRoot);
          await cache.load(this.docCacheOptions);
          const hit = cache.get(name);
          if (hit) {
            matches.push({
              kind,
              content: hit.doc.content,
              sourceDir: hit.doc.sourceDir,
              path: hit.doc.path,
              cacheSource: hit.doc.cacheSource,
            });
          }
        }
        // local_dirs serve every kind, so one local file matches under each
        // kind probe; identical paths are one doc, not an ambiguity.
        const uniquePaths = new Set(matches.map((m) => m.path));
        if (uniquePaths.size === 1 && matches.length > 1) {
          matches.length = 1;
        }
        if (matches.length === 0) {
          if (bundledFallback) {
            // Initialized but cache not yet synced with the self-docs.
            content = await readBundledRootDoc(bundledFallback);
          } else {
            throw new NotFoundError('Doc', `"${name}" (run \`tbd docs list\` to see names)`);
          }
        } else if (matches.length > 1) {
          const kindList = matches.map((m) => m.kind).join(', ');
          throw new CLIError(
            `"${name}" exists in multiple kinds (${kindList}). Use --kind to disambiguate.`,
          );
        } else {
          const match = matches[0]!;
          content = match.content;
          if (this.ctx.json && !options.sections) {
            const { entry } = servedEntryFor(
              tbdRoot,
              match.kind,
              { ...match, name },
              showManifest,
              showFiles,
              localDirs,
            );
            this.output.data({ ...entry, content });
            return;
          }
          if (match.sourceDir.startsWith(FORK_DIR)) {
            provenance = `(serving forked copy: ${relative(tbdRoot, match.path).split('\\').join('/')})`;
          } else if (localDirs.includes(match.sourceDir)) {
            provenance = `(serving local doc: ${relative(tbdRoot, match.path).split('\\').join('/')})`;
          }
        }
      }

      const sections = extractSections(content);

      if (options.sections) {
        this.output.data(sections, () => {
          const colors = this.output.getColors();
          console.log(colors.bold(`Sections in ${name}:`));
          console.log('');
          const maxSlugLen = Math.max(...sections.map((s) => s.slug.length));
          for (const section of sections) {
            console.log(`  ${colors.id(section.slug.padEnd(maxSlugLen))}  ${section.title}`);
          }
          console.log('');
          console.log(
            `Use ${colors.dim(`tbd docs show ${name} --section <name>`)} to view a section.`,
          );
        });
        return;
      }

      if (options.section) {
        const sectionContent = extractSection(content, sections, options.section);
        if (!sectionContent) {
          throw new NotFoundError(
            'Section',
            `"${options.section}" (use --sections to see available sections)`,
          );
        }
        content = sectionContent;
      }

      // Provenance to stderr so piped stdout stays clean (on by default;
      // the extra context helps agents recall which docs are customized).
      if (provenance && !this.ctx.quiet && !this.ctx.json) {
        process.stderr.write(`${provenance}\n`);
      }

      if (shouldUseInteractiveOutput(this.ctx)) {
        const rendered = await renderMarkdown(content, this.ctx.color);
        await paginateOutput(rendered, true);
      } else {
        console.log(content);
      }
    }, 'Failed to show doc');
  }
}

interface AddOptions {
  kind?: string;
  name?: string;
}

/**
 * `tbd docs add <docref>`: register an external doc in the cache. The unified
 * form of the per-kind --add flags (which remain as aliases); the canonical
 * docref is what config records.
 */
class DocsAddHandler extends BaseCommand {
  async run(docref: string, options: AddOptions): Promise<void> {
    await this.execute(async () => {
      const tbdRoot = await requireInit();
      const kind = parseKindOption(options.kind);
      if (!kind) {
        throw new CLIError('--kind is required (guideline|shortcut|template|reference)');
      }
      const inferredName = (() => {
        const parsed = parseDocRef(docref);
        const p =
          parsed.kind === 'url'
            ? new URL(parsed.url).pathname
            : 'path' in parsed
              ? parsed.path
              : '';
        const base = p.split('/').filter(Boolean).pop() ?? '';
        return base.endsWith('.md') ? base.slice(0, -3) : base;
      })();
      const finalName = options.name ?? inferredName;
      if (!finalName) {
        throw new CLIError('--name is required when it cannot be inferred from the docref');
      }

      console.log(`Adding ${kind}: ${finalName}`);
      const result = await addDoc(tbdRoot, {
        url: docref,
        name: finalName,
        docType: kind as DocType,
      });
      console.log(`  Source: ${result.source}`);
      if (result.usedGhCli) {
        const colors = this.output.getColors();
        console.log(colors.dim('  (fetched via gh CLI due to direct access restriction)'));
      }
      this.output.success(`Added to .tbd/docs/${result.destPath}`);
      console.log(`  Config updated (docs_cache.files): ${result.source}`);
      console.log('');
      console.log(
        `Run 'tbd docs list' to verify, or 'tbd docs fork ${finalName}' to make it visible.`,
      );
    }, 'Failed to add doc');
  }
}

/** `tbd docs sync`: refresh the gitignored docs cache (canonical command). */
class DocsSyncHandler extends BaseCommand {
  async run(): Promise<void> {
    await this.execute(async () => {
      const tbdRoot = await requireInit();
      if (this.ctx.dryRun) {
        const result = await syncDocsWithDefaults(tbdRoot, { dryRun: true });
        const preview = printDocSyncDryRun(this.output, result);
        if (this.output.isJson) {
          // One stdout document, also when nothing would change, shaped like the
          // `docs` part of `tbd sync --dry-run --json`.
          this.output.dryRun(preview.action, { docs: preview.counts });
        }
        return;
      }
      const spinner = this.output.spinner('Syncing docs...');
      const result = await syncDocsWithDefaults(tbdRoot);
      spinner.stop();
      printDocSyncResult(this.output, result);
      await printForkDriftNotice(this.output, tbdRoot);
    }, 'Failed to sync docs');
  }
}

export const docsCommand = new Command('docs')
  .description('Manage tbd-served docs: browse, fork into your repo, and pull upstream updates')
  .action(async (_options: unknown, command: Command) => {
    await new DocsOverviewHandler(command).run();
  });

docsCommand
  .command('show')
  .description('Read managed docs by name (tbd-docs is the CLI manual)')
  .argument('<names...>', 'doc name(s) (e.g. python-rules, tbd-docs)')
  .option('--section <name>', 'show one section of the doc')
  .option('--sections', 'list the doc’s sections')
  .option('--kind <kind>', 'restrict to a kind (guideline|shortcut|template|reference)')
  .action(async (names: string[], options: ShowOptions, command: Command) => {
    await new DocsShowHandler(command).run(names, options);
  });

docsCommand
  .command('manual')
  .description('Show the tbd CLI manual (alias for: tbd docs show tbd-docs)')
  .argument('[topic]', 'section to display (e.g. "commands", "id-system")')
  .option('--section <name>', 'show one section of the manual')
  .option('--sections', 'list the manual’s sections')
  .action(async (topic: string | undefined, options: ShowOptions, command: Command) => {
    await new DocsShowHandler(command).run([MANUAL_DOC_NAME], {
      ...options,
      section: options.section ?? topic,
    });
  });

docsCommand
  .command('add')
  .description(
    'Register an external doc in the cache by docref (URL, github:o/r@ref//path, ./local)',
  )
  .argument('<docref>', 'source docref')
  .option('--kind <kind>', 'doc kind (guideline|shortcut|template|reference)')
  .option('--name <name>', 'doc name (defaults to the source filename)')
  .action(async (docref: string, options: AddOptions, command: Command) => {
    await new DocsAddHandler(command).run(docref, options);
  });

docsCommand
  .command('sync')
  .description('Refresh the gitignored docs cache (.tbd/docs/) from bundled and URL sources')
  .action(async (_options: unknown, command: Command) => {
    await new DocsSyncHandler(command).run();
  });

// Fork lifecycle operations (fork / unfork / status / list / update / diff).
registerForkSubcommands(docsCommand);
