---
title: 'Comprehensive Correctness Review: Bundled tbd Engineering Guidelines Corpus'
description: 'Exhaustive correctness, currency, security, and cross-consistency review of all 48 bundled engineering guidelines and scripts/check-rust-gate.mjs as of 2026-12-25'
author: Review session operated by Joshua Levy with LLM assistance
---
# Comprehensive Correctness Review: Bundled tbd Engineering Guidelines Corpus

**Date:** 2026-12-25\
**Baseline:** `origin/main` at `87b55213` (`v0.14.0`)\
**Scope:** All 48 bundled Markdown guidelines in `packages/tbd/docs/guidelines/` plus
`packages/tbd/docs/guidelines/scripts/check-rust-gate.mjs` (~31,000 lines across 49
files), cross-checked against `packages/tbd/src/` (routing, policy parser, doc sync,
frontmatter boundary, CLI commands), `packages/tbd/tests/`, installed tooling (`node`
v24.19.0, `vitest` 4.1.12, `gray-matter` 4.0.3, `yaml` 2.8.4, `tryscript` 0.4.0, `zod`
4.6.7, `rustc`/`clippy-driver` 1.100.1, macOS 26.5.2 / Xcode 26.6 / Swift 6.3.3 SDK),
and live late-2026 primary documentation across every ecosystem.

**Calibration:** These guidelines are referenceable directly by coding agents via
`tbd guidelines <name>`. Every broken snippet, stale version claim, contradictory floor
rule, or unsafe command is amplified across every repository and agent session that
loads it. Rules must be factually verified, internally consistent across sibling
guidelines, aligned with `supply-chain-hardening` and `ci-and-gates-rules`, and free of
copy-paste drift.

## Summary and Verdict

**Verdict: full refresh required before treating the corpus as a uniformly trustworthy
late-2026 floor.**

The architecture of the guideline corpus is sound: a small always-loaded core
(`general-eng-agent-principles`, 1,095 words vs.
the 1,500-word budget), surface-routed cross-cutting topics, clean neutral-core vs.
language-specific splits, zero broken Markdown links or broken
`tbd guidelines`/`tbd shortcut` references, and high-caliber foundational writing in
newer documents (`general-testing-rules`, `code-review-rules`,
`agent-run-operations-rules`, `desktop-python-runtime-patterns`,
`release-engineering-rules`).

However, line-by-line verification across all 49 files uncovered **16 deduplicated
Blocker root causes**, **44 High findings**, **48 Medium findings**, and **27 Low
findings** (with multiple defects reproduced live against local compilers, runtimes, and
packages). The defects fall into six systemic failure classes:

1. **Active security and silent-bypass defects in authoritative snippets:** A
   live-reproduced `gray-matter` UTF-8 BOM RCE bypass in
   `typescript-yaml-handling-rules.md` (already fixed in `tbd`’s own
   `src/utils/gray-matter.ts`, never backported to the guideline);
   `pip download --no-deps --no-binary :all:` executing untrusted `setup.py`/PEP 517
   code during “Verify before fetching” in `supply-chain-hardening.md`; a
   live-reproduced symlink bypass in `scripts/check-rust-gate.mjs` that silently exits
   `0` without running any check; a `SIGPIPE` + `pipefail` + `!` + `grep -q` false-pass
   gate bug in `ci-and-gates-rules.md`; and arbitrary `file://` URL launching in
   `macos-webview-shell-patterns.md`’s `createWebViewWith`.
2. **Broken starter configs, infinite loops, and fabricated APIs:** Invalid pnpm 11
   `allowBuilds` YAML sequences in both `supply-chain-hardening.md` and
   `pnpm-monorepo-patterns.md`; `bun publish` failing silently under
   `NPM_CONFIG_PROVENANCE=true` + `|| true` in `bun-monorepo-patterns.md`; inverted
   Node.js `--env-file` precedence in `typescript-cli-tool-rules.md`; guaranteed
   infinite loops (`while (cursor !== null)`) and fabricated `@convex-dev/aggregate`
   APIs in `convex-limits-best-practices.md`; invalid `dict[str]` and silently skipped
   inline `src/` tests in `python-rules.md`; invalid `ncu --errorLevel 0` in
   `supply-chain-hardening.md`; broken `vitest.config.ts` `perFile` placement in
   `typescript-code-coverage.md`; and `check-rust-gate.mjs` not being synced by
   `tbd setup` while CI examples invoke it from gitignored `.tbd/docs/`.
3. **Cross-guideline policy contradictions:** Over 30 mutable `@vN` GitHub Actions tags,
   workflow-wide write/OIDC permissions, single-job build+publish workflows, and missing
   `persist-credentials: false`/`concurrency`/`timeout-minutes`/`cache-mode: none`
   across `pnpm-monorepo-patterns.md`, `bun-monorepo-patterns.md`,
   `typescript-code-coverage.md`, `supply-chain-hardening.md`,
   `python-modern-guidelines.md`, and `macos-webview-shell-patterns.md`; unpinned
   `npx`/`bunx`/`uvx` commands (`npx tryscript@latest`, bare `uvx`,
   `#!/usr/bin/env npx tsx`, `uvx flowmark@latest`, `npx electrobun init`) violating
   `supply-chain-hardening.md` Rule 6; lefthook `parallel: true` + `stage_fixed: true`
   index-lock races; inverted Windows atomic-replace guidance between
   `filesystem-rules.md` and `rust-filesystem-rules.md`; and 27 emoji comments in
   `error-handling-rules.md` violating `general-comment-rules.md`.
4. **Code-vs-doc drift inside `tbd`’s own guidelines:** `tbd-sync-troubleshooting.md`
   recommends dead `tbd sync --fix` and broken `tbd attic list` timestamp workflows;
   `agent-policy-grants.md` contradicts `parsePolicyBlock()`’s strict AST allow-list;
   `agent-session-bootstrap.md` cites `ensure-gh-cli.sh` as an offline-exit-0 reference
   when it exits nonzero offline; and `common-doc-guidelines.md` omits the
   `Guideline Footer` section advertised in its own frontmatter.
5. **Late-2026 ecosystem staleness (May–November snapshots):** Native release-age gates
   now exist in **Bun 1.3+** (`minimumReleaseAge`) and **Cargo / Rust 1.100+**
   (`registry.global-min-publish-age`); **TypeScript 7.0** (Jul 2026), **Vitest 5.0**
   (Sep 2026), **Node 26 Active LTS** (Oct 2026), **Python 3.15** (Oct 2026; 3.10 EOL),
   **Rust 1.100/1.101** (Nov–Dec 2026), **Tauri 2.13.0** (Dec 2026), **Electron
   45.8.2**, **Electrobun 2.0.8+**, **Sparkle 2.11.0**, **Convex 1.31+ / 1.51+** limits
   & 2-arg `ctx.db.*`, and **Gemini 4 Carbon / Claude Haiku 5.5 / GPT-6.2** model
   lineups have all moved past the docs’ snapshots.
6. **Monorepo guideline bloat causing self-contradiction:** `pnpm-monorepo-patterns.md`
   (3,655 lines) and `bun-monorepo-patterns.md` (2,980 lines) duplicate over 1,500 lines
   of lint, hook, CI, release, and upgrade configs across both main sections and
   verbatim appendices—directly causing internal drift (e.g., appendices dropping
   `--cooldown 14`, breaking shebangs, or contradicting main sections).

## Corpus Scorecard (All 49 Files)

