/**
 * `tbd skill` - Output AI agent skill file content.
 *
 * See: tbd-design.md §Prime-First Design
 */

import { Command } from 'commander';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BaseCommand } from '../lib/base-command.js';
import { shouldUseInteractiveOutput } from '../lib/context.js';
import { renderMarkdownWithFrontmatter, paginateOutput } from '../lib/output.js';
import { findTbdRoot } from '../../file/config.js';
import {
  DocCache,
  extractShortcutDirectory,
  generateShortcutDirectory,
} from '../../file/doc-cache.js';
import { stripFrontmatter } from '../../utils/markdown-utils.js';
import { DEFAULT_SHORTCUT_PATHS, DEFAULT_GUIDELINES_PATHS } from '../../lib/paths.js';

interface SkillOptions {
  brief?: boolean;
}

/**
 * Get the path to a bundled doc file.
 */
function getDocPath(filename: string): string {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  // When bundled, runs from dist/bin.mjs or dist/cli.mjs
  // Docs are at dist/docs/ (same level as the bundle)
  return join(__dirname, 'docs', filename);
}

/**
 * Load a doc file content.
 */
async function loadDocContent(filename: string): Promise<string> {
  // Try bundled location first
  try {
    return await readFile(getDocPath(filename), 'utf-8');
  } catch {
    // Fallback for development
  }

  // Fallback: try to read from source location during development
  try {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    // During development: src/cli/commands -> packages/tbd/docs
    const devPath = join(__dirname, '..', '..', '..', 'docs', filename);
    return await readFile(devPath, 'utf-8');
  } catch {
    throw new Error(`${filename} not found. Please rebuild the CLI.`);
  }
}

class SkillHandler extends BaseCommand {
  async run(options: SkillOptions): Promise<void> {
    await this.execute(async () => {
      let content: string;
      if (options.brief) {
        // Brief mode: just output skill-brief.md
        content = await loadDocContent('skill-brief.md');
      } else {
        // Full mode: compose header + skill-baseline.md + shortcut directory
        content = await this.composeFullSkill();
      }

      // Output with interactive formatting (colors, pagination) when appropriate
      if (shouldUseInteractiveOutput(this.ctx)) {
        const rendered = await renderMarkdownWithFrontmatter(content, this.ctx.color);
        await paginateOutput(rendered, true);
      } else {
        console.log(content);
      }
    }, 'Failed to output skill content');
  }

  /**
   * Compose the full skill output by combining:
   * 1. Portable header (YAML frontmatter, without Claude-only allowed-tools)
   * 2. Base skill content (skill-baseline.md from shortcuts/system)
   * 3. Shortcut directory (from cache or generated on-the-fly)
   */
  private async composeFullSkill(): Promise<string> {
    // Load portable header (agent-neutral YAML frontmatter)
    const header = (await loadDocContent('install/portable-header.md')).replace(/\r\n?/gu, '\n');

    // Load base skill content. The header already provides the document
    // frontmatter, so strip the baseline's own frontmatter to avoid a stray
    // `---` block mid-document (which renders wrong and is not flowmark-stable).
    const baseSkill = stripFrontmatter(
      (await loadDocContent('shortcuts/system/skill-baseline.md')).replace(/\r\n?/gu, '\n'),
    ).trimEnd();

    // Get live repo shortcut directory, falling back to bundled directory outside a tbd repo
    let directory = await this.getShortcutDirectory();
    if (!directory) {
      try {
        directory = extractShortcutDirectory(await loadDocContent('SKILL.md'));
      } catch {
        // Fallback unavailable
      }
    }

    // Place the shortcut directory before the common-doc-guidelines footer (matching setup/copy-docs).
    const footerMarker =
      '<!-- This document follows common-doc-guidelines.md.\nSee github.com/jlevy/practical-prose and review guidelines before editing.\n-->';
    const hasFooter = baseSkill.endsWith(footerMarker);
    const bodyWithoutFooter = hasFooter
      ? baseSkill.slice(0, -footerMarker.length).trimEnd()
      : baseSkill;

    let result = header.replace(/\n+$/u, '\n') + bodyWithoutFooter;
    if (directory) {
      result += '\n\n' + directory;
    }
    if (hasFooter) {
      result += '\n\n' + footerMarker;
    }

    return result;
  }

  /**
   * Generate the shortcut directory on-the-fly.
   */
  private async getShortcutDirectory(): Promise<string | null> {
    // Try to find tbd root (may not be initialized)
    const tbdRoot = await findTbdRoot(process.cwd());
    if (!tbdRoot) {
      return null;
    }

    // Load shortcuts
    const shortcutCache = new DocCache(DEFAULT_SHORTCUT_PATHS, tbdRoot);
    await shortcutCache.load(this.docCacheOptions);
    const shortcuts = shortcutCache.list();

    // Load guidelines
    const guidelinesCache = new DocCache(DEFAULT_GUIDELINES_PATHS, tbdRoot);
    await guidelinesCache.load(this.docCacheOptions);
    const guidelines = guidelinesCache.list();

    // If no docs loaded, skip directory
    if (shortcuts.length === 0 && guidelines.length === 0) {
      return null;
    }

    return generateShortcutDirectory(shortcuts, guidelines);
  }
}

export const skillCommand = new Command('skill')
  .description('Output AI agent skill file content')
  .option('--brief', 'Output condensed workflow rules only')
  .action(async (options: SkillOptions, command) => {
    const handler = new SkillHandler(command);
    await handler.run(options);
  });
