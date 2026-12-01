/**
 * CLI version detection
 *
 * Priority:
 * 1. Build-time injected __TBD_VERSION__ (production builds)
 * 2. TBD_DEV_VERSION env var (dev mode, set by pnpm tbd script)
 * 3. package.json version (fallback)
 *
 * No git dependency at runtime - git version is computed at build time
 * or by the dev script wrapper.
 */

import { createRequire } from 'node:module';

import { VERSION as BUILD_VERSION } from '../../index.js';

// Build-time injected package.json config.tbdFallbackVersion (see tsdown.config.ts).
// This compatible, already-published pin has passed the package-age gate. It stays
// independent of VERSION so a fresh release has a usable fallback on its first day.
declare const __TBD_PINNED_VERSION__: string;

/** Read the package.json version (dev fallback, when running from source). */
function readPackageVersion(): string {
  const require = createRequire(import.meta.url);
  const pkg = require('../../../package.json') as { version: string };
  return pkg.version;
}

/**
 * Get the CLI version.
 */
function getVersion(): string {
  // 1. Build-time injected version (production)
  if (BUILD_VERSION !== 'development') {
    return BUILD_VERSION;
  }

  // 2. Dev mode env var (set by pnpm tbd script)
  if (process.env.TBD_DEV_VERSION) {
    return process.env.TBD_DEV_VERSION;
  }

  // 3. Fallback to package.json version
  return readPackageVersion();
}

/** Read the reviewed fallback pin, independently of the running release version. */
function getPinnedNpmVersion(): string {
  // Build-time injected clean semver (production).
  if (typeof __TBD_PINNED_VERSION__ !== 'undefined') {
    return __TBD_PINNED_VERSION__;
  }
  const require = createRequire(import.meta.url);
  const pkg = require('../../../package.json') as { config: { tbdFallbackVersion: string } };
  return pkg.config.tbdFallbackVersion;
}

/**
 * CLI version - use this instead of importing VERSION directly from index.ts
 */
export const VERSION = getVersion();

/**
 * Reviewed npm fallback pin, checked for age and repository-format compatibility.
 * Setup records it in config, and generated scripts read that field dynamically.
 */
export const PINNED_NPM_VERSION = getPinnedNpmVersion();