| File | Group | Lines | Last Touch | Status | B | H | M | L |
| --- | --- | ---: | --- | --- | ---: | ---: | ---: | ---: |
| `general-eng-agent-principles.md` | General | 138 | 2026-12-06 | Minor Issues | 0 | 0 | 1 | 1 |
| `general-coding-rules.md` | Cross-cutting | 89 | 2026-09-22 | Needs Revision | 0 | 0 | 3 | 1 |
| `general-comment-rules.md` | Cross-cutting | 102 | 2026-06-12 | Minor Issues | 0 | 0 | 0 | 1 |
| `error-handling-rules.md` | Cross-cutting | 594 | 2026-08-23 | Major Issues | 0 | 4 | 4 | 1 |
| `backward-compatibility-rules.md` | Cross-cutting | 107 | 2026-08-14 | Minor Issues | 0 | 0 | 1 | 0 |
| `code-review-rules.md` | Cross-cutting | 207 | 2026-12-06 | Clean | 0 | 0 | 0 | 1 |
| `general-tdd-guidelines.md` | Cross-cutting | 161 | 2026-12-06 | Needs Revision | 0 | 0 | 1 | 1 |
| `general-testing-rules.md` | Cross-cutting | 200 | 2026-08-26 | Clean | 0 | 0 | 0 | 0 |
| `golden-testing-guidelines.md` | Cross-cutting | 826 | 2026-12-06 | Major Issues | 1 | 2 | 5 | 0 |
| `commit-conventions.md` | Cross-cutting | 84 | 2026-06-12 | Minor Issues | 0 | 0 | 0 | 1 |
| `common-doc-guidelines.md` | Docs/process | 235 | 2026-06-12 | Needs Revision | 0 | 1 | 1 | 1 |
| `agent-model-tiers.md` | Cross-cutting | 184 | 2026-12-06 | Needs Update | 0 | 2 | 1 | 0 |
| `agent-policy-grants.md` | Cross-cutting | 573 | 2026-12-02 | Needs Update | 0 | 1 | 2 | 1 |
| `agent-run-operations-rules.md` | Cross-cutting | 174 | 2026-09-19 | Clean | 0 | 0 | 0 | 1 |
| `agent-session-bootstrap.md` | Docs/process | 129 | 2026-08-19 | Needs Update | 0 | 1 | 2 | 0 |
| `cli-agent-skill-patterns.md` | Docs/process | 436 | 2026-09-16 | Minor Issues | 0 | 0 | 1 | 0 |
| `tbd-sync-troubleshooting.md` | Docs/process | 343 | 2026-12-06 | Needs Update | 0 | 2 | 1 | 1 |
| `supply-chain-hardening.md` | Cross-cutting | 391 | 2026-12-06 | Urgent Fixes | 3 | 5 | 1 | 0 |
| `ci-and-gates-rules.md` | Cross-cutting | 660 | 2026-12-01 | Needs Fixes | 1 | 1 | 1 | 1 |
| `filesystem-rules.md` | Cross-cutting | 293 | 2026-08-26 | Needs Fixes | 0 | 1 | 2 | 0 |
| `release-engineering-rules.md` | Cross-cutting | 312 | 2026-09-16 | Solid | 0 | 0 | 2 | 0 |
| `release-notes-guidelines.md` | Cross-cutting | 192 | 2026-08-24 | Good | 0 | 0 | 1 | 1 |
| `typescript-rules.md` | TypeScript | 446 | 2026-12-06 | Needs Fixes | 0 | 1 | 2 | 2 |
| `typescript-lint-format-rules.md` | TypeScript | 414 | 2026-12-06 | Needs Fixes | 0 | 1 | 3 | 2 |
| `typescript-cli-tool-rules.md` | TypeScript | 767 | 2026-12-06 | Major Issues | 1 | 2 | 4 | 1 |
| `typescript-code-coverage.md` | TypeScript | 203 | 2026-06-12 | Needs Fixes | 0 | 1 | 3 | 1 |
| `typescript-sorting-patterns.md` | TypeScript | 239 | 2026-06-12 | Major Issues | 0 | 2 | 2 | 1 |
| `typescript-yaml-handling-rules.md` | TypeScript | 245 | 2026-08-13 | Urgent Fixes | 1 | 1 | 2 | 1 |
| `pnpm-monorepo-patterns.md` | TypeScript | 3,655 | 2026-12-06 | Major Revision | 6 | 6 | 4 | 2 |
| `bun-monorepo-patterns.md` | TypeScript | 2,980 | 2026-12-06 | Major Revision | 4 | 7 | 7 | 1 |
| `python-rules.md` | Python | 329 | 2026-12-06 | Major Issues | 2 | 2 | 3 | 2 |
| `python-modern-guidelines.md` | Python | 234 | 2026-08-25 | Major Issues | 1 | 3 | 2 | 1 |
| `python-cli-patterns.md` | Python | 121 | 2026-11-25 | Needs Revision | 1 | 1 | 1 | 1 |
| `rust-rules.md` | Rust | 283 | 2026-12-06 | Minor Updates | 0 | 0 | 1 | 0 |
| `rust-lint-format-rules.md` | Rust | 401 | 2026-12-06 | Major Issues | 1 | 2 | 2 | 1 |
| `rust-project-setup.md` | Rust | 322 | 2026-09-16 | Needs Update | 0 | 1 | 0 | 1 |
| `rust-cli-rules.md` | Rust | 403 | 2026-12-06 | Minor Fix | 0 | 0 | 1 | 0 |
| `rust-filesystem-rules.md` | Rust | 221 | 2026-08-26 | Needs Fix | 0 | 1 | 0 | 1 |
| `rust-testing-rules.md` | Rust | 164 | 2026-08-26 | Needs Update | 0 | 0 | 1 | 1 |
| `rust-code-review-rules.md` | Rust | 111 | 2026-08-26 | Minor Update | 0 | 0 | 1 | 1 |
| `rust-release-rules.md` | Rust | 343 | 2026-09-16 | Mostly Accurate | 0 | 0 | 1 | 1 |
| `scripts/check-rust-gate.mjs` | Rust (script) | 533 | 2026-12-06 | Urgent Fixes | 2 | 2 | 2 | 0 |
| `convex-rules.md` | Convex | 950 | 2026-12-06 | Major Revision | 4 | 3 | 4 | 1 |
| `convex-limits-best-practices.md` | Convex | 2,222 | 2026-07-17 | Major Revision | 2 | 4 | 3 | 1 |
| `electron-app-development-patterns.md` | Desktop | 2,533 | 2026-12-01 | Needs Fixes | 0 | 6 | 7 | 3 |
| `electrobun-app-development-patterns.md` | Desktop | 1,199 | 2026-11-08 | Refresh + Fixes | 0 | 1 | 1 | 1 |
| `tauri-app-development-patterns.md` | Desktop | 1,567 | 2026-12-01 | Targeted Updates | 0 | 4 | 3 | 1 |
| `desktop-python-runtime-patterns.md` | Desktop | 1,572 | 2026-11-08 | Minor Refresh | 0 | 0 | 3 | 4 |
| `macos-webview-shell-patterns.md` | Desktop | 2,399 | 2026-11-08 | Targeted Fixes | 0 | 5 | 7 | 6 |

*(Per-file counts reflect raw local findings before cross-file deduplication below.)*

* * *

## Blocker Findings (Deduplicated Root Causes)

### B1. `gray-matter` UTF-8 BOM RCE bypass in `parseMarkdownMatter` (`typescript-yaml-handling-rules.md`)

- **Location:** `packages/tbd/docs/guidelines/typescript-yaml-handling-rules.md:186-214`
- **Violated invariant:** Frontmatter parsers must never execute untrusted code
  (`gray-matter`’s built-in `javascript` engine runs `eval()`, CVE-2026-78847).
- **Verified evidence:** Tested live against installed `gray-matter@4.0.3`:
  `matter.test()` inspects the raw string without stripping `\uFEFF` (UTF-8 BOM),
  whereas `matter()` strips `\uFEFF` via `strip-bom-string` before dispatching to
  `engines`. On `"\uFEFF---js\n{ a: 1 }\n---\nbody"`, `matter.test()` returns `false`
  (skipping the language guard), and `matter()` runs `eval()`. Notably, `tbd`’s own
  `packages/tbd/src/utils/gray-matter.ts:24-40` already strips `^\uFEFF` and overrides
  `engines.javascript.parse` to throw, but the guideline was never updated.
- **Fix:** Sync `typescript-yaml-handling-rules.md` with
  `packages/tbd/src/utils/gray-matter.ts`: strip leading `\uFEFF` before
  `matter.test`/`matter.language`, explicitly disable `javascript`/`js`/`json`/`coffee`
  engines in `matterOptions.engines`, and note the simpler YAML-only delimiter-splitter
  alternative.

### B2. Pre-install PyPI verification runs untrusted build code (`pip download --no-binary :all:`) and cites non-existent `uv pip index` (`supply-chain-hardening.md`)

- **Location:** `packages/tbd/docs/guidelines/supply-chain-hardening.md:130-131`
- **Violated invariant:** Rule 2 (`supply-chain-hardening.md:68-71`) forbids executing
  untrusted package install/build code, especially during pre-install verification.
- **Verified evidence:** `uv pip` has no `index` subcommand;
  `pip download --no-deps --no-binary :all: <pkg>==<ver>` downloads the sdist and
  executes `setup.py` / PEP 517 build hooks during `pip download` to extract metadata.
- **Fix:** Inspect PyPI’s JSON API (`https://pypi.org/pypi/<pkg>/<ver>/json`) for
  `upload_time_iso_8601` and `digests.sha256` without running package code; use
  `pip download --no-deps --only-binary :all:` if fetching a wheel for local hashing and
  `pip index versions <pkg>` (never `uv pip index`).

### B3. Invalid pnpm 11 `allowBuilds` YAML list, contradictory `ignoreScripts: true + allowBuilds`, and ignored `.npmrc` / `pnpm.overrides` (`supply-chain-hardening.md`, `pnpm-monorepo-patterns.md`)

- **Location:** `supply-chain-hardening.md:70, 256-263`;
  `pnpm-monorepo-patterns.md:186-198, 1975-1991`
- **Violated invariant:** Configuration examples must match pnpm 11’s actual schema and
  security semantics.
- **Verified evidence:** In pnpm 11: (1) `allowBuilds` is a boolean map
  (`esbuild: true`), not a YAML sequence (`- esbuild`); (2) `ignoreScripts: true`
  overrides and disables `allowBuilds` (use pnpm 11’s default `strictDepBuilds: true`
  with `allowBuilds`, or `ignoreScripts: true` when blocking all scripts); (3) `.npmrc`
  is restricted to registry/auth settings and ignores `save-workspace-protocol`,
  `prefer-workspace-packages`, and `minimum-release-age`; (4) `pnpm.overrides` in
  `package.json` is silently ignored (must be top-level `overrides:` in
  `pnpm-workspace.yaml`).
- **Fix:** Update both files to pnpm 11’s boolean-map `allowBuilds`, remove non-auth
  `.npmrc` settings, move `overrides:` to `pnpm-workspace.yaml`, and fix line 70 of
  `supply-chain-hardening.md`.

### B4. Invalid `ncu --errorLevel 0` flag and inverted `--errorLevel 2` CI semantics (`supply-chain-hardening.md`)

- **Location:** `packages/tbd/docs/guidelines/supply-chain-hardening.md:280, 312-313`
- **Violated invariant:** CI commands must use valid flags and match their stated
  failure semantics.
