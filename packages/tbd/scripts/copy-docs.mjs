#!/usr/bin/env node
/* global process */

/**
 * Cross-platform script to copy and compose docs for build.
 *
 * Source files live in packages/tbd/docs/ (lowercase filenames):
 * - docs/tbd-docs.md, docs/tbd-design.md, etc. - packaged documentation
 * - docs/install/ - header files for composing skill files
 * - docs/shortcuts/ - system and standard shortcuts
 *
 * During build:
 * - prebuild: Copy README.md to package root for npm publishing
 * - postbuild: Copy source docs to dist/docs/ and compose SKILL.md
 *
 * Note: SKILL.md is composed here with the bundled shortcut & guideline directory
 * for `skills/tbd/SKILL.md` (static installs) and `tbd prime --full`. At `tbd setup`
 * time, any bundled directory is replaced with a repo-aware directory that also
 * includes project-local shortcuts and guidelines.
 *
 * Uses atomic writes to prevent partial/corrupted files if process crashes.
 */

import { mkdirSync, readFileSync, readdirSync, statSync, chmodSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'atomically';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const repoRoot = join(root, '..', '..');

// Source documentation directory (packages/tbd/docs/)
const DOCS_DIR = join(root, 'docs');
const INSTALL_DIR = join(DOCS_DIR, 'install');
const SHORTCUTS_DIR = join(DOCS_DIR, 'shortcuts');
const SHORTCUTS_SYSTEM_DIR = join(SHORTCUTS_DIR, 'system');
const GUIDELINES_DIR = join(DOCS_DIR, 'guidelines');
const TEMPLATES_DIR = join(DOCS_DIR, 'templates');
const REFERENCES_DIR = join(DOCS_DIR, 'references');

/**
 * Packaged documentation files (in packages/tbd/docs/).
 */
const PACKAGED_DOCS = ['tbd-docs.md', 'tbd-design.md', 'tbd-closing.md', 'tbd-prime.md'];

/**
 * Atomically copy a file by reading content and writing via atomically library.
 * @param {string} src - Source file path
 * @param {string} dest - Destination file path
 * @param {boolean} preserveMode - If true, preserves source file's mode (permissions)
 */
async function atomicCopy(src, dest, preserveMode = false) {
  const content = readFileSync(src);
  await writeFile(dest, content);
  if (preserveMode) {
    const srcStat = statSync(src);
    chmodSync(dest, srcStat.mode);
  }
}

/**
 * Recursively copy a directory using atomic writes.
 * @param {string} srcDir - Source directory path
 * @param {string} destDir - Destination directory path
 */
async function copyDir(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = join(srcDir, entry.name);
    const destPath = join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await atomicCopy(srcPath, destPath);
    }
  }
}

const phase = process.argv[2] || 'prebuild';

