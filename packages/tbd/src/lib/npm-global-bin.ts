/**
 * Locate npm's global bin directory and decide whether it is reachable on PATH.
 *
 * tbd tells agents to install and upgrade the CLI with `npm install -g` (TBD_INSTALL_COMMAND)
 * (the skill, `tbd doctor` suggestions, and the incompatible-format error all say so).
 * That instruction silently does nothing useful when npm's global bin directory is not
 * on PATH: npm exits 0, prints an install summary, and the `tbd` binary still does not
 * resolve. Agent containers hit this whenever Node was unpacked into a directory whose
 * own `bin/` is not on PATH, which is common when a session bootstrap installs a pinned
 * Node itself rather than using a version manager.
 *
 * Scoped to npm on purpose: `npm install -g` is the instruction tbd actually gives.
 * pnpm and Bun have their own global bin resolution and their own setup commands.
 */

import { execFile } from 'node:child_process';
import { posix, win32, type PlatformPath } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** `npm prefix -g` is a local metadata read; it should never take this long. */
const NPM_PREFIX_TIMEOUT_MS = 5000;

/**
 * Path semantics for the target platform, not the running one.
 *
 * The bare `node:path` exports follow the host, so `delimiter` would be `;` and
 * `resolve` would apply drive letters when these functions run on Windows. Selecting
 * the implementation from the caller's platform keeps them testable from any host,
 * which is what the cross-platform CI matrix exercises.
 *
 * The independence from the host holds for absolute inputs. Both `resolve`
 * implementations fall back to `process.cwd()` for a relative segment, so a relative
 * PATH entry still mixes in the host's own convention. npm prefixes and PATH entries
 * are absolute in practice, so this does not arise.
 */
function pathFor(platform: NodeJS.Platform): PlatformPath {
  return platform === 'win32' ? win32 : posix;
}

/**
 * The command that reads npm's global prefix on the target platform.
 *
 * On Windows npm is `npm.cmd`, and a `.cmd` is a script for the command interpreter
 * rather than an executable image, so `CreateProcess` cannot launch it and
 * `child_process.execFile` fails with ENOENT. Route it through `cmd.exe` there, matching
 * `openWebBrowser` in `cli/web/server.ts`. Preferred over `shell: true`, which Node
 * deprecates for argument-taking spawns (DEP0190).
 *
 * Exported so the Windows branch is assertable from any host; without that, the branch
 * is only reachable on a Windows runner and no test spawns npm.
 */
export function npmPrefixCommand(platform: NodeJS.Platform): { file: string; args: string[] } {
  return platform === 'win32'
    ? { file: 'cmd.exe', args: ['/d', '/s', '/c', 'npm', 'prefix', '-g'] }
    : { file: 'npm', args: ['prefix', '-g'] };
}

/**
 * Resolve npm's global bin directory from its global prefix.
 *
 * On Windows the global bin is the prefix itself; elsewhere it is `<prefix>/bin`.
 */
export function npmGlobalBinDir(prefix: string, platform: NodeJS.Platform): string {
  const path = pathFor(platform);
  return platform === 'win32' ? path.resolve(prefix) : path.resolve(prefix, 'bin');
}

/**
 * True when `dir` is one of the entries in a PATH-style value.
 *
 * Entries are compared as resolved paths so `/usr/local/bin/` and `/usr/local/bin`
 * match, and case-insensitively on Windows.
 *
 * Windows PATH entries containing spaces are often quoted (`"C:\Program Files\nodejs"`).
 * `win32.resolve` keeps the quotes, so an unstripped entry would never match and the
 * caller would advise adding a directory that is already there. A false positive is
 * worse than a miss here, because the advice would be wrong.
 */
export function isDirOnPath(
  dir: string,
  pathValue: string | undefined,
  platform: NodeJS.Platform,
): boolean {
  if (!pathValue) {
    return false;
  }

  const path = pathFor(platform);
  const target = normalizePlatformPath(dir, platform);
  return pathValue
    .split(path.delimiter)
    .filter((entry) => entry.length > 0)
    .some((entry) => normalizePlatformPath(entry, platform) === target);
}

/**
 * Normalize a path for equality or prefix comparisons using the target platform's semantics.
 */
function normalizePlatformPath(value: string, platform: NodeJS.Platform): string {
  const path = pathFor(platform);
  const unquoted =
    platform === 'win32' && value.length >= 2 && value.startsWith('"') && value.endsWith('"')
      ? value.slice(1, -1)
      : value;
  const resolved = path.resolve(unquoted);
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Whether `target` equals or resides inside `dir` using target-platform path semantics.
 */
function isPathWithinDir(target: string, dir: string, platform: NodeJS.Platform): boolean {
  const path = pathFor(platform);
  const normalizedTarget = normalizePlatformPath(target, platform);
  const normalizedDir = normalizePlatformPath(dir, platform);
  const rel = path.relative(normalizedDir, normalizedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Detect when the active `tbd` binary comes from a PATH directory different from
 * npm's global bin directory (e.g. `~/.local/bin/tbd` shadowing an fnm/nvm prefix).
 *
 * Returns null when the active executable is not invoked from a PATH directory (for
 * example a local repo build `node dist/bin.mjs`), when its directory matches
 * `npmBinDir`, or when its resolved real path already lives inside `npmPrefix`
 * (or its symlink-resolved `npmPrefixRealPath`).
 *
 * Note: on Windows, npm invokes a `.cmd` shim whose `process.argv[1]` resolves inside
 * `node_modules/get-tbd/dist`, so `activeBinDir` is not on `PATH` and this check stays
 * conservative (POSIX-scoped) to avoid false positives.
 */
export function findShadowedTbdBinDir(params: {
  npmPrefix: string;
  npmPrefixRealPath?: string;
  npmBinDir: string;
  activeBinDir: string | undefined;
  activeRealPath?: string;
  pathValue: string | undefined;
  platform: NodeJS.Platform;
}): string | null {
  const {
    npmPrefix,
    npmPrefixRealPath,
    npmBinDir,
    activeBinDir,
    activeRealPath,
    pathValue,
    platform,
  } = params;
  if (!activeBinDir || !isDirOnPath(activeBinDir, pathValue, platform)) {
    return null;
  }

  const normalizedActive = normalizePlatformPath(activeBinDir, platform);
  const normalizedNpmBin = normalizePlatformPath(npmBinDir, platform);
  if (normalizedActive === normalizedNpmBin) {
    return null;
  }

  // If the PATH shim symlinks into the active npm prefix (e.g. /usr/local/bin/tbd ->
  // <prefix>/lib/node_modules/get-tbd/...), `npm install -g` updates the target in place.
  if (activeRealPath) {
    if (
      isPathWithinDir(activeRealPath, npmPrefix, platform) ||
      (npmPrefixRealPath && isPathWithinDir(activeRealPath, npmPrefixRealPath, platform))
    ) {
      return null;
    }
  }

  return pathFor(platform).resolve(activeBinDir);
}

/**
 * Read npm's global prefix, or null when npm is unavailable or does not answer.
 *
 * A missing npm is not an error here: it means there is no global install location to
 * misconfigure. Callers report that as "nothing to check", not as a failure.
 */
export async function readNpmGlobalPrefix(
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const { file, args } = npmPrefixCommand(platform);
  try {
    const { stdout } = await execFileAsync(file, args, {
      timeout: NPM_PREFIX_TIMEOUT_MS,
    });
    const prefix = stdout.trim();
    return prefix.length > 0 ? prefix : null;
  } catch {
    return null;
  }
}