- **Verified evidence:** `npm-check-updates` accepts only `--errorLevel 1` (exit 0 when
  updates exist) or `2` (exit nonzero when eligible updates exist); `0` is rejected.
  Because `--cooldown 14` filters *out* packages <14 days old,
  `ncu --cooldown 14 --errorLevel 2` fails CI whenever *aged* upgrades exist (pressuring
  unnecessary upgrades, contradicting Rule 5), and does not detect already-installed
  <14-day packages.
- **Fix:** Replace `--errorLevel 0` with `--errorLevel 1` (or omit it), remove the
  inverted `# CI: non-zero if fresh upgrades exist` comment, and point CI age
  enforcement at a lockfile package-age check.

### B5. `check-rust-gate.mjs` silently exits `0` via symlinks, and `tbd setup` never syncs it while CI docs point into gitignored `.tbd/docs/` (`scripts/check-rust-gate.mjs`, `rust-lint-format-rules.md`, `ci-and-gates-rules.md`, `doc-sync.ts`)

- **Location:**
  `packages/tbd/docs/guidelines/scripts/check-rust-gate.mjs:11-12, 524-525`;
  `rust-lint-format-rules.md:341-342, 384-388`; `ci-and-gates-rules.md:187-197`;
  `packages/tbd/src/file/doc-sync.ts:299-315, 615-632`; `.tbd/.gitignore:1-2`
- **Violated invariant:** A required gate must never silently exit `0` without running
  its checks, and documented CI paths must exist on clean checkouts.
- **Verified evidence:**
  1. Reproduced live in this symlinked workspace:
     `resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))` evaluates to
     `false` across symlinks, so `main()` never executes and Node exits `0` silently.
  2. `generateDefaultDocCacheConfig()` and `DocSync.scanDirectory()` in `doc-sync.ts`
     scan only top-level `.md` files in `guidelines/`, so external repos running
     `tbd setup` never receive `check-rust-gate.mjs`. Even if synced, `.tbd/docs/` is
     gitignored, so `node .tbd/docs/guidelines/scripts/check-rust-gate.mjs` fails with
     `MODULE_NOT_FOUND` on clean CI checkouts.
- **Fix:** Canonicalize both paths with `realpathSync` (fallback to `resolve`) in
  `check-rust-gate.mjs:524-525` with a symlink regression test; sync
  `guidelines/scripts/*.mjs` in `doc-sync.ts`; and instruct projects in
  `rust-lint-format-rules.md` and `ci-and-gates-rules.md` to copy and commit the script
  (e.g. `scripts/check-rust-gate.mjs`) for local and CI execution.

### B6. Tag-triggered Bun OIDC release workflow fails silently and publishes an empty GitHub Release (`bun-monorepo-patterns.md`)

- **Location:**
  `packages/tbd/docs/guidelines/bun-monorepo-patterns.md:796-797, 1495-1500, 1523-1539, 2357-2358`
- **Violated invariant:** Publishing workflows must never swallow publish failures or
  create a public GitHub Release when npm publishing failed.
- **Verified evidence:** `bun publish` intentionally rejects
  `NPM_CONFIG_PROVENANCE=true` / `--provenance` (OIDC provenance is unsupported in
  `bun publish`). Wrapping it in `bun publish || true` swallows the error, returns exit
  `0`, runs `changeset tag`, and creates a public GitHub Release while nothing reaches
  npm.
- **Fix:** For OIDC provenance publishing, pack with `bun pm pack` (resolving
  `workspace:*`) and publish tarballs with
  `npm publish <tarball> --provenance --access public`; remove `|| true` and check
  registry state explicitly in a unit-tested publish script; decouple `changeset tag`
  from tag-triggered publishing.

### B7. False “no native release-age gate” claims for Bun 1.3+ and Cargo / Rust 1.100+ (`bun-monorepo-patterns.md`, `supply-chain-hardening.md`, `rust-project-setup.md`, `tauri-app-development-patterns.md`)

- **Location:** `bun-monorepo-patterns.md:189, 1882-1884`;
  `supply-chain-hardening.md:56, 264-266, 272-273`; `rust-project-setup.md:241-265`;
  `tauri-app-development-patterns.md:140-142, 1180-1193`
- **Violated invariant:** Supply-chain guidance must prescribe native resolver-level age
  gates wherever available so transitive dependencies are protected mechanically.
- **Verified evidence:** Bun 1.3+ natively supports
  `[install] minimumReleaseAge = 1209600` (seconds) and `minimumReleaseAgeExcludes` in
  `bunfig.toml`. Rust 1.100.0 (released 2026-11-12; 1.101.0 released 2026-12-24)
  stabilized native Cargo cooldowns (`[registry] global-min-publish-age = "14 days"`,
  `CARGO_REGISTRY_GLOBAL_MIN_PUBLISH_AGE="14 days"`,
  `[resolver] incompatible-publish-age = "deny"`).
- **Fix:** Document native Bun and Cargo 1.100+ cooldown configs across all four
  guidelines (retaining manual lockfile review only for Cargo <1.100 and Go).

### B8. Systematic CI and release workflow policy violations across five guidelines (`pnpm-monorepo-patterns.md`, `bun-monorepo-patterns.md`, `supply-chain-hardening.md`, `macos-webview-shell-patterns.md`, `typescript-code-coverage.md`, `python-modern-guidelines.md`)

- **Locations:** `pnpm-monorepo-patterns.md:809-851, 1258-1329, 1373-1413`;
  `bun-monorepo-patterns.md:1272-1334, 1375-1531`; `supply-chain-hardening.md:304-314`;
  `macos-webview-shell-patterns.md:1711-1778`; `typescript-code-coverage.md:164`;
  `python-modern-guidelines.md:217-220`
- **Violated invariant:** Every shipped workflow example must satisfy
  `ci-and-gates-rules.md`, `release-engineering-rules.md`, and
  `supply-chain-hardening.md`.
- **Verified evidence:** 31 unpinned mutable `@vN` GitHub Action tags
  (`actions/checkout@v6`, `pnpm/action-setup@v6`, `oven-sh/setup-bun@v2`,
  `codecov/codecov-action@v5`, etc.); `bun-version: latest`; `pnpm/action-setup`
  `version: 10` on a pnpm 11 repo (`pnpm-monorepo-patterns.md:1396`); workflow-wide
  write/OIDC permissions and single-job build+publish without protected `environment:`;
  missing `persist-credentials: false`, `concurrency`, `timeout-minutes`,
  `cache-mode: none`, and CI `audit` steps; and `macos-webview-shell-patterns.md:1777`
  running `gh release upload` on a tag push before any GitHub Release exists.
- **Fix:** Pin every Action reference to `<40-hex-sha> # vN`, enforce workflow-level
  `permissions: { contents: read }`, split read-only build/validate (`cache-mode: none`)
  from environment-protected publish jobs, add `persist-credentials: false`,
  `concurrency`, `timeout-minutes`, and `audit` checks, fix `pnpm` `version: 10` and
  `bun-version: latest`, and create the GitHub Release before uploading assets in
  `macos-webview-shell-patterns.md`.

### B9. Multiple broken starter configs and scripts in `pnpm-monorepo-patterns.md`

- **Location:**
  `pnpm-monorepo-patterns.md:31, 384-402, 495-530, 703, 1579, 2157-2234, 2980, 3000, 3389-3449`
- **Verified evidence:**
  1. `packageManager: "pnpm@11.0.0"` (`:2980`) breaks its own
     `"audit": "... && pnpm audit signatures"` (`:3000`), which requires pnpm ≥11.1.0.
  2. `.changeset/config.json` (`:703`) embeds an inline `//` comment inside strict JSON
     (`SyntaxError`).
  3. Section 10 root `"typecheck": "tsc -b"` (`:1579`) fails because no root
     `tsconfig.json` exists and package configs use `noEmit: true` without
     `composite: true` (Appendix B `:2986` uses `"pnpm -r typecheck"`).
  4. `tsdown` configs omit `fixedExtension: false` (defaulting to `.mjs`/`.d.mts` under
     `platform: 'node'`), mismatching `package.json`
     `./dist/index.js`/`./dist/index.d.ts` exports; the `bin` config spreads `dts: true`
     and uses an unscoped string `banner`, emitting a shebang-prefixed `.d.mts`; and
     `noExternal`/`inlineOnly` are deprecated in favor of
     `deps: { alwaysBundle, onlyBundle: false }`.
- **Fix:** Bump `packageManager` to ≥11.1.x, strip the JSON comment, unify
  `"typecheck": "pnpm -r typecheck"`, align `tsdown` extensions/exports, set
  `dts: false` + `banner: { js: '#!/usr/bin/env node' }` on `bin`, and migrate to
  `deps.alwaysBundle`/`deps.onlyBundle`.

### B10. Broken CLI shebang banner in `bun-monorepo-patterns.md` Appendix D

- **Location:** `packages/tbd/docs/guidelines/bun-monorepo-patterns.md:2491-2496`
- **Verified evidence:** `banner: '"#!/usr/bin/env bun";'` emits a literal leading `"`
  instead of `#!` at byte 0, breaking POSIX `execve` execution; also omits
  `dts: false, clean: false` (wiping the prior `library` build).
- **Fix:** Change to `banner: '#!/usr/bin/env bun', dts: false, clean: false,`.

### B11. Inverted Node.js `--env-file` precedence and missing-file crash (`typescript-cli-tool-rules.md`)

