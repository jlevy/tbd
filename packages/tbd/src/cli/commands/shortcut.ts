/**
 * `tbd shortcut` - Find and output documentation shortcuts.
 *
 * Shortcuts are reusable instruction templates for common tasks.
 * Give a name or description and tbd will find the matching shortcut.
 *
 * See: docs/project/specs/active/plan-2026-01-22-doc-cache-abstraction.md
 */

import { Command } from 'commander';
import pc from 'picocolors';

import { BaseCommand } from '../lib/base-command.js';
import { SHORTCUT_AGENT_HEADER } from '../lib/doc-prompts.js';
import { requireInit, CLIError } from '../lib/errors.js';
import { DocCache, SCORE_PREFIX_MATCH } from '../../file/doc-cache.js';
import { addDoc } from '../../file/doc-add.js';
import { generateDefaultDocCacheConfig } from '../../file/doc-sync.js';
import { readConfig } from '../../file/config.js';
import { CACHE_SHORTCUT_PATHS, FORK_SHORTCUTS_DIR } from '../../lib/paths.js';
import { truncate } from '../../lib/truncate.js';
import { formatDocSize } from '../../lib/format-utils.js';
import { getTerminalWidth, outputDocumentContent } from '../lib/output.js';

interface ShortcutOptions {
  list?: boolean;
  all?: boolean;
  refresh?: boolean;
  quiet?: boolean;
  category?: string;
  add?: string;
  name?: string;
}

/**
 * Shortcut categories for filtering.
 * Categories are read from frontmatter.
 */
type ShortcutCategory =
  | 'planning'
  | 'documentation'
  | 'review'
  | 'git'
  | 'cleanup'
  | 'session'
  | 'meta';

class ShortcutHandler extends BaseCommand {
  async run(queries: string[], options: ShortcutOptions): Promise<void> {
    await this.execute(async () => {
      // Add mode
      if (options.add) {
        if (!options.name) {
          throw new CLIError('--name is required when using --add');
        }
        const tbdRoot = await requireInit();
        console.log(`Adding shortcut: ${options.name}`);
        console.log(`  URL: ${options.add}`);
        const result = await addDoc(tbdRoot, {
          url: options.add,
          name: options.name,
          docType: 'shortcut',
        });
        if (result.usedGhCli) {
          console.log(pc.dim('  (fetched via gh CLI due to direct access restriction)'));
        }
        console.log(pc.green(`  Added to ${result.destPath}`));
        console.log(pc.green(`  Config updated with source: ${result.rawUrl}`));
        console.log('');
        console.log('Run `tbd shortcut --list` to verify.');
        return;
      }

      // Get tbd root (supports running from subdirectories)
      const tbdRoot = await requireInit();

      // Read config to get lookup paths (fall back to the cache defaults). The
      // fork dir is prepended structurally, not via config: a persisted
      // lookup_path (setup writes one into every repo) must not be able to turn
      // off fork shadowing (tbd-design.md §2.9 invariant 1).
      const config = await readConfig(tbdRoot);
      const configured = config.docs_cache?.lookup_path ?? CACHE_SHORTCUT_PATHS;
      const lookupPaths = [
        FORK_SHORTCUTS_DIR,
        ...configured.filter((p) => p !== FORK_SHORTCUTS_DIR),
      ];

      // Create and load the doc cache with proper base directory
      const cache = new DocCache(lookupPaths, tbdRoot);
      await cache.load(this.docCacheOptions);

      // Refresh mode: regenerate cache and update skill files
      if (options.refresh) {
        await this.handleRefresh(cache, tbdRoot, options.quiet);
        return;
      }

      // List mode
      if (options.list || options.category) {
        await this.handleList(cache, options.all, options.category);
        return;
      }

      // No query: show explanation + help
      if (queries.length === 0) {
        await this.handleNoQuery(cache);
        return;
      }

      // One or more queries: several names load as one all-or-nothing batch
      await this.handleQueries(cache, queries);
    }, 'Failed to find shortcut');
  }