if (phase === 'prebuild') {
  // Copy README to package root for npm publishing
  await atomicCopy(join(repoRoot, 'README.md'), join(root, 'README.md'));
} else if (phase === 'postbuild') {
  const distDocs = join(root, 'dist', 'docs');
  mkdirSync(distDocs, { recursive: true });

  // Copy packaged docs from docs/ to dist/docs/
  for (const filename of PACKAGED_DOCS) {
    const src = join(DOCS_DIR, filename);
    if (existsSync(src)) {
      await atomicCopy(src, join(distDocs, filename));
    }
  }

  // Compose SKILL.md (portable, no Claude-specific frontmatter) and SKILL-claude.md
  // (Claude Code mirror with allowed-tools) from their respective headers + skill-baseline.md
  // + the bundled shortcut/guideline directory (generated directly via DocCache under tsx so
  // skills/tbd/SKILL.md carries every unified route and example request without polluting
  // the public CLI exports or running CLI top-level handlers).
  const { DocCache, generateShortcutDirectory } = await import('../src/file/doc-cache.js');
  const shortcutCache = new DocCache(['docs/shortcuts/standard'], root);
  await shortcutCache.load({ quiet: true, skipAutoSync: true });
  const guidelinesCache = new DocCache(['docs/guidelines'], root);
  await guidelinesCache.load({ quiet: true, skipAutoSync: true });
  if (shortcutCache.list().length === 0 || guidelinesCache.list().length === 0) {
    throw new Error(
      `copy-docs.mjs failed to load bundled docs (shortcuts=${shortcutCache.list().length}, guidelines=${guidelinesCache.list().length})`,
    );
  }
  const bundledDirectory = generateShortcutDirectory(shortcutCache.list(), guidelinesCache.list());

  // Normalize CRLF/CR to LF immediately so Windows checkouts (`core.autocrlf=true`)
  // strip frontmatter and the trailing doc footer identically to POSIX.
  const normalizeLf = (text) => text.replace(/\r\n?/g, '\n');
  const portableHeader = normalizeLf(
    readFileSync(join(INSTALL_DIR, 'portable-header.md'), 'utf-8'),
  );
  const claudeHeader = normalizeLf(readFileSync(join(INSTALL_DIR, 'claude-header.md'), 'utf-8'));
  const skillContent = normalizeLf(
    readFileSync(join(SHORTCUTS_SYSTEM_DIR, 'skill-baseline.md'), 'utf-8'),
  );
  // The header provides the document frontmatter, so strip the baseline's own
  // leading frontmatter; otherwise the composed SKILL.md carries a stray `---`
  // block mid-document (renders wrong and is not flowmark-stable).
  const rawSkillBody = skillContent
    .replace(/^\uFEFF?---\n[\s\S]*?\n---\n+/, '')
    .replace(/^\n+/, '')
    .trimEnd();
  const footerMarker =
    '<!-- This document follows common-doc-guidelines.md.\nSee github.com/jlevy/practical-prose and review guidelines before editing.\n-->';
  let bodyWithoutFooter = rawSkillBody;
  if (bodyWithoutFooter.endsWith(footerMarker)) {
    bodyWithoutFooter = bodyWithoutFooter.slice(0, -footerMarker.length).trimEnd();
  }
  const fullBody = `${bodyWithoutFooter}\n\n${bundledDirectory}\n\n${footerMarker}\n`;
  // Join the header frontmatter directly to the body with a single newline so the
  // result is flowmark-stable (no blank line after the closing `---`). This keeps
  // the committed distribution copy from drifting when markdown formatters run.
  const composedPortableSkill = portableHeader.replace(/\n+$/, '\n') + fullBody;
  const composedClaudeSkill = claudeHeader.replace(/\n+$/, '\n') + fullBody;
  await writeFile(join(distDocs, 'SKILL.md'), composedPortableSkill);
  await writeFile(join(distDocs, 'SKILL-claude.md'), composedClaudeSkill);

  // Write the committed distribution copy of the portable skill at the repo root, for
  // skills.sh-style installers (`npx skills add`) and GitHub browsing. Kept in
  // sync with the composed portable skill via a drift test (see integration-files.test.ts).
  const distSkillPath = join(repoRoot, 'skills', 'tbd', 'SKILL.md');
  mkdirSync(dirname(distSkillPath), { recursive: true });
  await writeFile(distSkillPath, composedPortableSkill);

  // Copy skill-brief.md from shortcuts/system to dist/docs
  // (needed by `tbd skill --brief` command)
  await atomicCopy(join(SHORTCUTS_SYSTEM_DIR, 'skill-brief.md'), join(distDocs, 'skill-brief.md'));

  // Copy README.md to dist/docs
  await atomicCopy(join(root, 'README.md'), join(distDocs, 'README.md'));

  // Copy shortcuts directories to dist/docs for bundled CLI
  // These are used by `tbd setup` to copy built-in docs to user's project
  await copyDir(SHORTCUTS_DIR, join(distDocs, 'shortcuts'));

  // Copy guidelines directory to dist/docs (top-level, not under shortcuts)
  if (existsSync(GUIDELINES_DIR)) {
    await copyDir(GUIDELINES_DIR, join(distDocs, 'guidelines'));
  }

  // Copy templates directory to dist/docs (top-level, not under shortcuts)
  if (existsSync(TEMPLATES_DIR)) {
    await copyDir(TEMPLATES_DIR, join(distDocs, 'templates'));
  }

  // Copy reference docs (docref/docmap formats) to dist/docs
  if (existsSync(REFERENCES_DIR)) {
    await copyDir(REFERENCES_DIR, join(distDocs, 'references'));
  }

  // Copy install directory to dist/docs (headers for composing skill files)
  await copyDir(INSTALL_DIR, join(distDocs, 'install'));

  // Keep one canonical ESM identity for the CLI entry. Copying bin.mjs byte-for-byte
  // makes `dist/tbd` and `dist/bin.mjs` distinct modules; a lazy chunk that imports
  // ./bin.mjs would then evaluate runCli() a second time when `dist/tbd` was launched.
  const binPath = join(root, 'dist', 'bin.mjs');
  const launcherPath = join(root, 'dist', 'tbd');
  await writeFile(launcherPath, "#!/usr/bin/env node\nimport './bin.mjs';\n");
  chmodSync(launcherPath, statSync(binPath).mode);
}