- **Location:** `packages/tbd/docs/guidelines/typescript-cli-tool-rules.md:599-606`
- **Verified evidence:** Verified live on Node v24.19.0:
  `--env-file=.env.local --env-file=.env` causes `.env` to **overwrite** `.env.local`
  (later flags win), and missing `.env.local` crashes Node immediately with exit code 9.
- **Fix:** Reverse the order and use `--env-file-if-exists`:
  `node --env-file-if-exists=.env --env-file-if-exists=.env.local ./dist/bin.js`, and
  correct the precedence explanation.

### B12. Invalid Python type `dict[str]` and silently skipped inline `src/` tests (`python-rules.md`)

- **Location:** `packages/tbd/docs/guidelines/python-rules.md:104-105, 170-180`
- **Verified evidence:** `dict` requires two type arguments (`dict[K, V]`); `dict[str]`
  raises `TypeError` at runtime and fails BasedPyright/Pyright/ty/mypy.
  Default pytest discovery (`test_*.py`, `*_test.py`) silently skips `def test_*`
  functions placed inside `src/pkg/module.py`, turning `uv run pytest` into a green
  no-op and shipping test code inside wheels.
- **Fix:** Correct to `dict[str, Any]` / `list[str]` (distinguishing PEP 604 unions from
  PEP 585 generics), and require tests in `tests/test_*.py` / `*_test.py` (never inline
  inside `src/`).

### B13. Unpinned zero-install runners (`npx`, `bunx`, `uvx`) violating `supply-chain-hardening.md` Rule 6

- **Locations:** `golden-testing-guidelines.md:31-32, 133-137, 147`
  (`npx tryscript@latest`); `python-modern-guidelines.md:25` (bare `uvx`);
  `typescript-cli-tool-rules.md:499-505` (`#!/usr/bin/env npx tsx`—also fails on Linux
  without `env -S`); `pnpm-monorepo-patterns.md:1543, 1639, 1682-1711, 3480-3574`
  (`npx`, `uvx flowmark@latest`);
  `bun-monorepo-patterns.md:721-796, 1287, 1574-1588, 1790-1792, 2359-2361, 2592-2601`
  (`bunx`, `uvx flowmark@latest`); `electrobun-app-development-patterns.md:399`
  (`npx`/`bunx electrobun init`); `electron-app-development-patterns.md:1491`
  (`npx install-electron`)
- **Violated invariant:** `supply-chain-hardening.md` Rule 6 and
  `typescript-lint-format-rules.md:62-66` forbid unpinned `@latest`/zero-install runners
  that bypass lockfiles and the 14-day cool-off.
- **Fix:** Replace with locally installed project binaries (`pnpm exec`, `bun run`,
  `npx --no-install`, `#!/usr/bin/env node` on Node 24+) or exact pinned isolated
  invocations (`uvx --isolated --exclude-newer "14 days" tool@X.Y.Z`, `npx pkg@X.Y.Z`).

### B14. `UserCancelled` returning exit code `0` (`python-cli-patterns.md`)

- **Location:** `packages/tbd/docs/guidelines/python-cli-patterns.md:96-100`
- **Violated invariant:** `error-handling-rules.md` Principle 6 and Click/Typer
  (`typer.Abort` exits `1`) reserve exit code `0` strictly for completed operations;
  returning `0` on cancel causes chained shell commands (`cmd1 && cmd2`) to proceed as
  if the cancelled mutation succeeded.
- **Fix:** Assign `UserCancelled` a non-zero exit code (`1` matching `typer.Abort`, or
  `130` for SIGINT).

### B15. Guaranteed infinite loop in Convex pagination and fabricated `@convex-dev/aggregate` API (`convex-limits-best-practices.md`)

- **Location:**
  `packages/tbd/docs/guidelines/convex-limits-best-practices.md:1132-1148, 1317-1339, 1544-1617, 1659-1677`
- **Verified evidence:** Convex `.paginate()` always returns a non-null
  `continueCursor: string` even when `isDone === true`; looping
  `while (cursor !== null)` without returning/checking `isDone` runs forever until
  timeout. Across three sections, the `@convex-dev/aggregate` examples invent a
  non-existent `Aggregate` class, `filterKey`, `sumFields`, top-level `prefix`, array
  `bounds`, and `{ value }` inserts (real API: `TableAggregate` / `DirectAggregate` with
  `namespace`, `sortKey`, `sumValue`,
  `bounds: { lower: { key, inclusive }, upper: { key, inclusive } }` or `{ prefix }`,
  and `insert(ctx, doc)`).
- **Fix:** Loop `while (!isDone)` returning `isDone: page.isDone`, fix Common Mistake
  #2, and rewrite all three Aggregate snippets to the real `@convex-dev/aggregate` API.

### B16. Uncompilable snippets and runtime bugs in `convex-rules.md`

- **Location:**
  `packages/tbd/docs/guidelines/convex-rules.md:31-45, 318-334, 356-360, 413-425, 441-462, 473-490, 708-776`
- **Verified evidence:** `crons.ts` fails to `export` `internalAction` `empty` and omits
  `v`; `convex/http.ts` omits `export default http;` (zero routes registered); three
  snippets omit `import { v } from 'convex/values'`; lines 356–360 are un-fenced code
  with curly quotes; `chat-app` instantiates `new OpenAI()` at module top level
  (crashing `convex deploy` module analysis without env vars) and `loadContext` passes
  `.order('desc').take(10)` directly to OpenAI in reverse chronological order.
- **Fix:** Export `empty`, add `export default http;`, add missing `v` imports, fence
  lines 356–360 with ASCII quotes, instantiate `new OpenAI()` inside the action handler,
  and `.reverse()` messages in `loadContext`.

* * *

## High Findings (Grouped by Domain)

### Supply Chain, CI/Gates, Filesystem & Release

- **H1 (`supply-chain-hardening.md:316-341`):** Pre-push age script requires external
  `tsx`, checks `package.json` range floors instead of lockfile resolved versions, fails
  open on HTTP/missing-time errors, and tells users to put `// Exception:` JSONC
  comments in strict `package.json` (which crashes `npm`/`pnpm`/Node).
  Align with lockfile resolution, fail-closed `fetch`, plain `node`, and valid exception
  recording.
- **H2 (`supply-chain-hardening.md:60, 129, 281`):** `npm view <pkg> time.<ver>`
  silently returns empty because semver dots traverse nested keys; must use quoted
  bracket syntax `npm view <pkg> "time[<ver>]"`.
- **H3 (`supply-chain-hardening.md:139-145`):** Safe-override tarball URL template 404s
  on scoped packages (`@scope/pkg/-/pkg-X.Y.Z.tgz`), skips `dist.integrity`
  verification, and uses a mutable `#vX.Y.Z` git tag with `--ignore-scripts` (which
  skips `prepare` builds).
- **H4 (`ci-and-gates-rules.md:135-138`):** “Good” shell guard
  `! printf '%s\n' "$tree" | grep -qE '^(clap|anyhow) '` has a silent false-pass bug
  under GitHub Actions’ default `bash -eo pipefail`: when `$tree > 64 KB` and `grep -q`
  exits early on a match, `printf` gets `SIGPIPE` (141) and `!` inverts 141 into `0`
  (pass). Use `grep -qE ... <<< "$tree"` or drain stdin without `!`.
- **H5 (`filesystem-rules.md:147-153` vs.
  `rust-filesystem-rules.md:148-158`):** Direct cross-file contradiction and inverted
  Windows semantics. `filesystem-rules.md` claims only `ReplaceFile` is designed for
  atomic replacement; in fact `ReplaceFileW` is multi-step, non-atomic on error codes
  `1175`–`1177`, and fails with `ERROR_FILE_NOT_FOUND` on new files, whereas
  `NamedTempFile::persist` calls `MoveFileExW(..., MOVEFILE_REPLACE_EXISTING)` (and
  Win10+ `SetFileInformationByHandle` with `FileRenameInfoEx` +
  `FILE_RENAME_FLAG_POSIX_SEMANTICS` provides POSIX-like atomic rename).
  Reconcile both files accurately.

### General Engineering, Testing, Error Handling & Docs

- **H6 (`golden-testing-guidelines.md:579-617`):** Tryscript Anti-Pattern 2 puts
  multiple `$ ` commands in one block and `# WRONG:` comments inside the block—verified
  against `tryscript@0.4.0` to throw `TestParseError`. Split into single-command blocks
  with Markdown prose labels.
- **H7 (`golden-testing-guidelines.md:258`):** `z.record(z.unknown())` fails to compile
  in Zod v4 (verified in `zod@4.6.7`). Change to `z.record(z.string(), z.unknown())`.
- **H8 (`error-handling-rules.md:245-272`):** Anti-Pattern 2 “GOOD” example checks
  `if (pullOk && pushOk)` after BAD established Result objects `{ success: false }`
  (objects are truthy!), and calls `process.exit(1)` contradicting Principle 6
  (`process.exitCode = 1`).
- **H9 (`error-handling-rules.md:446-459`):** Anti-Pattern 8 “GOOD” example accesses
  `e.status` / `e.headers?.['x-request-id']` on unnarrowed `unknown` `catch (e)` (fails
  `strict: true`) and misuses `OpenAI.APIError.headers` (a Web `Headers` object, not a
  plain record—use `e instanceof OpenAI.APIError`,
  `e.requestID ?? e.headers?.get('x-request-id')`).
- **H10 (`error-handling-rules.md:567`):** Falsely claims
  `@typescript-eslint/no-floating-promises` catches discarded `Result` objects (it only
  catches unawaited Promises; `await operation()` passes).