  /**
   * Handle one or more queries. A single query keeps the legacy behavior
   * (including low-confidence suggestions). Multiple queries resolve
   * all-or-nothing before any content prints; duplicates render once and the
   * agent header appears once for the whole batch.
   */
  private async handleQueries(cache: DocCache, queries: string[]): Promise<void> {
    if (queries.length === 1) {
      await this.handleQuery(cache, queries[0]!);
      return;
    }

    const bundledNames = await this.bundledShortcutNames();
    const found: { name: string; title?: string; score: number; content: string }[] = [];
    const bundledMisses: string[] = [];
    const misses: string[] = [];
    const seen = new Set<string>();
    for (const query of queries) {
      const exact = cache.get(query);
      if (!exact && bundledNames.has(this.normalizeShortcutName(query))) {
        bundledMisses.push(query);
        continue;
      }
      const best = exact ?? cache.search(query, 1)[0];
      if (!best || best.score < SCORE_PREFIX_MATCH) {
        misses.push(query);
        continue;
      }
      if (seen.has(best.doc.name)) {
        continue;
      }
      seen.add(best.doc.name);
      found.push({
        name: best.doc.name,
        title: best.doc.frontmatter?.title,
        score: best.score,
        content: best.doc.content,
      });
    }
    const bundledMiss = this.bundledShortcutCacheError(bundledMisses);
    if (bundledMiss) {
      throw bundledMiss;
    }
    if (misses.length > 0) {
      throw this.missingShortcutError(misses);
    }

    if (this.ctx.json) {
      this.output.data(found);
      return;
    }
    await outputDocumentContent(
      this.ctx,
      found.map((f) => f.content).join('\n\n'),
      SHORTCUT_AGENT_HEADER,
    );
  }

  /**
   * Handle --refresh mode: no-op since shortcuts are now generated on-the-fly.
   * Kept for backward compatibility.
   */
  private async handleRefresh(cache: DocCache, _tbdRoot: string, quiet?: boolean): Promise<void> {
    const docs = cache.list();

    // Count shortcuts (excluding system docs)
    const shortcutCount = docs.filter(
      (d) =>
        d.name !== 'skill-baseline' &&
        d.name !== 'skill-brief' &&
        d.name !== 'skill-minimal' &&
        d.name !== 'shortcut-explanation',
    ).length;

    if (!quiet) {
      if (this.ctx.json) {
        this.output.data({
          refreshed: true,
          shortcutCount,
          message: 'Shortcuts are now generated on-the-fly (no cache)',
        });
      } else {
        console.log(`${shortcutCount} shortcut(s) available (generated on-the-fly)`);
      }
    }
  }

  /**
   * Handle --list mode: show all available shortcuts.
   */
  private async handleList(
    cache: DocCache,
    includeAll?: boolean,
    category?: string,
  ): Promise<void> {
    let docs = cache.list(includeAll);

    // Filter by category if specified (read from frontmatter)
    if (category) {
      docs = docs.filter((d) => {
        const docCategory = d.frontmatter?.category as ShortcutCategory | undefined;
        return docCategory === category;
      });
    }

    if (this.ctx.json) {
      this.output.data(
        docs.map((d) => ({
          name: d.name,
          title: d.frontmatter?.title,
          description: d.frontmatter?.description,
          category: d.frontmatter?.category,
          path: d.path,
          sourceDir: d.sourceDir,
          sizeBytes: d.sizeBytes,
          approxTokens: d.approxTokens,
          shadowed: cache.isShadowed(d),
        })),
      );
      return;
    }

    if (docs.length === 0) {
      console.log('No shortcuts found.');
      console.log('Run `tbd setup --auto` to install built-in shortcuts.');
      return;
    }

    const maxWidth = getTerminalWidth();

    for (const doc of docs) {
      const shadowed = cache.isShadowed(doc);
      const name = doc.name;
      const title = doc.frontmatter?.title;
      const description = doc.frontmatter?.description ?? this.extractFallbackText(doc.content);

      if (shadowed) {
        // Muted style for shadowed entries
        const line = `${name} (${doc.sourceDir}) [shadowed]`;
        console.log(pc.dim(truncate(line, maxWidth)));
      } else {
        // Line 1: name (bold) + size/token info (dimmed)
        const sizeInfo = formatDocSize(doc.sizeBytes, doc.approxTokens);
        console.log(`${pc.bold(name)} ${pc.dim(sizeInfo)}`);

        // Line 2+: Indented "Title: Description"
        // Only truncate fallback body text; never truncate actual title/description
        const hasFrontmatter = title ?? doc.frontmatter?.description;
        const content =
          title && description ? `${title}: ${description}` : (title ?? description ?? '');
        if (content) {
          this.printWrappedDescription(content, maxWidth, !hasFrontmatter);
        }
      }
    }
  }

  /**
   * Extract fallback text from content when no frontmatter description exists.
   * Strips frontmatter and markdown syntax, takes first text, condenses whitespace.
   */
  private extractFallbackText(content: string): string | undefined {
    // Strip YAML frontmatter if present
    let text = content;
    if (text.startsWith('---')) {
      const endIndex = text.indexOf('---', 3);
      if (endIndex !== -1) {
        text = text.slice(endIndex + 3);
      }
    }

    // Strip markdown headers (# Title -> Title)
    text = text.replace(/^#+\s*/gm, '');
    // Strip bold/italic markers
    text = text.replace(/\*\*|__|\*|_/g, '');
    // Strip code blocks
    text = text.replace(/```[\s\S]*?```/g, '');
    // Strip inline code
    text = text.replace(/`[^`]+`/g, '');
    // Strip blockquotes
    text = text.replace(/^>\s*/gm, '');

    // Condense all whitespace to single spaces and trim
    text = text.replace(/\s+/g, ' ').trim();

    // Return first chunk of text (up to ~200 chars for reasonable fallback)
    if (text.length === 0) {
      return undefined;
    }
    return text.slice(0, 200);
  }

  /**
   * Print description indented, wrapped across lines.
   * @param text - Text to print
   * @param maxWidth - Terminal width
   * @param shouldTruncate - If true, truncate to two lines; if false, wrap all lines
   */
  private printWrappedDescription(text: string, maxWidth: number, shouldTruncate: boolean): void {
    const indent = '   ';
    const availableWidth = maxWidth - indent.length;

    if (text.length <= availableWidth) {
      // Fits on one line
      console.log(`${indent}${text}`);
      return;
    }

    if (shouldTruncate) {
      // Truncate to two lines max (for fallback body text)
      const firstLine = this.wrapAtWord(text, availableWidth);
      const remainder = text.slice(firstLine.length).trimStart();
      console.log(`${indent}${firstLine}`);
      if (remainder) {
        console.log(`${indent}${truncate(remainder, availableWidth)}`);
      }
    } else {
      // Wrap all lines without truncation (for title/description)
      let remaining = text;
      while (remaining.length > 0) {
        if (remaining.length <= availableWidth) {
          console.log(`${indent}${remaining}`);
          break;
        }
        const line = this.wrapAtWord(remaining, availableWidth);
        console.log(`${indent}${line}`);
        remaining = remaining.slice(line.length).trimStart();
      }
    }
  }

  /**
   * Wrap text at word boundary to fit within maxWidth.
   */
  private wrapAtWord(text: string, maxWidth: number): string {
    if (text.length <= maxWidth) {
      return text;
    }
    const lastSpace = text.lastIndexOf(' ', maxWidth);
    if (lastSpace > 0) {
      return text.slice(0, lastSpace);
    }
    return text.slice(0, maxWidth);
  }

  /**
   * Handle no query: show explanation + help.
   */
  private async handleNoQuery(cache: DocCache): Promise<void> {
    // Try to find the shortcut-explanation.md
    const explanation = cache.get('shortcut-explanation');
    if (explanation) {
      await outputDocumentContent(this.ctx, explanation.doc.content);
    } else {
      // Fallback explanation
      console.log('tbd shortcut - Find and output documentation shortcuts');
      console.log('');
      console.log('Usage:');
      console.log('  tbd shortcut <name>           Find shortcut by exact name');
      console.log('  tbd shortcut <description>    Find shortcut by fuzzy match');
      console.log('  tbd shortcut --list           List all available shortcuts');
      console.log('  tbd shortcut --list --all     Include shadowed shortcuts');
      console.log('');
      console.log('No shortcuts found. Run `tbd setup --auto` to install built-in shortcuts.');
    }
  }

  /**
   * Handle query: exact match first, then fuzzy.
   */
  private async handleQuery(cache: DocCache, query: string): Promise<void> {
    // Try exact match first
    const exactMatch = cache.get(query);
    if (exactMatch) {
      if (this.ctx.json) {
        this.output.data({
          name: exactMatch.doc.name,
          title: exactMatch.doc.frontmatter?.title,
          score: exactMatch.score,
          content: exactMatch.doc.content,
        });
      } else {
        await outputDocumentContent(this.ctx, exactMatch.doc.content, SHORTCUT_AGENT_HEADER);
      }
      return;
    }

    const bundledNames = await this.bundledShortcutNames();
    const bundledMiss = bundledNames.has(this.normalizeShortcutName(query))
      ? this.bundledShortcutCacheError([query])
      : null;
    if (bundledMiss) {
      throw bundledMiss;
    }

    // Fuzzy match
    const matches = cache.search(query, 5);
    if (matches.length === 0) {
      console.log(`No shortcut found matching: ${query}`);
      console.log('Run `tbd shortcut --list` to see available shortcuts.');
      return;
    }

    const best = matches[0]!;
    // Use PREFIX_MATCH (0.9) as threshold for high confidence
    // Below this, show suggestions instead of auto-selecting
    if (best.score < SCORE_PREFIX_MATCH) {
      // Low confidence - show suggestions instead
      console.log(`No exact match for "${query}". Did you mean:`);
      for (const m of matches) {
        const name = m.doc.frontmatter?.title ?? m.doc.name;
        console.log(`  ${name} ${pc.dim(`(score: ${m.score.toFixed(2)})`)}`);
      }
      return;
    }

    // Good fuzzy match - output it
    if (this.ctx.json) {
      this.output.data({
        name: best.doc.name,
        title: best.doc.frontmatter?.title,
        score: best.score,
        content: best.doc.content,
      });
    } else {
      await outputDocumentContent(this.ctx, best.doc.content, SHORTCUT_AGENT_HEADER);
    }
  }

  /** Build an actionable error for absent shortcuts, including stale managed caches. */
  private missingShortcutError(queries: string[]): CLIError {
    return new CLIError(
      `No shortcut found matching: ${queries.join(', ')}\n` +
        'Run `tbd shortcut --list` to see available shortcuts.',
    );
  }

  /** Return exact shortcut names shipped by this CLI. */
  private async bundledShortcutNames(): Promise<Set<string>> {
    const bundledDocs = await generateDefaultDocCacheConfig();
    return new Set(
      Object.keys(bundledDocs)
        .filter(
          (path) => path.startsWith('shortcuts/system/') || path.startsWith('shortcuts/standard/'),
        )
        .map((path) => path.slice(path.lastIndexOf('/') + 1, -3)),
    );
  }

  /** Normalize an exact lookup name for comparison with bundled shortcuts. */
  private normalizeShortcutName(query: string): string {
    return query.endsWith('.md') ? query.slice(0, -3) : query;
  }

  /** Diagnose a shortcut shipped by this CLI but absent from the repository cache. */
  private bundledShortcutCacheError(queries: string[]): CLIError | null {
    const bundledMisses = queries.map((query) => this.normalizeShortcutName(query));

    if (bundledMisses.length > 0) {
      const subject =
        bundledMisses.length === 1
          ? `the "${bundledMisses[0]}" shortcut`
          : `these shortcuts: ${bundledMisses.map((name) => `"${name}"`).join(', ')}`;
      return new CLIError(
        `The installed tbd includes ${subject}, but this repository's managed docs and ` +
          'generated agent guidance are stale.\n' +
          'Run `tbd setup --auto` to refresh them, then retry.',
      );
    }

    return null;
  }
}

export const shortcutCommand = new Command('shortcut')
  .description('Find and output documentation shortcuts')
  .argument('[queries...]', 'Shortcut name(s) or description to search for')
  .option('--list', 'List all available shortcuts')
  .option('--all', 'Include shadowed shortcuts (use with --list)')
  .option(
    '--category <category>',
    'Filter by category: cleanup, documentation, git, meta, planning, research, review, session, testing, workflow',
  )
  .option('--refresh', 'Refresh the cached shortcut directory')
  .option('--quiet', 'Suppress output (use with --refresh)')
  .option('--add <url>', 'Add a shortcut from a URL')
  .option('--name <name>', 'Name for the added shortcut (required with --add)')
  .action(async (queries: string[], options: ShortcutOptions, command) => {
    const handler = new ShortcutHandler(command);
    await handler.run(queries, options);
  });