- **H11 (`error-handling-rules.md:581-585`):** Approves bare
  `} catch { throw new NotFoundError(...) }`, contradicting Anti-Patterns 3 & 9 by
  masking `EACCES`/`EIO`/parse/programmer errors as not-found.
- **H12 (`common-doc-guidelines.md:3-5`):** Frontmatter advertises “plus the guideline
  footer convention” while the entire `## Guideline Footer` section is missing (copy is
  stale at Practical Prose v0.1 vs.
  upstream v0.3).

### Agent Operations, Policy Grants, Model Tiers & tbd Sync

- **H13 (`tbd-sync-troubleshooting.md:269-270, 339`):** Recommends `tbd sync --fix` for
  corrupted worktrees, but `options.fix` is dead code never read in
  `packages/tbd/src/cli/commands/sync.ts`, and `data-context.ts` refuses corrupted
  worktrees and directs users to `tbd doctor --fix`.
- **H14 (`tbd-sync-troubleshooting.md:190-195`):** `tbd attic list` prints relative
  times (`2h ago`), not the exact ISO `<timestamp>` required by
  `tbd attic show`/`restore` (`tbd attic list --json` is needed).
  (Same gap in `sync-failure-recovery.md:69-77`.)
- **H15 (`agent-policy-grants.md:417-418, 429-431, 441-446`):** Claims non-grant lines
  inside policy markers are ignored, directly contradicting `parsePolicyBlock()`’s
  strict Markdown AST allow-list (`policy-grants.ts:699-970`), which fails closed as
  `malformed` on any non-grant bullet, second list, code block, blockquote, table, or
  raw HTML.
- **H16 (`agent-model-tiers.md:145-180` + `setup.ts:1430-1489`):** Invents non-existent
  `Gemini 4 Pro`, omits flagship `Gemini 4 Carbon` from the `strong` table row, and
  lists stale `Haiku 4.5` (superseded by `Claude Haiku 5.5` / `claude-haiku-5-5` Oct
  2026\) and `GPT-6 Astra` / `GPT-6.1 Sol` (superseded by `GPT-6.2 Astra` /
  `GPT-6.2 Sol` Nov 2026).
- **H17 (`agent-session-bootstrap.md:58-61, 108-113`):** Cites `ensure-gh-cli.sh` as a
  reference model for Rule 3 (offline sandbox must warn and exit `0`), whereas
  `ensure-gh-cli.sh` runs `set -euo pipefail` with an unguarded `curl` that exits
  nonzero offline (and checks `GH_MIN_VERSION` + auth rather than mere presence).

### TypeScript Core & Monorepos

- **H18 (`typescript-code-coverage.md:146-153`):** Places `perFile: true` at top-level
  `coverage` instead of `coverage.thresholds.perFile`—verified in `vitest@4.1.12`
  `.d.ts` to cause `TS2353` or be silently ignored.
- **H19 (`typescript-cli-tool-rules.md:98-105`):** `shouldColorize()` ignores
  `FORCE_COLOR=0`/`false` on TTYs and omits `TERM=dumb`.
- **H20 (`typescript-lint-format-rules.md:273-295`):** Biome checked-JS ESLint overlay
  omits `{ ignores: [...] }` / `allowDefaultProject`, crashing with a `projectService`
  parsing error on `eslint.config.js` itself.
- **H21 (`typescript-rules.md:380-388`):** Recommended catch-block snippet accesses
  `error.message` on `unknown` (fails `strict: true` `TS18046`) and drops
  `{ cause: error }`.
- **H22 (`typescript-sorting-patterns.md:32-98, 119-165`):** Uses locale-dependent
  `a.localeCompare(b)` (non-deterministic across OS/CI locales, contradicting Section
  1), and `defaultCompare` breaks strict weak ordering/transitivity on `NaN`,
  `undefined`, and `null`+numbers.
- **H23 (`typescript-yaml-handling-rules.md:133-143`):** `/^=======/m` conflict regex
  false-positives on Markdown headings/dividers in YAML block scalars, and
  `return parse(content) as T` violates the file’s own Zod-validation rule.
- **H24 (`pnpm-monorepo-patterns.md:1510-1829, 3464-3575`;
  `bun-monorepo-patterns.md:34, 1568-1615, 2585-2656`):** Lefthook configs use
  `parallel: true` + `stage_fixed: true` + `priority` (racing `.git/index.lock` and
  ignoring `priority`, plus `test` racing `build` in Bun pre-push), omit `--unsafe` for
  Biome `useBlockStatements`, use incomplete JS/TS globs, skip `GIT_DIR` scrubbing,
  contradict Lefthook v2 `exclude` docs, and skip `flowmark --check` in CI (and pair
  `.flowmarkignore` with `{staged_files}`).
- **H25 (`pnpm-monorepo-patterns.md:272-287`; `bun-monorepo-patterns.md:232-251`):**
  `tsconfig.base.json` omits 4 mandatory flags from `typescript-lint-format-rules.md`
  (`exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`,
  `noFallthroughCasesInSwitch`).
- **H26 (`pnpm-monorepo-patterns.md:1580-1606, 2717`;
  `pnpm-monorepo-patterns.md:1953-1973, 3583-3651`;
  `bun-monorepo-patterns.md:2359-2361`):** `pnpm` `build` script auto-mutates files via
  `pnpm format` (even in CI/release!); monorepo `ncu` commands and Appendices B/F omit
  `--cooldown 14` (and `pnpm` Appendix F recommends `npm --legacy-peer-deps` /
  `pnpm install --force`).
- **H27 (`pnpm-monorepo-patterns.md:30-54, 1333, 2738-2818, 3012`;
  `bun-monorepo-patterns.md:23-30, 139-160, 259-286, 889-926, 1115-1236, 1919-2068, 2280-2480`):**
  Major late-2026 TS/Bun/pnpm staleness & factual errors: wrong Node 20 EOL date
  (`2026-03-24` vs. actual `2026-04-30`), Node 26 Active LTS & Node 25+ Corepack removal,
  TypeScript 7.0 GA (Jul 2026), Vitest 5.0 GA (Sep 2026), `typescript-eslint ^8.0.0`
  incompatible with ESLint 10 (needs `>=8.56.0`), deprecated `bun-types` instead of
  `@types/bun`, obsolete flat-`node_modules` claim (Bun 1.3+ defaults to
  `linker = "isolated"` for workspaces), obsolete `bun test` no-isolation claim
  (`--isolate`/`--parallel`), missing `catalog:`, false claim that Biome v2 still
  supports `files.ignore`, and single `!` instead of `!!` force-ignore for `dist` type
  indexing.

### Python

- **H28 (`python-rules.md:88, 206-208`):** Unqualified
  `from __future__ import annotations` ignores Python 3.14+ PEP 649 deprecation and
  breaks Typer and Pydantic v2 on 3.11–3.13; Pydantic snippet `title: str = None` fails
  BasedPyright and Pydantic v2 (`title: str | None = None`).
- **H29 (`python-modern-guidelines.md:16-17, 214-228`;
  `python-cli-patterns.md:104-108`):** Self-contradictory Python window (`3.11-3.14` vs.
  `3.11-3.13`, omitting Python 3.15 while 3.10 is EOL Oct 2026); `uv-dynamic-versioning`
  omits mandatory `hatchling` backend (incompatible with `uv init`’s default `uv_build`)
  and CI `fetch-depth: 0`.

### Rust

- **H30 (`scripts/check-rust-gate.mjs:281-283, 372-377, 406-434`):**
  `manifestDeclaresLintPolicy()` regex has both false positives (passes empty `[lints]`,
  `workspace = false`, or `[lints]` inside multiline strings) and false negatives
  (rejects `lints.workspace = true`, `lints = { workspace = true }`, or spaced/quoted
  headers); `installedRustTargets()` runs `rustup` in `process.cwd()` instead of
  `dirname(manifestPath)`.
- **H31 (`rust-lint-format-rules.md:128-157, 235-238, 298, 308`):**
  `module_name_repetitions` moved out of `pedantic` in Rust 1.84 (dead allow-back);
  `clippy::let_underscore_future` is already warn-by-default in
  `clippy::default`/`clippy::suspicious` (verified via `clippy-driver 1.100.1`); and
  combining `[workspace.lints.rust] warnings = "deny"` + CI `RUSTFLAGS="-D warnings"`
  breaks older MSRV CI jobs on `unknown_lints` skew (MSRV job needs
  `RUSTFLAGS="--cap-lints warn"`).

### Convex

- **H32 (`convex-rules.md` & `convex-limits-best-practices.md`):** Both files use
  deprecated 1-argument `ctx.db.*` and `ctx.db.system.get` signatures (superseded in
  Convex 1.31.0 by explicit table-name 2-argument forms).
- **H33 (`convex-limits-best-practices.md`):** Broadly outdated quantitative limits
  (still cites 8 MiB / 16,384 docs read vs.
  16 MiB / 32,000; 8 MiB / 8,192 write vs.
  16 MiB / 16,000; 10-min vs.
  30-min Convex Runtime action timeout; Node 20/22 + fixed 512 MB vs.
  Node 22/24/26 + configurable `defaultMemoryMb` up to 2048 MiB; 8 MiB vs.
  16 MiB args/returns; 100 vs.
  512 env vars; 32 MiB vs.
  230 MB bundle size; outdated concurrency tiers, plans, and pricing; mislabeled
  nesting/field-name limits; missing HTTP action 20 MiB/100 MiB and 1,000 concurrent I/O
  limits).
- **H34 (`convex-rules.md:180-219` vs.
  `convex-limits-best-practices.md:839-875`):** Direct contradiction on
  `ctx.runQuery`/`ctx.runMutation` in queries/mutations (`convex-rules.md` recommends
  same-app use [anti-pattern]; `convex-limits-best-practices.md` flatly bans it
  [ignoring Convex Components]). Align both to plain TS helpers within one app and
  `ctx.runQuery`/`ctx.runMutation` across Component boundaries or explicit
  sub-transactions.
- **H35 (`convex-limits-best-practices.md:2178-2189` & multiple snippets):**
  Mathematically impossible recommended limit (`1,000 × 900 KB = 900 MB`, 56× over the
  16 MiB transaction read cap; `10,000–20,000` over the 8,192 array cap); ~12 snippets
  use invalid single-segment `internal.<fn>`, reserved-word `internal.records.delete`,
  deprecated positional `internalAction(...)`, and missing `args`/`returns` validators.
- **H36 (`convex-rules.md:430-431`):** Incorrectly prohibits supported helpers
  `crons.hourly`/`daily`/`weekly` (actual best practice is avoiding minute `:00`
  thundering herds).

### Desktop Frameworks (Electron, Electrobun, Tauri, macOS WebView, Desktop Python)

- **H37 (`electron-app-development-patterns.md:2037-2055, 2114, 2257`):** Starter
  Appendix A uses deprecated `externalizeDepsPlugin()` (`electron-vite` 6 enables
  `build.externalizeDeps` by default); Appendix B’s
  `grantFileProtocolExtraPrivileges: false` breaks Appendix C’s `win.loadFile()` + Vite
  ES modules (and `protocol.handle` is omitted from the entire doc).
- **H38 (`electron-app-development-patterns.md:476, 561, 582, 683-684, 2200-2213`):**
  `main.js` fails its own `tsc --checkJs` instruction (`TS1108` top-level `return;`);
  `webRequest.onBeforeRequest` fails to intercept `ws://`/`wss://` WebSocket
  connections; Appendix C’s unconditional strict CSP breaks Appendix A’s
  `@vitejs/plugin-react` dev mode.
- **H39 (`electron-app-development-patterns.md` &
  `electrobun-app-development-patterns.md`):** 7-week version/security staleness
  (`Electron 45.2.3` vs.
  `45.8.2` [~6 weeks of Chromium security fixes]; `Electrobun 2.0.6` vs.
  `2.0.8+` with expired Nov 2026 cool-off instructions).
- **H40
  (`tauri-app-development-patterns.md:151-152, 246, 260-262, 44-45, 808, 1266-1269`):**
  Minimal `tauri.conf.json` CSP omits `'self'` in `connect-src` (blocking same-origin
  `fetch()`!) and misstates macOS IPC impact; falsely claims “the tray API is
  deprecated” (only specific methods were renamed); and stale vs.
  Tauri 2.13.0 (Dec 12, 2026), which fixed Linux `asset://` audio/video playback and
  added the `pacman` bundle target.
- **H41 (`macos-webview-shell-patterns.md:525-540`):** `createWebViewWith` omits the
  `http`/`https`/`mailto` scheme allowlist enforced in `decidePolicyFor`, passing
  arbitrary `file://` or custom-scheme `window.open()` URLs straight to
  `NSWorkspace.shared.open`, and breaks `window.open("", "_blank")` / `about:blank`.
- **H42 (`macos-webview-shell-patterns.md:924-982`):** `PosixServerProcess` calls
  `FileHandle(forWritingTo:)` without creating the file/dirs (`0600`), silently dropping
  all server logs on every fresh install; interleaves `stderr` onto the `stdout` JSON
  `ReadyLine` pipe; grows `LineSplitter` unboundedly after readiness; and can
  `kill(-pid)` a reused PID after reaping.
- **H43 (`macos-webview-shell-patterns.md:555-566`):** `WKDownload` fails silently with
  error `-3000` when the user chooses “Replace” in `NSSavePanel` because
  `WKDownloadDelegate` requires the destination path not to exist yet (verified in macOS
  26.5 SDK `WKDownloadDelegate.h:67-69`).
- **H44 (`macos-webview-shell-patterns.md:796-805, 840-848`):** Shared Python server
  contract (`watch_sigterm`, referenced by all 5 desktop guidelines) discards the
  wakeup-fd signal byte and shuts down on *any* Python-handled signal (`SIGCHLD`,
  `SIGWINCH`, etc.), not just `SIGTERM`, and mutates `child_pgids` without a
  `threading.Lock`.

* * *

## Medium Findings (Summary Matrix)

| ID | File(s) | Issue | Bounded Fix |
| --- | --- | --- | --- |
| M1 | `general-eng-agent-principles.md:43` | Typo `"better approach that the user requests"` inverts meaning | Change to `"than what the user requested"` |
| M2 | `general-coding-rules.md:11-33, 65-67` | Self-contradicts on constant values in comments (`"50+"`/`"100+"`); over-literal `"NEVER hardcode numeric values"`; conflates atomic rename with disk media corruption/durability | Rewrite docstrings without values; scope to magic numbers; separate atomic visibility vs. `fsync` durability vs. media bit-rot |
| M3 | `error-handling-rules.md:30-78, 544, 566-577` | False TS compiler exhaustiveness claim on booleans + stdout error log; Principle 4 `throw`/exit clashes with `rust-rules`; broken BSD `grep 'catch.*\{\s*\}'` regex; 27 `// ✅`/`// ❌` emoji comments violate `general-comment-rules` | Fix snippet & exit code; make Principle 4 language-neutral; use `rg`/`grep -En` with `.`; strip emojis from code comments |
| M4 | `general-tdd-guidelines.md:93-157` | Says “three types” then lists four; Example Workflow skips Refactor/behavioral commit; hardcodes TS filenames (`integration.test.ts`); typo `Typicaly` | Fix count, workflow steps, language-agnostic examples, and typo |
| M5 | `golden-testing-guidelines.md:21-22, 200, 289-293, 409, 454, 790-822` | Hallucinated `mitchellh.com/writing/golden-files` URL; wrong Bazel `rules_testing` link (`bazel_skylib` `diff_test`); Golden Master misattribution; stale tool list; strict-TS `?.total > 0` error; unconditional `<100ms` contradicts CLI subprocess goldens; shallow `filterEvent`; missing `"without"` at L200 | Fix URLs, attribution, tool list, TS narrowing, subprocess timing scope, recursive normalizer note, and typo |
| M6 | `backward-compatibility-rules.md:7`; `tbd-sync-troubleshooting.md:1-7` | Missing H1 `#` title (starts at H2) | Add `# Backward Compatibility Rules` / `# tbd Sync and Workspace Troubleshooting` and adjust heading levels |
| M7 | `common-doc-guidelines.md:9, 148-149, 218-219` | Stale v0.1 copy vs. Practical Prose v0.3; dangling `practical-prose-rubric.md` and unlinked “PR addendum” notes | Sync to Practical Prose v0.3 (including `Guideline Footer` and CMOS 7.85 hyphens) and drop dangling meta-notes |
| M8 | `agent-policy-grants.md:255, 318-320` | Omits `MAX_REVIEW_ROUNDS = 99` upper bound; Visibility mentions only Claude Code `SessionStart` hooks (omits Codex, Antigravity, Gemini CLI) | Document `2 to 99` bound and all 4 hooked harnesses |
| M9 | `agent-model-tiers.md:77-117`; `agent-session-bootstrap.md:115-119`; `doc-cache.ts:498-516` | Ambiguous whether `tbd setup` generates tier agents for Antigravity/Gemini (it only generates Claude/Codex); overstates Antigravity map-based `.agents/hooks.json` append ordering; `agent-session-bootstrap` lands in catch-all instead of `CROSS_CUTTING_NAMES` | Clarify generated tier-agent surfaces, scope hook ordering to array-based harnesses, and route `agent-session-bootstrap` explicitly |
| M10 | `cli-agent-skill-patterns.md:136-138` | Generalizes Claude Code’s `allowed-tools` pre-approval semantics to all honoring clients | Clarify client-dependent semantics while warning never to treat it as a sandbox |
| M11 | `supply-chain-hardening.md:54, 70-71, 132, 297, 358` | Missing `uv >= 0.9.17` floor for `"14 days"`; bare `PIP_ONLY_BINARY` trap (needs `=:all:`); `cargo info` doesn’t show owners; May 2026 Mini Shai-Hulud provenance was cryptographically valid (compromised CI/OIDC), not “forged” | Add version floor, `PIP_ONLY_BINARY=:all:`/`UV_NO_BUILD=1`, crates.io owners check, and accurate provenance wording |
| M12 | `ci-and-gates-rules.md:255-266` | Cache snippet references Node 20 `actions/cache@v4` instead of Node 24 `v5`; unguarded empty `hashFiles()` | Update comment to `# v5` and note non-empty `hashFiles` guard |
| M13 | `filesystem-rules.md:53, 71-73, 127-146, 240-256` | Omits macOS `F_FULLFSYNC` vs. `fsync(2)` durability trap & Windows dir-sync; omits portable no-replace caveats (`renameat2`/`renamex_np`/`link`+`unlink`), Windows NTFS junctions/reparse points, and case-insensitive/Unicode-normalizing FS collisions | Add concise platform notes for durability, no-replace primitives, junctions/`O_NOFOLLOW`/`openat`, and filename-equivalence collisions |
| M14 | `release-engineering-rules.md:116-159, 235-264`; `release-notes-guidelines.md:11-35` | `release-engineering-rules.md` omits GitHub Immutable Releases (draft-then-publish required; tags permanently locked) and `cache-mode: none` attributed to it by `ci-and-gates-rules`; `release-notes-guidelines.md` omits `### Breaking Changes` and `### Security` | Add Immutable Releases, `cache-mode: none` in release jobs, and optional `### Breaking Changes`/`### Security` sections |
| M15 | `typescript-rules.md:13-15, 40, 102, 206-279`; `typescript-code-coverage.md:11-12, 44, 103-105, 177` | Stale TS 7.0 “Beta” & Vitest 5.0 “beta” claims; docstring `\**` typo & `any`/`noImplicitAny` violations in examples; “Conditional types” don’t create runtime branches; caret `^4.1` contradicts “pin to minor” comment; `codecov-action@v5` tag-pinned & outdated | Update TS 7.0 / Vitest 5.0 / Node 26 LTS currency, fix snippet typos/types, change to “Conditional (ternary) expressions”, pin exact versions, and SHA-pin `codecov-action` |
| M16 | `typescript-lint-format-rules.md:117, 199-202, 242-245, 325` | Biome floor table omits `correctness.noUnusedFunctionParameters`; lefthook `glob` omits `.mts/.cts/.jsx/.mjs/.cjs`; global `no-non-null-assertion` disablement tensions with Floor Rule 7 | Add `noUnusedFunctionParameters: "error"`, widen lefthook glob, and recommend narrowing over global `!` disablement |
| M17 | `typescript-cli-tool-rules.md:14, 120-141, 229-241, 424-429, 449-461` | `BaseCommand.execute()` double-logs `CLIError` (corrupting `--json` stderr); `ValidationError` fails `noImplicitOverride`; `configureHelp` calls undefined helpers, misstates Commander v13 vs. v14+, and misses `--color` pre-parsing | Remove duplicate log in `BaseCommand.execute()`, add `override exitCode = 2`, fix `configureHelp`/`copyInheritedSettings` example, update Node 26 Active LTS |
| M18 | `typescript-sorting-patterns.md:12-21, 31-146` | Falsely claims JS `Array.prototype.sort` is unstable/random (stable since ES2019); reference impl has 13 braceless `if`s and 3 reason-free `eslint-disable`s failing lint floor; `comparisonChain` mutates shared base chain in place; omits `.toSorted()` | Correct stability rationale, add braces & constrained generics, make `comparisonChain` immutable, mention `.toSorted()` |
| M19 | `typescript-yaml-handling-rules.md:77, 96, 213, 228-238` | Falsely claims `yaml.parse()` returns `unknown` (actually `any`); round-trip template duplicates blank lines and emits `{}` on empty frontmatter; untyped `options?: object`; muddled `sortMapEntries` test advice | Correct `any` typing note, normalize content newlines & empty data, type with `ToStringOptions`, clarify structural vs. adjacency assertions |
| M20 | `pnpm-monorepo-patterns.md:34-54, 655, 937-1083, 2067, 2526-2559, 2948-3365` | Stateful `/g` regex bug in `node-free-core.test.ts` silently misses violations; internal version/runner/`engines.node`/test-runner contradictions; `git-version.mjs` `NaN` on prerelease/scoped tags; `bin-bootstrap.cjs` unhandled rejection; Appendix C omits `curly`, disables wrong `noUncheckedIndexedAccess` rule, incomplete `atomically` import restrictions, repo-name leaks (`tbd`/`markform`); missing `workspace:*`/`catalog:`/Vitest `test.projects`/`attw`; ~1,200 lines of duplication | Fix `/g` regex, reconcile versions/configs, fix `git-version.mjs` & Appendix C, add concise `workspace:`/`catalog:`/`test.projects` notes, and deduplicate Appendices D/E/F |
| M21 | `bun-monorepo-patterns.md:28, 461-474, 750-820, 1272-1344, 1507-1522, 1588, 1680-1683, 2267` | `version-packages` runs `bun update` (unreviewed external upgrades); Basic CI omits `typecheck`/`flowmark`/`bun audit` and runs `publint` at root; fragile GNU-only `awk \| head -n -1` changelog extraction; root `tsc` with no root `tsconfig.json`, POSIX-only `cp` `prebuild`, `"use strict"` banner on `bin`; fragile `import.meta.dir + '/config.json'` asset embedding; stale `pnpm/action-setup@v4`; ~1,500 lines of duplication | Use `bun install` not `bun update`, add `ci:quality`/`typecheck`/`audit`, move changelog extraction to TS script, fix `prebuild`/asset import/`pnpm/action-setup@v6`, and trim duplicate appendices |
| M22 | `python-rules.md:32-34, 196-200, 275-285`; `python-modern-guidelines.md:21-33, 79-203, 221`; `python-cli-patterns.md:58-80, 112-117` | Bare `# pyright: ignore` fails BasedPyright; inaccurate pytest “fixtures” term & anti-parametrize rule contradicting `general-testing-rules`; Python 2 `urlparse` & wrong `False` return docstring; `from prettyfmt import *`, broken/duplicated lines, `str` passed to `Path`; outdated `UV_EXCLUDE_NEWER` wording & missing PEP 735 `[dependency-groups]`/`uv sync --locked`; `python-cli-patterns` omits `BrokenPipeError`/EPIPE, `--color`/`NO_COLOR`, Rich `Console(stderr=True)`, Click 8.2+ `CliRunner` `mix_stderr` removal, and subprocess/packaged tests | Require rule-scoped `# pyright: ignore[rule]`, align pytest rules, fix docstrings & `prettyfmt` snippet, add `UV_EXCLUDE_NEWER="14 days"` / PEP 735 / `--locked`, and add CLI EPIPE/color/Rich/Click 8.2+/executable-test guidance |
| M23 | `scripts/check-rust-gate.mjs:106-204, 326-434, 505-520`; `rust-cli-rules.md:191-200`; `rust-rules.md:45-48`; `rust-testing-rules.md:99-119`; `rust-code-review-rules.md:50-85`; `rust-lint-format-rules.md:102-109, 232-233, 381-394`; `rust-release-rules.md:127-166` | `check-rust-gate.mjs` default 1 MB `maxBuffer` + buffered stderr & CLI option validation gaps (`--target ""`, option leakage, `--installed` on `cross-targets`); `rust-cli-rules` `main()` uses panicking `eprintln!`; missing Edition 2024 `unsafe extern`/`#[unsafe(no_mangle)]`/`std::env::set_var` unsafe/`static_mut_refs`/`miri` coverage; missing `cc`/`pyo3` cross-clippy caveat; leaked repo-internal evidence path; missing macOS/Windows native signing contract | Stream `cargo clippy` stdio & raise `maxBuffer`, harden option parsing, use `let _ = writeln!(io::stderr(), ...)`, add Edition 2024 safety/env-test/`miri` guidance, add native `build.rs` cross-clippy caveat, fix evidence link, add native signing contract |
| M24 | `convex-rules.md:57-68, 117-146, 258-271, 346, 470-472, 551-656, 915-947`; `convex-limits-best-practices.md:755-790, 897-904, 1735-1770` | Mangled Markdown types table & missing `v.nullable()`/`v.float64()`; fenced prose block; “correct” examples using `.filter()`/`.collect()` or omitting `returns:`; `chat-app` analysis/implementation mismatch & wrong `typescript` fences on JSON; misleading `'12345;agents'` `convex-test` mock ID claim (missing `normalizeId`); broken `~~64 ... ~~256+` strikethrough; `Array<T>` conflict with `typescript-lint-format-rules`; zero cross-links between the two Convex docs | Fix table/fences/strikethrough, reconcile examples & `chat-app`, recommend `t.run` + `normalizeId`, align with `typescript-lint-format-rules`/`supply-chain-hardening`, and cross-link/deduplicate both docs |
| M25 | `electron-app-development-patterns.md:314, 579-724, 1267-1270, 1429, 2145-2146, 2247-2251, 2479-2525`; `tauri-app-development-patterns.md:92-104, 1006-1008, 1483-1485`; `desktop-python-runtime-patterns.md:84-93, 483, 1487-1489` | Internal Forge Vite-plugin contradiction; uncaught `new URL()` in `setWindowOpenHandler`; missing `setPermissionCheckHandler` in Sec 4; missing `safeStorage` async API; Appendix F missing `packageManager`/`chmod 600`/Flatpak setup; `main.js` mixing POSIX-only process mgmt with `darwin` checks; overstated Azure Artifact Signing org rule; Tauri citing alpha `electron-builder 27` without v26 note & overstating Electrobun updater as “no verification”; Desktop Python 3 orphaned issue citations (`pnpm#11056`, `nub#575`/`601`), unconditional `UV_LINK_MODE=hardlink` on Windows/Linux, and expired Nov 2026 cool-off pins holding back Briefcase 0.4.7 & PyApp 0.31.0 security fixes | Fix all 10 desktop precision/consistency defects and refresh Nov 2026 cool-off tables to late-Dec 2026 eligible versions |
| M26 | `macos-webview-shell-patterns.md:445-538, 642-662, 1039-1109, 1412-1431, 1514-1546` | `ServerRecordReader.read` omits scheme/port/protocol validation; `SessionAuth` reuses bearer secret as cookie contradicting `:1105`; `exchangeURL` leaks `URLSession` & ignores HTTP status; `build-app.sh` passes `--timestamp` on ad-hoc `-` sign; `BrowserWindowController` multi-window autosave collision, download-before-origin bypass, `Content-Disposition: attachment` ignored, child controller leak; `DropAwareWebView` missing `draggingEntered`/`draggingExited`; missing `WKScriptMessageHandler` retain-cycle/origin callout | Add strict `ServerRecordReader` validation, separate or clarify browser cookie token, invalidate `URLSession` + check status 200, gate `--timestamp`, fix window/download/drag lifecycle, and add `WKScriptMessageHandler` callout |

* * *

## Low Findings (Summary Checklist)

- **Metadata & formatting:** `release-notes-guidelines.md` missing `author:`
  frontmatter; `tbd-sync-troubleshooting.md` mixed H3 casing, `v0.1.21+` replacement
  history, and `# ⚠️` vs.
  `✗` output sample; `common-doc-guidelines.md:110` stray space after `(`;
  `general-comment-rules.md:21-44` dash spacing & missing `});`;
  `general-eng-agent-principles.md:19, 85` stale `rules/` folder mention & hyphenation;
  `pnpm-monorepo-patterns.md:1334` `2028\)` typo; `bun-monorepo-patterns.md:107`
  `"research stock"` typo & `2182` suspicious InfoQ slug; `convex-rules.md`
  grammar/casing/second `# Examples` H1; `convex-limits-best-practices.md` non-standard
  emojis, bare `mailto:`, brittle source line numbers, Funrun history;
  `electron-app-development-patterns.md:1564, 1797, 2354, 2452` (`will-navigate` vs.
  `will-frame-navigate`, 2 relative links, Windows `uv.exe`);
  `electrobun-app-development-patterns.md:380-388, 570` (`Electroview` import &
  `*-update-v2.json` alignment); `macos-webview-shell-patterns.md` wrong protocol
  extension for `didBecome:`, case-sensitive `isAppOrigin`, missing
  `reloadPage`/`validateMenuItem`/`webViewWebContentProcessDidTerminate`,
  `syspolicy_check`, Sparkle 2.11.0 & `xcode-27` GA refresh;
  `desktop-python-runtime-patterns.md` lowercase proxy env vars, Windows `SystemRoot`
  fallback, `managed.rs` vs.
  `macos_dylib.rs`, `state.json` generation suffix, Appendix A `grep -c` note;
  `tauri-app-development-patterns.md:359` `fn main()` vs.
  `lib.rs` `pub fn run()`.
- **Minor technical polish:** `general-coding-rules.md:55` keyed SipHash vs.
  unkeyed SHA-256 distinction; `error-handling-rules.md:165-184, 350-354` `ErrorOptions`
  cause & braces; `code-review-rules.md:44, 57` Python has no
  `python-lint-format-rules`; `general-tdd-guidelines.md:55, 141` structural/behavioral
  commit mapping & tryscript mention; `commit-conventions.md:21-78` CC 1.0.0 `!` + zsh
  warning & imperative examples; `agent-policy-grants.md:326, 441` `doctor` checks &
  `unknown-version` status; `agent-run-operations-rules.md:53, 151` `ps -Ao pcpu=,comm=`
  & platform resume nuance; `typescript-rules.md:266` dynamic `import()` rationale;
  `typescript-lint-format-rules.md:246, 344` Biome `types` domain & `piped: true`;
  `typescript-cli-tool-rules.md:509-518` unused import & strict catch;
  `typescript-code-coverage.md:168` macOS-only `open`; `typescript-sorting-patterns.md`
  `Last Updated`, `BigInt`/overflow subtraction, `manualOrderComparator` duplicates;
  `python-rules.md` `StrEnum` example, 4-space indentation, typos, `encoding="utf-8"`,
  BasedPyright vs. `ty`/`pyrefly`; `python-cli-patterns.md` `rich-argparse`, prose `+`,
  `__version__`, `types/` shadowing; `rust-lint-format-rules.md:191` `1.97.1` example
  pin; `rust-filesystem-rules.md` `with_added_extension` (1.91), Unix-only dir
  `sync_all`, Windows `ERROR_NOT_SAME_DEVICE`; `rust-testing-rules.md:33` virtual
  workspace qualifier; `rust-code-review-rules.md:16` `cargo fmt --all -- --check`;
  `rust-project-setup.md:117` complete floor comment; `rust-release-rules.md:289` GitLab
  CI/CD crates.io Trusted Publishing; `packages/tbd/src/cli/commands/docs.ts:652` &
  `docs-fork.ts:934` `--kind` help omitting `reference`;
  `packages/tbd/src/lib/integration-paths.ts:229` stale `§6.6` comment.

* * *

## Refresh Roadmap (Bead Breakdown)

To execute the full refresh cleanly, safely, and in parallel without merge conflicts,
group the work under one parent epic with nine focused child beads (plus one final
verification/sync bead):

1. **Supply chain, CI/gates, filesystem & release core** — Fix
   `supply-chain-hardening.md` (B2, B3, B4, B7, H1–H3, M11), `ci-and-gates-rules.md`
   (B5, H4, M12), `filesystem-rules.md` (H5, M13), `release-engineering-rules.md` (M14),
   and `release-notes-guidelines.md` (M14, L).
2. **Rust guidelines, `check-rust-gate.mjs`, and `doc-sync.ts`** — Fix symlink silent
   exit-0, TOML parser, `rustup` cwd, `maxBuffer`/stdio, and CLI validation in
   `check-rust-gate.mjs` + `rust-gate-script.test.ts`; sync `guidelines/scripts/*.mjs`
   in `doc-sync.ts` (B5, H30, M23); and update all 8 Rust guidelines (B7, H5, H31, M23,
   L).
3. **General engineering, error handling, testing, TDD, golden & common doc guidelines**
   — Fix `golden-testing-guidelines.md` (B13, H6, H7, M5), `error-handling-rules.md`
   (H8–H11, M3), `common-doc-guidelines.md` (H12, M7), `general-coding-rules.md` (M2),
   `general-tdd-guidelines.md` (M4), `backward-compatibility-rules.md` (M6),
   `general-eng-agent-principles.md` (M1, staying under the 1,500-word budget),
   `general-comment-rules.md`, `code-review-rules.md`, and `commit-conventions.md`.
4. **Agent ops, policy grants, model tiers, session bootstrap, skills & tbd sync** — Fix
   `tbd-sync-troubleshooting.md` (H13, H14, M6, L; plus `sync-failure-recovery.md` attic
   note), `agent-policy-grants.md` (H15, M8, L; keeping `policy-grants-docs.test.ts`
   green), `agent-model-tiers.md` + `setup.ts` tier suggestions (H16, M9; keeping
   `setup-tier-agents.test.ts` & `review-lifecycle-contract.test.ts` green),
   `agent-session-bootstrap.md` + `doc-cache.ts` routing (H17, M9),
   `cli-agent-skill-patterns.md` (M10), and `agent-run-operations-rules.md` (L).
5. **TypeScript core guidelines (6 files)** — Fix `typescript-yaml-handling-rules.md`
   (B1, H23, M19), `typescript-cli-tool-rules.md` (B11, B13, H19, M17),
   `typescript-code-coverage.md` (B8, H18, M15), `typescript-lint-format-rules.md` (H20,
   M16), `typescript-rules.md` (H21, M15), and `typescript-sorting-patterns.md` (H22,
   M18).
6. **TypeScript monorepo guidelines (`pnpm-monorepo-patterns.md` &
   `bun-monorepo-patterns.md`)** — Fix all pnpm 11, tsdown, Changesets, Bun OIDC,
   `minimumReleaseAge`, shebang, Biome v2, lefthook, tsconfig floor, GitHub Actions, and
   late-2026 currency defects (B3, B6–B10, B13, H24–H27, M20, M21) while slimming
   duplicate appendices.
7. **Python guidelines (3 files)** — Fix `python-rules.md` (B12, H28, M22),
   `python-modern-guidelines.md` (B8, B13, H29, M22), and `python-cli-patterns.md` (B14,
   H29, M22).
8. **Convex guidelines (2 files)** — Fix pagination infinite loop,
   `@convex-dev/aggregate` API, uncompilable/buggy `convex-rules.md` snippets, 2-arg
   `ctx.db.*`, refreshed late-2026 limits/pricing, `ctx.runQuery` contradiction,
   impossible limit table, crons, and cross-linking/deduplication (B15, B16, H32–H36,
   M24).
9. **Desktop framework guidelines (5 files)** — Fix
   `electron-app-development-patterns.md` (B13, H37–H39, M25),
   `electrobun-app-development-patterns.md` (B13, H39, L),
   `tauri-app-development-patterns.md` (B7, H40, M25),
   `desktop-python-runtime-patterns.md` (M25, L), and `macos-webview-shell-patterns.md`
   (B8, H41–H44, M26, L).
10. **Final verification, build, setup refresh & full test suite** — Run `pnpm build`,
    `node packages/tbd/dist/bin.mjs setup --auto`, `pnpm format:check`,
    `pnpm lint:check`, `pnpm typecheck`, and `pnpm test` (including
    `guideline-budget.test.ts`, `guideline-groups.test.ts`,
    `bundled-doc-frontmatter.test.ts`, `doc-references.test.ts`,
    `policy-grants-docs.test.ts`, `review-lifecycle-contract.test.ts`,
    `setup-tier-agents.test.ts`, and `rust-gate-script.test.ts`).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
