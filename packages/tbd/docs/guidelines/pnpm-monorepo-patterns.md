---
title: pnpm Monorepo Patterns
description: Modern patterns for pnpm-based TypeScript monorepo architecture
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: typescript
examples:
  - Improve pnpm monorepo setup
---
# pnpm Monorepo Patterns

**Last Updated**: 2026-12-25

**Related**:

- [pnpm Workspaces Documentation](https://pnpm.io/workspaces)
- [Changesets Documentation](https://github.com/changesets/changesets)
- [tsdown Documentation](https://tsdown.dev/)
- [publint Documentation](https://publint.dev/docs/)
- [Companion: Bun Monorepo Patterns](./bun-monorepo-patterns.md)
- [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md)
- [CI and Quality Gate Rules](./ci-and-gates-rules.md)
- [Release Engineering Rules](./release-engineering-rules.md)
- [Supply-Chain Mitigation](#supply-chain-mitigation) (in this document)

* * *

## Updating This Document

### Last Researched Versions

All pinned package versions below are ≥14 days old as of **2026-12-25** (published on or
before `2026-12-11`), per [Supply-Chain Mitigation](#supply-chain-mitigation).

| Tool / Package | Version | Check For Updates |
| --- | --- | --- |
| **Node.js** | 24 (Maintenance LTS) / 26 (Active LTS) | [nodejs.org/releases](https://nodejs.org/en/about/previous-releases)—**Node 26 Active LTS** entered LTS in Oct 2026 (supported until `2029-04-30`; Temporal enabled by default, V8 14.6, Undici 8.0). **Node 24 (“Krypton”)** moved to Maintenance LTS in Oct 2026 (EOL `2028-04-30`). **Node 20 went EOL `2026-04-30`.** **Node 25+ removed Corepack** from the default Node distribution—use `pnpm/action-setup` in CI or install `corepack` explicitly if you rely on `corepack enable`. Target `engines.node: ">=24"` to support both active LTS lines. |
| **pnpm** | `11.29.1` (`latest-11`; `12.x` also available) | [github.com/pnpm/pnpm/releases](https://github.com/pnpm/pnpm/releases)—**Pinned to `11.29.1` (`2026-12-10`, ≥14d old).** Requires **Node ≥22.13** (pure ESM); SQLite-based store (`$STORE/index.db`); `minimumReleaseAge` defaults to `1440` min (1 day); `blockExoticSubdeps` defaults to `true`; `strictDepBuilds` defaults to `true` with **`allowBuilds`** as a **boolean map** (`esbuild: true`), replacing `onlyBuiltDependencies`/`neverBuiltDependencies`; `.npmrc` is auth/registry-only; `overrides:` lives at top level of `pnpm-workspace.yaml`; `pnpm audit signatures` requires ≥11.1.0. (`pnpm 12.x` shipped with `12.29.0` on `2026-12-10` and `12.30.1` on `2026-12-17` [<14d].) |
| **TypeScript** | `^6.0.3` / `^7.0.2` (`7.1.2` too recent) | [github.com/microsoft/TypeScript/releases](https://github.com/microsoft/TypeScript/releases)—**TS 7.0 GA** (Project Corsa, native Go compiler `tsgo`) shipped `2026-07-08` (`7.0.2` ≥14d; `7.1.2` shipped `2026-12-17`, <14d) with ~8–12× faster type-checking. **Compatibility note**: `typescript-eslint@8.x` still declares `peerDependencies.typescript: ">=4.8.4 <6.1.0"` for its JS compiler API (`projectService: true`); projects using type-aware ESLint should keep `typescript: ^6.0.3` until `typescript-eslint` supports TS 7’s compiler API (or run `tsgo` alongside TS 6 for fast type-checking). |
| **tsdown** | `^0.23.10` (`0.23.12` too recent) | [github.com/rolldown/tsdown/releases](https://github.com/rolldown/tsdown/releases)—`0.23.10` (`2026-12-10`, ≥14d; `0.23.12` shipped `2026-12-23`, <14d). Requires Node `^22.18.0 \|\| ^24.11.0 \|\| >=26.0.0`. `fixedExtension` defaults to `true` when `platform: 'node'` (emitting `.mjs`/`.d.mts`); `noExternal`/`inlineOnly` are deprecated in favor of `deps: { alwaysBundle, onlyBundle }`. |
| **publint** | `^0.3.25` | [npmjs.com/package/publint](https://www.npmjs.com/package/publint)—`0.3.25` (`2026-10-01`, ≥14d). Validates `exports`, file existence, ESM/CJS alignment, and declarations. |
| **@arethetypeswrong/cli** | `^0.18.5` (`0.18.6` too recent) | [npmjs.com/package/@arethetypeswrong/cli](https://www.npmjs.com/package/@arethetypeswrong/cli)—`0.18.5` (`2026-07-09`, ≥14d; `0.18.6` shipped `2026-12-12`, <14d). Complements `publint` by verifying TypeScript module resolution across `node10`, `node16` (CJS/ESM), and `bundler` consumers (`attw --pack .`). |
| **@changesets/cli** | `3.1.0` (`3.2.0` borderline) | [github.com/changesets/changesets/releases](https://github.com/changesets/changesets/releases)—`3.1.0` (`2026-11-27`, ≥14d; `3.2.0` shipped `2026-12-11`; `2.31.1` on `maintenance-v2`). Requires Node `^22.11 \|\| ^24 \|\| >=26`, pnpm `>=10.0.0`. Pair with `@changesets/changelog-github` `^2.0.1` (`2026-12-03`). |
| **@types/node** | `^24.19.5` / `^26.6.12` | [@types/node npm](https://www.npmjs.com/package/@types/node)—Track your minimum supported `engines.node` major (`^24.19.5` for `engines.node: ">=24"`, or `^26.6.12` when targeting Node 26 exclusively; both `2026-12-10`, ≥14d). |
| **actions/checkout** | v6 (SHA-pinned) | [github.com/actions/checkout/releases](https://github.com/actions/checkout/releases)—Node 24 runtime; credentials stored in `$RUNNER_TEMP`. Always pin to a 40-hex commit SHA (`@<40-hex-sha> # v6`) and set `persist-credentials: false`. |
| **actions/setup-node** | v6 (SHA-pinned) | [github.com/actions/setup-node/releases](https://github.com/actions/setup-node/releases)—Node 24 runtime. Always pin to a 40-hex commit SHA and set `package-manager-cache: false` when caching is disabled. |
| **pnpm/action-setup** | v6 (SHA-pinned) | [github.com/pnpm/action-setup/releases](https://github.com/pnpm/action-setup/releases)—Required for pnpm 11+ ESM distribution. Omit `version:` so it reads `packageManager` from root `package.json`. Pin to a 40-hex commit SHA. |
| **changesets/action** | v2.1.2 (SHA-pinned) | [v2.1.2 inputs](https://github.com/changesets/action/blob/v2.1.2/action.yml) for Changesets CLI v3. |
| **lefthook** | `^2.3.2` (`2.3.3` too recent) | [github.com/evilmartians/lefthook/releases](https://github.com/evilmartians/lefthook/releases)—`2.3.2` (`2026-12-07`, ≥14d; `2.3.3` shipped `2026-12-14`, <14d). In v2, `exclude` takes glob patterns (not regexes), and `priority` is honored only when `parallel: false` or `piped: true`. |
| **npm-check-updates** | `^23.1.1` | [npmjs.com/package/npm-check-updates](https://www.npmjs.com/package/npm-check-updates)—`23.1.1` (`2026-10-10`, ≥14d). Pure ESM (since v22; named imports only, `.ncurc.cjs` for CJS configs); requires Node `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0`. Always pass `--cooldown 14` for the 14-day package-age rule. |
| **tsx** | `^4.23.15` (`4.23.16` too recent) | [github.com/privatenumber/tsx/releases](https://github.com/privatenumber/tsx/releases)—`4.23.15` (`2026-09-20`, ≥14d; `4.23.16` shipped `2026-12-12`, <14d). |
| **prettier** | `^3.10.2` (`3.10.3` too recent) | [github.com/prettier/prettier/releases](https://github.com/prettier/prettier/releases)—`3.10.2` (`2026-12-03`, ≥14d; `3.10.3` shipped `2026-12-14`, <14d). |
| **eslint-config-prettier** | `^10.2.0` | [github.com/prettier/eslint-config-prettier/releases](https://github.com/prettier/eslint-config-prettier/releases)—`10.2.0` (`2026-12-08`, ≥14d). Place before explicit project rules so `curly: ['error', 'all']` survives it. |
| **ESLint** | `^10.16.0` (`@eslint/js` `^10.0.1`) | [github.com/eslint/eslint/releases](https://github.com/eslint/eslint/releases)—`10.16.0` (`2026-11-27`, ≥14d; `10.17.0` shipped `2026-12-11`). Flat config (`eslint.config.js`) only (`.eslintrc.*` removed); ESLint 9 reached EOL `2026-08-06`. |
| **typescript-eslint** | `^8.75.0` (floor `>=8.56.0` for ESLint 10) | [github.com/typescript-eslint/typescript-eslint/releases](https://github.com/typescript-eslint/typescript-eslint/releases)—`8.75.0` (`2026-12-07`, ≥14d; `8.77.0` shipped `2026-12-21`, <14d). ESLint 10 requires `typescript-eslint >=8.56.0`; `8.x` currently targets `typescript >=4.8.4 <6.1.0`. |
| **Vitest** & **@vitest/coverage-v8** | `^5.1.2` | [github.com/vitest-dev/vitest/releases](https://github.com/vitest-dev/vitest/releases)—**Vitest 5.0 GA** shipped `2026-09-03`; `5.1.2` (`2026-11-25`, ≥14d) requires Node `>=22.12.0` and Vite `>=6.4.0`. `clearMocks` is on by default, unawaited async assertions fail, reporter files default under `.vitest/`, and `test.projects` replaces `vitest.workspace.ts`. (`4.1.12` remains on V4 maintenance.) |
| **Zod** | `^4.6.7` | [github.com/colinhacks/zod/releases](https://github.com/colinhacks/zod/releases)—`4.6.7` (`2026-10-12`, ≥14d). Core + `@zod/mini` (~1.9 KB gzipped); see [zod.dev/v4/changelog](https://zod.dev/v4/changelog). |
| **commander** | `^15.1.0` | [github.com/tj/commander.js/releases](https://github.com/tj/commander.js/releases)—`15.1.0` (`2026-11-07`, ≥14d). ESM-only; requires Node `>=22.12.0`. Commander 14 is maintenance-only until May 2027. |
| **picocolors** | `^1.1.1` | [npmjs.com/package/picocolors](https://www.npmjs.com/package/picocolors)—`1.1.1` (`2024-10-16`). Stable; no changes expected. |
| **dotenv** | `^18.0.10` | [npmjs.com/package/dotenv](https://www.npmjs.com/package/dotenv)—`18.0.10` (`2026-11-09`, ≥14d). Prefer Node.js native `--env-file-if-exists` on Node 24+; use `dotenv` only when you need variable expansion or custom loading logic. |
| **atomically** | `^2.1.1` | [npmjs.com/package/atomically](https://www.npmjs.com/package/atomically)—`2.1.1` (`2026-02-08`, ≥14d). |
| **yaml** | `^2.9.1` | [npmjs.com/package/yaml](https://www.npmjs.com/package/yaml)—`2.9.1` (`2026-09-11`, ≥14d). |

### Reminders When Updating

1. **Check each version** in the table above using the linked release pages

2. **Update the table** with new versions and any relevant notes

3. **Search and update code examples**—version numbers appear in:

   - GitHub Actions workflows (CI and Release sections)

   - `tsdown.config.ts` examples (`target: "node24"`)

   - `tsconfig.base.json` examples (`target`/`lib` should match Node.js ES version)

   - `package.json` examples (`engines`, `packageManager`, `devDependencies`)

   - Appendices A, B, and C (complete starter examples)

4. **Verify compatibility**—check that tools still work together (e.g.,
   `typescript-eslint` peer ranges against `eslint` and `typescript`)

5. **Update the “Last Updated” date** at the top of the document

6. **Review “Open Research Questions”** section for any resolved items

7. **Honor the 14-day package-age rule** when bumping versions in code examples.
   See [Supply-Chain Mitigation](#supply-chain-mitigation)—versions cited here should be
   ≥14 days old at the time the table is updated, except where a clearly-noted security
   exception applies.

* * *

## Executive Summary

This research brief provides a comprehensive guide for setting up a modern TypeScript
package that can start as a single package and grow into a multi-package monorepo.
The architecture prioritizes fast iteration during early development while maintaining a
clear path to split packages later without breaking changes.

The recommended stack uses **pnpm workspaces** for dependency management, **tsdown** for
building ESM/CJS dual outputs with TypeScript declarations, **Changesets**
(multi-package monorepos) or **tag-triggered OIDC publishing** (single-package repos)
for versioning and release automation, **publint** for validating package
publishability, and **lefthook** for fast local git hooks.
This approach supports private development via GitHub Packages or direct GitHub
installs, with a seamless transition to public npm publishing when ready.

**Research Questions**:

1. What is the optimal monorepo structure for a TypeScript package that may grow from
   one to many packages?

2. How should modern TypeScript packages handle dual ESM/CJS output with proper type
   declarations?

3. What tooling provides the best developer experience for versioning, publishing, and
   CI/CD automation?

4. How can packages support optional peer dependencies (like AI SDKs or protocol
   integrations) without forcing them on users?

* * *

## Research Methodology

### Approach

Research was conducted through documentation review, upstream source inspection, web
searches for current best practices (2025–2026), analysis of popular open-source
monorepos, and evaluation of tooling recommendations from the TypeScript and JavaScript
ecosystem maintainers.

### Sources

- Official documentation (pnpm, TypeScript, Node.js, GitHub)

- Tool-specific documentation (tsdown, publint, Changesets)

- Developer blog posts and migration guides

- GitHub discussions and issue threads

- Real-world monorepo implementations (Effect-TS, TresJS)

* * *

## Research Findings

### 1. Package Manager and Workspace Structure

#### pnpm Workspaces

**Status**: Recommended

**Details**:

- pnpm offers disk space efficiency through content-addressable storage with symlinks

- Built-in workspace support without additional tools

- Strict `node_modules` prevents phantom dependencies (packages not explicitly declared)

- `workspace:` protocol ensures local packages are always used during development

- `pnpm deploy` command enables isolated production deployments for Docker

- **pnpm 11 (shipped 2026-04-28)** adds significant supply-chain hardening defaults:
  `minimumReleaseAge: 1440` (1 day) and `blockExoticSubdeps: true`. We recommend
  overriding `minimumReleaseAge` to 14 days—see
  [Supply-Chain Mitigation](#supply-chain-mitigation).

- **pnpm 11 is pure ESM and requires Node.js ≥22.13.** Lifecycle script gating moved
  from `onlyBuiltDependencies`/`neverBuiltDependencies` to **`allowBuilds`**—a **boolean
  map** (`esbuild: true`, `sharp: true`, or `false` to explicitly block).
  Because `strictDepBuilds` defaults to `true` in pnpm 11, unlisted packages cannot run
  lifecycle scripts; do not combine `ignoreScripts: true` with `allowBuilds` because
  `ignoreScripts` overrides `allowBuilds`.

- **All workspace and resolution settings live in `pnpm-workspace.yaml`.** In pnpm 11,
  `.npmrc` is restricted to **registry and authentication/TLS settings only**—non-auth
  keys (`save-workspace-protocol`, `prefer-workspace-packages`, `minimum-release-age`)
  are ignored there, and `pnpm.overrides` in `package.json` is ignored in favor of
  top-level `overrides:` in `pnpm-workspace.yaml`.

- The store is now a single SQLite database (`$STORE/index.db`) for faster cache reads;
  this is invisible to users but matters for CI cache configs.

**Assessment**: pnpm remains the consensus choice for TypeScript monorepos, with pnpm 11
adding meaningful supply-chain defaults and faster store I/O.

**Key Configuration** (`pnpm-workspace.yaml`):

```yaml
packages:
  - 'packages/*'
  - 'apps/*'

# Workspace resolution (moved from .npmrc in pnpm 11)
saveWorkspaceProtocol: true
preferWorkspacePackages: true

# Centralized shared dependency versions (referenced as "catalog:" in package.json)
catalog:
  typescript: ^6.0.3
  vitest: ^5.1.2
  zod: ^4.6.7

# Supply-chain hardening (see Supply-Chain Mitigation section)
minimumReleaseAge: 20160 # 14 days in minutes (pnpm 11 defaults to 1440 = 1 day)
blockExoticSubdeps: true # Default in pnpm 11; explicit is good
allowBuilds: # Boolean map in pnpm 11 (replaces onlyBuiltDependencies)
  esbuild: true
  sharp: true

# Dependency overrides live at top level here in pnpm 11 (not package.json pnpm.overrides)
# overrides:
#   some-transitive-dep: ^2.0.0
```

**Root `.npmrc` (auth/registry only in pnpm 11)**:

In pnpm 11, `.npmrc` only configures registry URLs, auth tokens, and TLS settings (for
example, `@your-org:registry=https://npm.pkg.github.com` and
`//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}`—see Section 14). Public-registry
monorepos usually do not need a committed `.npmrc` at all.

**Workspace Protocol (`workspace:*` vs `workspace:^`) and Catalogs (`catalog:`)**:

- **Internal dependencies**: Reference sibling workspace packages with `"workspace:*"`
  (rewritten on `pnpm publish` to the exact sibling version, e.g. `"1.2.3"`) or
  `"workspace:^"` (rewritten on `pnpm publish` to a caret range, e.g. `"^1.2.3"`). Use
  `workspace:^` for independently versioned public libraries that allow minor upgrades,
  and `workspace:*` for tightly coupled lockstep packages.
  Pack with pnpm to rewrite workspace specifiers before uploading the tarball.
- **Dependency catalogs (`catalog:` / `catalogs:`)**: Declare shared third-party
  versions once under `catalog:` (or named `catalogs:`) in `pnpm-workspace.yaml` and
  reference them as `"zod": "catalog:"` in each package’s `package.json`. pnpm rewrites
  `catalog:` to the resolved range on `pnpm publish`, eliminating version skew across
  packages.

**References**:

- [pnpm Workspaces](https://pnpm.io/workspaces)

- [Complete Monorepo Guide 2025](https://jsdev.space/complete-monorepo-guide/)

* * *

#### Monorepo Structure Strategy

**Status**: Recommended

**Details**:

The “start mono, stay sane” approach places packages in `packages/` from day one, even
if there’s only one package initially.
This prevents restructuring when adding new packages later.

**Recommended Directory Structure**:

```
project-root/
  .changeset/
    config.json
    README.md
  .github/
    workflows/
      ci.yml
      release.yml
  packages/
    package-name/
      src/
        core/           # Future: package-name-core
        cli/            # Future: package-name-cli
        adapters/       # Future: package-name-adapters
        bin.ts
        index.ts
      package.json
      tsconfig.json
      tsdown.config.ts
  .gitignore
  .npmrc
  eslint.config.js
  package.json
  pnpm-workspace.yaml
  tsconfig.base.json
```

**Assessment**: Starting with a monorepo structure from day one has minimal overhead and
prevents painful restructuring later.
Internal code organization (`core/`, `cli/`, `adapters/`) creates natural split points.

**References**:

- [Setting up a monorepo with pnpm and TypeScript](https://brockherion.dev/blog/posts/setting-up-a-monorepo-with-pnpm-and-typescript/)

- [Wisp CMS: How to Bootstrap a Monorepo with PNPM](https://www.wisp.blog/blog/how-to-bootstrap-a-monorepo-with-pnpm-a-complete-guide)

* * *

### 2. TypeScript Configuration

#### Base Configuration

**Status**: Recommended

**Details**:

Modern TypeScript monorepos use a shared base configuration extended by each package.
Include the complete compiler floor defined in
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#the-tsconfig-floor)
(strict mode alone is not sufficient).

**`tsconfig.base.json`**:

```json
{
  "compilerOptions": {
    "target": "ES2024",
    "lib": ["ES2024"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "strict": true,
    "skipLibCheck": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "forceConsistentCasingInFileNames": true,
    "verbatimModuleSyntax": true
  }
}
```

**Package-level `tsconfig.json`**:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["node"],
    "noEmit": true
  },
  "include": ["src"]
}
```

**Note on target/lib version**: Use `ES2024` when targeting Node.js 24+ (both Node 24
Maintenance LTS and Node 26 Active LTS support all ES2024 features).
The target should match what your `engines.node` field supports.

**Assessment**: Using `moduleResolution: "Bundler"` is appropriate when a bundler
(tsdown) handles the final output.
For maximum Node.js compatibility without a bundler, `NodeNext` would be preferred.
Since tsdown generates proper ESM and CJS with correct extensions, `Bundler` mode works
well.

**References**:

- [TypeScript: Choosing Compiler Options](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options.html)

- [Is nodenext right for libraries?](https://blog.andrewbran.ch/is-nodenext-right-for-libraries-that-dont-target-node-js/)

* * *

#### moduleResolution: Bundler vs NodeNext

**Status**: Situational

**Details**:

| Aspect | `Bundler` | `NodeNext` |
| --- | --- | --- |
| File extensions | Not required in imports | Required (.js extension) |
| Use case | When bundler handles output | Direct Node.js execution |
| Library compatibility | Requires bundler-aware consumers | Works everywhere |
| Type generation | Must ensure .d.ts aligns with output | Naturally aligned |

**Key insight**: `NodeNext` is “infectious” in a good way—code that works in Node.js
typically works in bundlers too.
However, `Bundler` is acceptable when using tsdown since it handles file extensions
correctly.

**Assessment**: Use `Bundler` for simplicity during development when tsdown generates
the final output. The bundler handles the complexity of module resolution.

**References**:

- [TypeScript moduleResolution documentation](https://www.typescriptlang.org/tsconfig/moduleResolution.html)

- [Live types in a TypeScript monorepo](https://colinhacks.com/essays/live-types-typescript-monorepo)

* * *

### 3. Build Tooling

#### tsdown

**Status**: Strongly Recommended

**Details**:

tsdown is the modern successor to tsup, built on Rolldown (the Rust-based bundler from
the Vite ecosystem).
Key advantages:

- **ESM-first**: Properly handles file extensions in ESM output (a pain point with tsup)

- **Dual format output**: Generates both ESM (`.js`) and CJS (`.cjs`) from the same
  source

- **TypeScript declarations**: Built-in `.d.ts` and `.d.cts` generation

- **Multi-entry support**: Build multiple entry points (library, CLI, adapters) in one
  config

- **Plugin ecosystem**: Compatible with Rollup, Rolldown, and most Vite plugins

- **Fast**: Powered by Rust-based Oxc and Rolldown

- **Isolated declarations**: Supports TypeScript 5.5+ `--isolatedDeclarations` for
  faster type generation

**Migration from tsup**: tsdown provides a `migrate` command and is compatible with most
tsup configurations.

**Extension alignment (`fixedExtension`)**: Under `platform: 'node'` (the default),
tsdown sets `fixedExtension: true`, emitting `.mjs`/`.d.mts` for ESM and `.cjs`/`.d.cts`
for CJS. Set `fixedExtension: false` in a `"type": "module"` package if you want `.js`/
`.d.ts` for ESM (matching Section 4 and Appendix A), or keep the default
`fixedExtension: true` and point `package.json` `exports`/`bin` to `.mjs`/`.d.mts` (as
in the ESM-only and CLI/library hybrid examples).
Always separate the `bin` entry with `dts: false` and a scoped
`banner: { js: '#!/usr/bin/env node' }` so tsdown does not emit a `.d.ts` file with a
shebang at the top.

**Configuration (`tsdown.config.ts`)**:

```typescript
import { defineConfig } from 'tsdown';

export default defineConfig([
  // Library entry points (dual ESM .js/.d.ts + CJS .cjs/.d.cts)
  {
    entry: {
      index: 'src/index.ts',
      cli: 'src/cli/index.ts',
      adapter: 'src/adapters/index.ts',
    },
    format: ['esm', 'cjs'],
    platform: 'node',
    target: 'node24',
    fixedExtension: false,
    sourcemap: true,
    dts: true,
    clean: true,
  },
  // CLI executable (ESM only, no .d.ts, JS-only shebang banner)
  {
    entry: { bin: 'src/bin.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node24',
    fixedExtension: false,
    sourcemap: true,
    dts: false,
    clean: false,
    banner: { js: '#!/usr/bin/env node' },
  },
]);
```

**Assessment**: tsdown is the recommended choice for new TypeScript library projects.
It has official backing from the Vite/Rolldown team and will become the foundation for
Rolldown Vite’s Library Mode.

**Note on tsup**: tsup is no longer actively maintained.
The project recommends migrating to tsdown.

**References**:

- [tsdown Introduction](https://tsdown.dev/guide/)

- [Switching from tsup to tsdown](https://alan.norbauer.com/articles/tsdown-bundler/)

- [Migrate from tsup](https://tsdown.dev/guide/migrate-from-tsup)

- [TresJS tsdown Migration](https://tresjs.org/blog/tresjs-tsdown-migration)

- [Dual publish ESM and CJS with tsdown](https://dev.to/hacksore/dual-publish-esm-and-cjs-with-tsdown-2l75)

* * *

#### ESM-Only Alternative (Node.js 22+)

**Status**: Recommended for Node.js-only packages

**When to use**: If your package targets Node.js 22+ exclusively and doesn’t need to
support CommonJS consumers (bundlers, older Node.js, or specific CJS-only tools), an
ESM-only build is simpler and sufficient.

**Simplified tsdown config**:

```typescript
export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm'],  // ESM only
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  dts: true,
  clean: true,
});
```

**Simplified package.json exports**:

```json
{
  "type": "module",
  "main": "./dist/index.mjs",
  "types": "./dist/index.d.mts",
  "exports": {
    ".": {
      "types": "./dist/index.d.mts",
      "default": "./dist/index.mjs"
    }
  }
}
```

**Trade-offs**:

- ✅ Simpler config, smaller package, faster builds
- ✅ No dual-format complexity
- ❌ CJS consumers cannot use the package
- ❌ Some bundlers may require additional config

**Assessment**: ESM-only is the right choice for modern Node.js libraries.
Only provide dual ESM/CJS if you have confirmed CJS consumer requirements.

* * *

### 4. Package Exports and Dual Module Support

#### Subpath Exports

**Status**: Essential

**Details**:

The `exports` field in `package.json` enables:

- Multiple entry points (`./cli`, `./adapter`)

- Conditional exports (ESM vs CJS, types vs runtime)

- Package encapsulation (only expose intended APIs)

**Critical rule**: The `"types"` condition must come first in each export block.

**Example `package.json` exports**:

```json
{
  "name": "@scope/package-name",
  "type": "module",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    },
    "./cli": {
      "import": {
        "types": "./dist/cli.d.ts",
        "default": "./dist/cli.js"
      },
      "require": {
        "types": "./dist/cli.d.cts",
        "default": "./dist/cli.cjs"
      }
    },
    "./package.json": "./package.json"
  },
  "bin": {
    "package-name": "./dist/bin.js"
  },
  "files": ["dist"]
}
```

**Assessment**: Subpath exports are essential for future-proofing.
They allow splitting packages later without breaking the API surface—`@scope/pkg/cli`
can remain stable even if internals move to `@scope/pkg-cli`.

**References**:

- [Guide to package.json exports field](https://hirok.io/posts/package-json-exports)

- [Node.js Packages documentation](https://nodejs.org/api/packages.html)

- [Ship ESM & CJS in one Package](https://antfu.me/posts/publish-esm-and-cjs)

- [Building npm package compatible with ESM and CJS in 2024](https://snyk.io/blog/building-npm-package-compatible-with-esm-and-cjs-2024/)

* * *

#### Separate Declaration Files for ESM/CJS

**Status**: Required

**Details**:

Each entry point needs separate declaration files for ESM (`.d.ts`) and CJS (`.d.cts`).
TypeScript interprets declaration files as ESM or CJS based on file extension and the
package’s `type` field.

Using a single `.d.ts` for both formats will cause TypeScript errors for consumers using
one of the module systems.

**Assessment**: tsdown handles this automatically when `dts: true` is configured.

**References**:

- [TypeScript Modules Reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html)

- [Publishing dual ESM+CJS packages](https://mayank.co/blog/dual-packages/)

* * *

### 5. Optional Peer Dependencies

#### Strategy for Optional Integrations

**Status**: Recommended

**Details**:

For packages that optionally integrate with external SDKs (AI SDKs, MCP servers, etc.),
use:

1. **Optional peer dependencies**: Don’t force installation

2. **Subpath exports**: Isolate optional code in separate entry points

3. **Dynamic imports**: Only load the SDK when the subpath is actually imported

**`package.json` configuration**:

```json
{
  "peerDependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "ai": "^5.0.0"
  },
  "peerDependenciesMeta": {
    "@modelcontextprotocol/sdk": { "optional": true },
    "ai": { "optional": true }
  }
}
```

**Implementation pattern** (`src/adapters/mcp/index.ts`):

```typescript
export async function createMcpServer(options: McpServerOptions) {
  // Dynamic import only when this code path is executed
  const { Server } = await import('@modelcontextprotocol/sdk/server');
  return new Server(options);
}
```

**Assessment**: This pattern ensures the main package remains lightweight while
providing rich integrations for users who need them.

**References**:

- [tsdown Dependencies handling](https://tsdown.dev/options/dependencies)

- [npm peer dependencies documentation](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#peerdependenciesmeta)

* * *

### 6. Package Validation

#### publint and Are the Types Wrong (`attw`)

**Status**: Essential

**Details**:

`publint` validates that packages will work correctly across different environments
(Vite, Webpack, Rollup, Node.js).
It checks:

- Export field validity

- File existence for declared exports

- ESM/CJS format correctness

- Type declaration alignment

- Common configuration mistakes

Pair `publint` with **`@arethetypeswrong/cli` (`attw`)**, which simulates TypeScript’s
module resolver across `node10`, `node16` (CJS and ESM), and `bundler` consumers.
`attw --pack .` catches dual-package declaration hazards (such as “masquerading as CJS”
`.d.ts` files or broken subpath type resolution) that file-existence checks miss.

**Integration**:

```json
{
  "scripts": {
    "publint": "publint",
    "attw": "attw --pack ."
  },
  "devDependencies": {
    "@arethetypeswrong/cli": "^0.18.5",
    "publint": "^0.3.25"
  }
}
```

**CI Integration**: Run `pnpm publint` and `pnpm attw` after build in CI to catch
publishing and type-resolution issues before release.

**Assessment**: Running both `publint` and `attw` catches packaging bugs that would
otherwise surface only after users install the published tarball.
Essential for any published TypeScript package.

**References**:

- [publint documentation](https://publint.dev/docs/)

- [publint rules](https://publint.dev/rules)

- [Are the Types Wrong (`attw`)](https://arethetypeswrong.github.io/)

* * *

### 7. Versioning and Release Automation

#### Changesets

**Status**: Recommended for multi-package monorepos (for a single published package,
prefer the tag-triggered approach below)

**Details**:

Changesets provides:

- **Intent-based versioning**: Developers declare the impact (patch/minor/major) when
  making changes

- **Automated changelogs**: Generated from changeset descriptions

- **Monorepo-aware**: Handles inter-package dependencies automatically

- **CI integration**: GitHub Action opens release PRs and publishes automatically

**Setup**:

1. Install `@changesets/cli@3.1.0` and `@changesets/changelog-github@2.0.1` with
   `pnpm add -Dw --save-exact`, then run `pnpm exec changeset init`.

2. Configure `.changeset/config.json`:

```json
{
  "$schema": "https://unpkg.com/@changesets/config/schema.json",
  "changelog": "@changesets/changelog-github",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "public",
  "baseBranch": "main",
  "updateInternalDependencies": "patch"
}
```

Use `"@changesets/cli/changelog"` instead of `"@changesets/changelog-github"` if you
want simpler output without GitHub PR links.

3. Root scripts:

```json
{
  "scripts": {
    "changeset": "changeset",
    "version-packages": "changeset version",
    "release": "changeset publish --from-pack-dir release-artifacts"
  }
}
```

**Workflow**:

1. Developer runs `pnpm changeset` and describes changes

2. PR includes the changeset file

3. On merge to main, GitHub Action either:

   - Opens a “Version Packages” PR (accumulating changesets)

   - Publishes to npm when that PR is merged

**Assessment**: Changesets is the de facto standard for *multi-package* monorepo
versioning and integrates seamlessly with pnpm and GitHub Actions.
For a repo that publishes a single package, its per-PR ceremony rarely pays off—prefer
the tag-triggered approach below (see the LLM-era note).

**References**:

- [Using Changesets with pnpm](https://pnpm.io/using-changesets)

- [Changesets GitHub repository](https://github.com/changesets/changesets)

- [Frontend Handbook: Changesets](https://infinum.com/handbook/frontend/changesets)

* * *

#### Alternative: Tag-Triggered OIDC Publishing

**Status**: Recommended for single-package repos, viable for monorepos

**Details**:

For simpler release workflows without Changesets, use tag-triggered GitHub Actions with
OIDC trusted publishing.
No NPM_TOKEN needed, no “Version Packages” PR workflow.

**Workflow**:

1. Manually bump version in package.json
2. Update CHANGELOG.md or release-notes.md
3. Commit, tag (e.g., `v1.2.3`), and push
4. GitHub Action publishes automatically on tag push

> **When to prefer this over Changesets (LLM-era note):** For a **single published
> package**, Changesets’ main wins (multi-package coordination and per-PR changelog
> accumulation) mostly evaporate, while its ceremony (a `.changeset/*.md` per PR, a
> bump-type decision per PR, the `changeset version` step, a “Version Packages” PR)
> stays. When releases are cut by an agent/maintainer who assembles notes from clean
> conventional commits at release time (see a release-notes template), tag-triggered
> publishing is simpler and has fewer moving parts: clean commits → bump + `## X.Y.Z`
> CHANGELOG section → tag → auto-publish.
> Single-package CLI repositories often keep a project-local `docs/publishing.md`
> playbook while the GitHub Action triggered by `v*` tags handles building, validation,
> and publication. Keep Changesets when you publish several interdependent packages or
> want contributors to declare intent in each PR.

**One-time setup for a public npm package**

1. If the name is new, sign in to npm with a maintainer account that has 2FA enabled.
   In an empty directory, create a minimal `package.json` with the intended name and a
   separate bootstrap version such as `0.0.0-bootstrap.0`. Using npm 11.15.0 or later
   and Node.js 22.14.0 or later, run
   `npm stage publish --access public --tag bootstrap`. npm registers the name with a
   public `0.0.0-stage` placeholder.
   Leave the bootstrap version unapproved.
   A staged version reserves its version number, so the first product release needs a
   different one.
2. In the package’s trusted publisher settings on npmjs.com, select GitHub Actions.
   Enter the owner, repository, and workflow filename (for example, `release.yml`). If
   you specify an environment, use the same name in the workflow’s publishing job.
   Enable direct publication for a workflow that runs `npm publish` or `pnpm publish`.
3. Create the trust configuration when the release is ready.
   A successful OIDC publish within two days binds it to the repository’s identity.
   If the configuration expires, delete it and create a new one.
   After verifying the first product release, reject the unused bootstrap stage with
   `npm stage reject <stage-id>` and confirm with 2FA.

**Release workflow** (`.github/workflows/release.yml`):

Keep caching disabled (`cache-mode: none`) for every release job, pin every action by
commit SHA (`<40-hex-sha> # vN`), and separate read-only build/validation from
environment-protected publication authority (see
[`release-engineering-rules.md`](./release-engineering-rules.md) and
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md)).

```yaml
name: Release

on:
  push:
    tags: ['v*']

permissions:
  contents: read

concurrency:
  group: release-yml-${{ github.ref }}
  cancel-in-progress: false
  queue: max

cache-mode: none

jobs:
  build-and-validate:
    runs-on: ubuntu-latest
    # Provisional bound: cold-path install, quality gate, build, pack, and tests.
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false

      - run: pnpm install --frozen-lockfile
      - run: pnpm run ci:quality
      - run: pnpm run audit
      - run: pnpm build
      - run: pnpm test

      - name: Pack and validate the release tarball
        shell: bash
        run: |
          mkdir artifacts
          pnpm --filter @scope/package-name pack --pack-destination "$PWD/artifacts"
          files=(artifacts/*.tgz)
          [[ ${#files[@]} -eq 1 && -f "${files[0]}" ]]
          pnpm exec publint "${files[0]}" --strict
          pnpm exec attw "${files[0]}"

      - uses: actions/upload-artifact@<40-hex-sha> # v4
        with:
          name: npm-tarball
          path: artifacts/*.tgz
          if-no-files-found: error

  publish-npm:
    needs: build-and-validate
    runs-on: ubuntu-latest
    environment: npm-release
    timeout-minutes: 10
    permissions:
      contents: read
      id-token: write # Scoped strictly to OIDC trusted publishing
    steps:
      - uses: actions/download-artifact@<40-hex-sha> # v4
        with:
          name: npm-tarball
          path: artifacts

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false
          registry-url: 'https://registry.npmjs.org'

      - name: Publish verified tarball to npm via OIDC
        run: npm publish ./artifacts/*.tgz --provenance --access public --ignore-scripts

  github-release:
    needs: [build-and-validate, publish-npm]
    runs-on: ubuntu-latest
    environment: github-release
    timeout-minutes: 10
    permissions:
      contents: write # Scoped strictly to GitHub Release creation
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          persist-credentials: false

      - name: Create GitHub Release
        uses: softprops/action-gh-release@<40-hex-sha> # v2
        with:
          body_path: release-notes.md
```

*Replace `<40-hex-sha>` placeholders with the reviewed full commit SHA of each action
release; see
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md#minimize-workflow-permissions-and-pin-actions-by-commit-sha).*

For a root-only package, omit `--filter @scope/package-name` in the pack step.
Install `publint@0.3.25` and `@arethetypeswrong/cli@0.18.5` as exact root
devDependencies so `pnpm exec` resolves the validators from the lockfile.
Run a consumer smoke test against the same tarball if the package ships a CLI or
platform-specific entry point.

**Advantages**:

- No NPM_TOKEN secret to manage or rotate
- Provenance attestation included automatically
- Simpler workflow (no Changesets PR dance)
- Works with existing git tag practices

**Disadvantages**:

- Manual version bumps (vs Changesets automation)
- No automated changelog generation
- Requires public GitHub repository

**Assessment**: Ideal for single-package repos or teams comfortable with manual
versioning. For large monorepos with many packages, Changesets provides better
automation.

**References**:

- [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
- [npm stage commands and version reservations](https://docs.npmjs.com/cli/v11/commands/npm-stage/)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
- [GitHub OIDC tokens](https://docs.github.com/actions/deployment/security-hardening-your-deployments/about-security-hardening-with-openid-connect)

* * *

#### Dynamic Git-Based Versioning

**Status**: Recommended for dev builds

**Details**:

While Changesets handles release versioning, development builds benefit from dynamic
git-based version strings.
This provides traceability during development without manual version bumps.

**Format**: `X.Y.Z-dev.N.hash`

| State | Format | Example |
| --- | --- | --- |
| On tag | `X.Y.Z` | `1.2.3` |
| After tag | `X.Y.Z-dev.N.hash` | `1.2.4-dev.12.a1b2c3d` |
| Dirty working dir | `X.Y.Z-dev.N.hash-dirty` | `1.2.4-dev.12.a1b2c3d-dirty` |
| No tags | `X.Y.Z-dev.N.hash` | `0.1.0-dev.42.a1b2c3d` (uses package.json version + total commits) |

**Key design decisions**:

1. **Bump patch for dev versions**: Ensures correct semver sorting—dev versions sort
   *before* the next release, not after the current one

2. **Hash in pre-release, not metadata**: npm strips build metadata (`+hash`), so embed
   the hash in the pre-release identifier (`-dev.N.hash`)

3. **Dirty marker**: Identifies uncommitted changes during development

4. **No git dependency in runtime**: The published package should not depend on git
   being present. Git version detection happens only at build time or in dev scripts.

5. **Single source of truth**: Extract version logic to a shared script that both the
   build config and dev scripts can use.

**Why roll your own?**

No npm package provides build-time git version injection with env var support for dev
mode:

| Package | Issue |
| --- | --- |
| [git-describe](https://github.com/tvdstaaij/node-git-describe) | Last updated 2019, abandoned |
| [version-from-git](https://github.com/compulim/version-from-git) | Modifies package.json, not build-time injection |
| [esbuild-plugin-version-injector](https://github.com/favware/esbuild-plugin-version-injector) | Only injects package.json version, no git info |
| [rollup-plugin-git-version](https://www.npmjs.com/package/rollup-plugin-git-version) | Rollup-only, abandoned (2018) |

The ~60 lines of custom code is dependency-free, bundler-agnostic, and handles all edge
cases (no tags, dirty state, dev mode).
Python’s [setuptools-scm](https://github.com/pypa/setuptools-scm) is the gold standard;
this pattern is “setuptools-scm lite” for Node.js.

**Architecture Overview**:

The versioning system works in three contexts:

| Context | Version Source | Example |
| --- | --- | --- |
| Production build | Build-time injection via `__APP_VERSION__` | `1.2.4-dev.12.a1b2c3d` |
| Dev mode (tsx) | Environment variable `APP_DEV_VERSION` | `1.2.4-dev.12.a1b2c3d` |
| Fallback | package.json version | `0.1.0` |

**File Structure**:

```
packages/my-cli/
├── scripts/
│   ├── git-version.mjs      # Shared git version logic (not distributed)
│   └── git-version.d.mts    # TypeScript declarations
├── src/
│   ├── index.ts             # Library entry with VERSION constant
│   └── cli/
│       └── lib/
│           └── version.ts   # CLI version resolution (no git dependency)
└── tsdown.config.ts         # Imports from scripts/git-version.mjs
```

**Step 1: Shared Git Version Script** (`scripts/git-version.mjs`). Set `tagPrefix` to
the repository’s tag convention.
Independently versioned packages use their own name, including any scope.
A root package or lockstep workspace using `v1.2.3` tags sets `tagPrefix = 'v'`.

```js
/* global process, console */
/**
 * Git-based version detection for build and dev scripts.
 * Format: X.Y.Z-dev.N.hash, based on this package's release tags.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgPath = join(__dirname, '../package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
// Changesets tags each workspace as <name>@<version>. Use 'v' for shared vX.Y.Z tags.
const tagPrefix = `${pkg.name}@`;

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'ignore'],
    cwd: dirname(pkgPath),
  }).trim();
}

function isDirty() {
  try {
    git(['diff', '--quiet']);
    git(['diff', '--cached', '--quiet']);
    return false;
  } catch {
    return true;
  }
}

function parseSemverTag(tag) {
  const version = tag.slice(tagPrefix.length);
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    full: `${match[1]}.${match[2]}.${match[3]}${match[4] ?? ''}`,
  };
}

export function getGitVersion() {
  // Try tag-based version first
  try {
    const tag = git(['describe', '--tags', '--abbrev=0', '--match', `${tagPrefix}[0-9]*`]);
    const parsed = parseSemverTag(tag);
    if (!parsed) {
      throw new Error(`Unrecognized tag format: ${tag}`);
    }
    const commitsSinceTag = parseInt(git(['rev-list', `${tag}..HEAD`, '--count']), 10);
    const hash = git(['rev-parse', '--short=7', 'HEAD']);
    const dirty = isDirty();

    if (commitsSinceTag === 0 && !dirty) {
      return parsed.full;
    }

    const bumpedPatch = parsed.patch + 1;
    const suffix = dirty ? `${hash}-dirty` : hash;
    return `${parsed.major}.${parsed.minor}.${bumpedPatch}-dev.${commitsSinceTag}.${suffix}`;
  } catch {
    // No matching tags - use package.json version with total commit count
    try {
      const totalCommits = parseInt(git(['rev-list', '--count', 'HEAD']), 10);
      const hash = git(['rev-parse', '--short=7', 'HEAD']);
      const dirty = isDirty();
      const suffix = dirty ? `${hash}-dirty` : hash;
      return `${pkg.version}-dev.${totalCommits}.${suffix}`;
    } catch {
      // Not a git repo
      return pkg.version;
    }
  }
}

function isDirectEntry() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  }
}

// When run directly, print version to stdout
if (isDirectEntry()) {
  console.log(getGitVersion());
}
```

**Step 2: TypeScript Declarations** (`scripts/git-version.d.mts`):

```ts
/**
 * Get git-based version string.
 * Format: X.Y.Z-dev.N.hash
 */
export function getGitVersion(): string;
```

**Step 3: Build Config** (`tsdown.config.ts`):

```ts
import { defineConfig } from 'tsdown';
import { getGitVersion } from './scripts/git-version.mjs';

const version = getGitVersion();

export default defineConfig({
  // ...
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
});
```

**Step 4: Library Entry** (`src/index.ts`):

```ts
declare const __APP_VERSION__: string;

export const VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'development';
```

**Step 5: CLI Version Module** (`src/cli/lib/version.ts`):

```ts
/**
 * CLI version detection - no git dependency at runtime
 *
 * Priority:
 * 1. Build-time injected __APP_VERSION__ (production builds)
 * 2. APP_DEV_VERSION env var (dev mode, set by pnpm dev script)
 * 3. package.json version (fallback)
 */
import { createRequire } from 'node:module';
import { VERSION as BUILD_VERSION } from '../../index.js';

function getVersion(): string {
  // 1. Build-time injected version (production)
  if (BUILD_VERSION !== 'development') {
    return BUILD_VERSION;
  }

  // 2. Dev mode env var (set by pnpm dev script)
  if (process.env.APP_DEV_VERSION) {
    return process.env.APP_DEV_VERSION;
  }

  // 3. Fallback to package.json version
  const require = createRequire(import.meta.url);
  const pkg = require('../../../package.json') as { version: string };
  return pkg.version;
}

export const VERSION = getVersion();
```

**Step 6: Dev Script** (`package.json`):

```json
{
  "scripts": {
    "dev": "APP_DEV_VERSION=$(node scripts/git-version.mjs) tsx src/cli/bin.ts"
  }
}
```

**Why This Pattern**:

| Concern | Solution |
| --- | --- |
| No git in runtime | Git logic only in scripts/ (not distributed) |
| Dev mode works | Env var passes version from script to tsx |
| Production works | Build-time injection via define |
| Single source of truth | One implementation in git-version.mjs |
| TypeScript support | Declaration file for type checking |
| Fallback safety | Graceful degradation to package.json |

**Comparison with Python (uv-dynamic-versioning)**:

| Aspect | npm (this approach) | Python (PEP 440) |
| --- | --- | --- |
| Format | `1.2.4-dev.12.a1b2c3d` | `1.2.4.dev12+a1b2c3d` |
| Metadata handling | In pre-release (preserved) | Local version `+` (may be stripped) |
| Sorting | Standard semver | PEP 440 compliant |
| Configuration | Shared script + bundler config | In `pyproject.toml` |

**Assessment**: This pattern provides the best balance of flexibility, maintainability,
and runtime independence.
Dynamic versioning complements Changesets—use Changesets for releases and git-based
versioning for development builds, with zero git dependency in the published package.

* * *

### 8. Testing

#### Vitest

**Status**: Recommended

**Details**:

Vitest is the recommended test runner for pnpm/Node.js monorepos.
It provides Jest-compatible APIs with native TypeScript and ESM support, powered by
Vite’s transformation pipeline.

**Key features**:

- Jest-compatible API (`describe`, `it`, `expect`, `vi.mock`, etc.)

- Native TypeScript and ESM support (no separate ts-jest)

- Watch mode with HMR (re-runs only affected tests)

- Snapshot testing

- Code coverage via v8 provider (built-in)

- Test isolation by default

- Browser Mode (stable in Vitest 4.0) for real browser testing

- Visual regression testing (added in Vitest 4.0)

- **Vitest 5.0 GA (Sep 2026; `5.1.2` stable)** requires Node `>=22.12.0` and Vite
  `>=6.4.0`. `clearMocks` is enabled by default before each test, unawaited async
  assertions fail automatically, reporter output defaults under `.vitest/`, and
  `coverage.all` was removed in v4 (use `coverage.include` and `coverage.exclude`).

- **Monorepo projects (`test.projects`)**: Use `test.projects` in the root
  `vitest.config.ts` (replacing deprecated `vitest.workspace.ts`) to run all workspace
  packages from one root invocation with per-package config inheritance.

**Installation**:

```bash
pnpm add -D vitest @vitest/coverage-v8
```

**Running tests**:

```bash
pnpm vitest                    # Watch mode (default)
pnpm vitest run                # Run once
pnpm vitest --coverage         # With coverage
pnpm vitest --ui               # UI mode
```

**Configuration** (`vitest.config.ts`):

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['**/node_modules/**', '**/dist/**'],
    },
  },
});
```

**Monorepo root `vitest.config.ts` (`test.projects`)**:

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*'],
  },
});
```

**Example test**:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { processData } from '../src/index';

describe('processData', () => {
  it('handles valid input', () => {
    expect(processData({ key: 'value' })).toEqual({ key: 'VALUE' });
  });

  it('throws on invalid input', () => {
    expect(() => processData(null)).toThrow('Invalid input');
  });
});
```

**Comparison with other test runners**:

| Criteria | Vitest | Jest | Node test runner | Bun test |
| --- | --- | --- | --- | --- |
| Speed | Fast | Moderate | Fast | Fastest |
| Setup | Minimal config | Moderate config | Zero-config | Zero-config |
| TypeScript | Native | Via ts-jest | Native / tsx | Native |
| API | Jest-compatible | Jest | Node-native | Jest-compatible |
| Isolation | Isolated by default | Isolated | Isolated | Optional (`--isolate`) |
| Browser Mode | Stable | Limited | None | None |
| Coverage | v8 built-in | Via jest-coverage | Built-in | Built-in |
| IDE support | Excellent | Excellent | Moderate | Basic |

**Assessment**: Vitest 5 is the mature choice for pnpm/Node.js monorepos, offering test
isolation, `test.projects` workspace orchestration, excellent IDE integration, browser
mode for component testing, and full Jest API compatibility.
Use it for all TypeScript monorepo projects.

**References**:

- [Vitest Documentation](https://vitest.dev/)

- [Vitest 4.0 Announcement](https://vitest.dev/blog/vitest-4)

- [Vitest Browser Mode](https://vitest.dev/guide/browser/)

* * *

### 9. CI/CD Configuration

#### GitHub Actions: CI Workflow

**Status**: Recommended

Every CI workflow below enforces the baseline from
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md): workflow-level
`permissions: { contents: read }`, SHA-pinned actions (`<40-hex-sha> # vN`),
`persist-credentials: false`, explicit `timeout-minutes`, PR supersession via
`concurrency` (never cancelling `main` runs), `cache-mode: none`, and `pnpm run audit`.

**`.github/workflows/ci.yml`** (minimal single-job):

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-yml-validation-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || format('run-{0}', github.run_id) }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

cache-mode: none

jobs:
  test:
    runs-on: ubuntu-latest
    # Provisional bound: cold-path install, quality gate, audit, build, and tests.
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false

      - run: pnpm install --frozen-lockfile
      - run: pnpm run ci:quality
      - run: pnpm run audit
      - run: pnpm build
      - run: pnpm publint
      - run: pnpm attw
      - run: pnpm test
```

**Multi-job CI with cross-platform testing** (recommended for CLI tools):

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-yml-validation-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || format('run-{0}', github.run_id) }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

cache-mode: none

jobs:
  quality:
    name: Quality, Audit & Coverage
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false

      - run: pnpm install --frozen-lockfile
      - run: pnpm run ci:quality
      - run: pnpm run audit
      - run: pnpm build
      - run: pnpm publint
      - run: pnpm attw
      - run: pnpm test:coverage

  test:
    name: Test (${{ matrix.os }}, Node ${{ matrix.node }})
    runs-on: ${{ matrix.os }}
    timeout-minutes: 20
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
        node: [24, 26]
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: ${{ matrix.node }}
          package-manager-cache: false

      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - run: pnpm test
```

**Key points**:

- **Node.js 26** is Active LTS (since Oct 2026, EOL `2029-04-30`), and **Node.js 24**
  (“Krypton”) is Maintenance LTS (EOL `2028-04-30`). Test on both LTS lines when
  `engines.node` is `>=24`. Because Node 25+ removed Corepack from the default Node
  distribution, rely on `pnpm/action-setup` rather than `corepack enable`.

- Pin every GitHub Action to its full 40-character commit SHA (`<40-hex-sha> # vN`),
  never a mutable `@vN` tag, and set `persist-credentials: false` on every
  `actions/checkout` step.

- `pnpm/action-setup` v6 reads the version from `packageManager` in root `package.json`
  when `version:` is omitted.
  Its pnpm-store cache is opt-in.

- These examples disable GitHub Actions caching (`cache-mode: none`). For
  validation-only dependency caches with trusted default-branch saves, follow the
  [cache pattern in `ci-and-gates-rules`](ci-and-gates-rules.md#make-caches-performance-only).

- `--frozen-lockfile` ensures CI uses exact versions from lockfile, and `pnpm run audit`
  verifies advisories and package signatures (`pnpm audit signatures`).

- For CLI tools, cross-platform testing catches platform-specific issues (path
  separators, file permissions, line endings)

- Separating quality/audit/coverage from tests enables parallel execution and clearer
  failure diagnosis

**References**:

- [pnpm action-setup](https://github.com/pnpm/action-setup)

- [pnpm Continuous Integration](https://pnpm.io/continuous-integration)

* * *

#### GitHub Actions: Release Workflow (Changesets)

**Status**: Recommended for multi-package monorepos

**`.github/workflows/release.yml`**:

Keep caching disabled (`cache-mode: none`) for every release job, separate read-only
validation from the environment-protected publish job, omit `version:` on
`pnpm/action-setup` so it honors pnpm 11 from `packageManager`, and prefer OIDC trusted
publishing for public npm releases.
Install `publint@0.3.25` and `@arethetypeswrong/cli@0.18.5` as exact root
devDependencies. This example pairs `@changesets/cli@3.1.0` with
[changesets/action v2.1.2](https://github.com/changesets/action/blob/v2.1.2/action.yml).
The same two-job workflow applies to
[Bun with its pack and publish commands](bun-monorepo-patterns.md#github-actions-release-workflow-changesets).
See [release engineering rules](release-engineering-rules.md).

```yaml
name: Release

on:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: release-changesets-main
  cancel-in-progress: false
  queue: max

cache-mode: none

jobs:
  validate:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false

      - run: pnpm install --frozen-lockfile
      - run: pnpm run ci:quality
      - run: pnpm run audit
      - run: pnpm build
      - run: pnpm test

      - name: Pack and validate release candidates
        shell: bash
        run: |
          pnpm exec changeset pack --out-dir release-artifacts
          shopt -s nullglob
          for tarball in release-artifacts/packages/*.tgz; do
            pnpm exec publint "$tarball" --strict
            pnpm exec attw "$tarball"
          done

      - uses: actions/upload-artifact@<40-hex-sha> # v4
        with:
          name: release-artifacts
          path: release-artifacts/
          if-no-files-found: error

  release:
    needs: validate
    runs-on: ubuntu-latest
    environment: npm-release
    timeout-minutes: 15
    permissions:
      contents: write
      pull-requests: write
      id-token: write # OIDC trusted publishing (preferred over stored NPM_TOKEN)
    steps:
      - uses: actions/checkout@<40-hex-sha> # v6
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: pnpm/action-setup@<40-hex-sha> # v6

      - uses: actions/setup-node@<40-hex-sha> # v6
        with:
          node-version: 24
          package-manager-cache: false
          registry-url: 'https://registry.npmjs.org'

      - run: pnpm install --frozen-lockfile --ignore-scripts

      - uses: actions/download-artifact@<40-hex-sha> # v4
        with:
          name: release-artifacts
          path: release-artifacts

      - name: Create Release PR or Publish
        uses: changesets/action@ae32849d5ba541f9ae29e40e22a623bc13562f51 # v2.1.2
        with:
          version-script: pnpm run version-packages
          publish-script: pnpm run release
        env:
          PNPM_CONFIG_PROVENANCE: 'true'
```

Add `/release-artifacts/` to the root `.gitignore` so the action commits only version
changes to its PR. `changeset pack` writes `publish-plan.json` even when there are no
packages to publish.
The protected job runs `changeset publish --from-pack-dir release-artifacts`, which
reads that plan and its tarballs.
The CLI reports tag events to the action through `CHANGESETS_OUTPUT`. On a failed
publish, retain the original artifact for the retry.

**Repository settings required**:

- Enable **Allow GitHub Actions to create and approve pull requests** so the action can
  open the version PR.
- Create a protected `npm-release` environment in Settings → Environments (restricted to
  `main`, with required reviewers if desired) and register GitHub Actions as the trusted
  publisher on npmjs.com for each published package.
- Prefer OIDC trusted publishing over stored `NPM_TOKEN` secrets.
  If publishing to a private registry that does not yet support OIDC, scope the token to
  the `npm-release` environment only and rotate it regularly.
- Keep Settings → Actions → General → Workflow permissions at **Read repository contents
  and packages permissions** (the job-scoped `permissions:` block grants write authority
  only to the `release` job).

**References**:

- [Changesets GitHub Action](https://github.com/changesets/action)

- [Using Changesets with pnpm](https://pnpm.io/using-changesets)

* * *

### 10. Code Formatting

#### Prettier

**Status**: Essential

**Details**:

Prettier provides consistent code formatting across the project.
Configure it once and let it handle all formatting decisions automatically.

**Installation**:

```bash
pnpm add -Dw prettier eslint-config-prettier
```

**`.prettierrc`**:

```json
{
  "$schema": "https://json.schemastore.org/prettierrc",
  "printWidth": 100,
  "singleQuote": true,
  "trailingComma": "all",
  "semi": true,
  "arrowParens": "always",
  "tabWidth": 2,
  "useTabs": false
}
```

**`.prettierignore`**:

```
dist
node_modules
pnpm-lock.yaml
*.min.js
*.min.css
coverage
```

**Key configuration choices**:

| Option | Recommended | Rationale |
| --- | --- | --- |
| `printWidth` | 100 | Wider than default 80; fits modern screens |
| `singleQuote` | true | Common in JS ecosystem, less visual noise |
| `trailingComma` | “all” | Cleaner diffs, easier reordering |
| `semi` | true | Explicit; avoids ASI edge cases |

**Assessment**: Prettier eliminates formatting debates and ensures consistency.
Use `eslint-config-prettier` to disable ESLint rules that conflict with Prettier, but
place it before your explicit project rules, not last: it also disables floor rules like
`curly` (see Appendix C and `typescript-lint-format-rules`).

**References**:

- [Prettier Documentation](https://prettier.io/docs/)

- [eslint-config-prettier](https://github.com/prettier/eslint-config-prettier)

* * *

#### Markdown Formatting with flowmark

**Status**: Optional

**Details**:

For markdown files, [flowmark](https://github.com/jlevy/flowmark) provides semantic
line-breaking (reflowing) that creates cleaner git diffs than traditional hard-wrap
formatters.

**Key differences from Prettier**:

- Prettier doesn’t format markdown by default (prose-wrap: preserve)
- flowmark breaks lines at semantic boundaries (after sentences, list items)
- Result: Git diffs show actual content changes, not just rewrapping

**Installation**: Install a pinned local `flowmark` / `flowmark-rs` binary (or invoke a
pinned version via
`uvx --isolated --exclude-newer "14 days" flowmark-rs@<pinned-version>`). Never use
unpinned `uvx flowmark@latest` in hooks or CI (see
[`supply-chain-hardening.md`](./supply-chain-hardening.md)).

**Configuration**:

Add to `.prettierignore` to prevent Prettier from touching markdown:

```
*.md
```

**Exclusions vs.
`{staged_files}` (important)**: `flowmark-rs` resolves `.flowmarkignore`
relative to its target argument.
Passing `{staged_files}` bypasses `.flowmarkignore` and can corrupt generated docs or
fixtures. Pick **one** exclusion mechanism and match the run target to it (see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#hooks-and-gates-reference)):

- **Option A (`.flowmarkignore` + whole-tree run)**: Keep `.flowmarkignore` at the repo
  root (listing `node_modules/`, `dist/`, `coverage/`, `.changeset/`, `template/`, and
  any generated directories) and run `flowmark --auto .` with `glob: '*.md'` as the
  trigger.
- **Option B (Lefthook v2 `exclude:` glob list + `{staged_files}`)**: List excluded
  globs directly in `lefthook.yml` and pass `{staged_files}`:

```yaml
pre-commit:
  parallel: false
  commands:
    format-md:
      glob: '*.md'
      exclude:
        - CLAUDE.md
        - AGENTS.md
        - template/**
      run: flowmark --auto {staged_files}
      stage_fixed: true
      priority: 2
```

**CI enforcement**: Always include a verify-only Markdown check
(`flowmark --auto --check`) in `format:check` / `ci:quality` so `--no-verify` commits
cannot introduce Markdown drift (see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#the-floor)).

**Assessment**: Useful for projects with extensive markdown documentation.
The cleaner diffs make reviews easier.

**References**:

- [flowmark on GitHub](https://github.com/jlevy/flowmark)
- [uv installation](https://docs.astral.sh/uv/)

* * *

#### Format Scripts Pattern

**Status**: Recommended

**Details**:

Structure format and lint scripts to support separate local auto-fix and CI verify-only
modes, wired into one shared `ci:quality` handoff gate (see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md) and
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md)).

**Root `package.json` scripts**:

```json
{
  "scripts": {
    "format": "prettier --write --log-level warn . && pnpm format:md",
    "format:check": "prettier --check --log-level warn . && pnpm format:md:check",
    "format:md": "flowmark --auto .",
    "format:md:check": "flowmark --auto --check .",
    "lint": "eslint . --fix && pnpm typecheck && eslint . --max-warnings 0",
    "lint:check": "pnpm typecheck && eslint . --max-warnings 0",
    "typecheck": "pnpm -r typecheck",
    "ci:quality": "pnpm format:check && pnpm lint:check",
    "build": "pnpm -r build"
  }
}
```

**Script purposes**:

| Script | Purpose | When to use |
| --- | --- | --- |
| `format` | Auto-format code and Markdown (quiet for unchanged) | Local development |
| `format:check` | Verify code and Markdown formatting (read-only) | Pre-push, CI |
| `lint` | Lint with auto-fix, then verify zero warnings | Local development |
| `lint:check` | Typecheck and lint without fix, zero warnings | Pre-push, CI |
| `ci:quality` | Full verify-only quality gate (`format:check` + `lint:check`) | Pre-push, CI |
| `build` | Pure workspace compilation (`pnpm -r build`, never mutates files) | Local builds, CI, releases |

**Key insight**: Keep `"build": "pnpm -r build"` pure—never invoke `pnpm format` inside
`build`. A mutating build script silently dirties working trees during CI, release, or
test runs and hides formatting drift behind auto-fixes.
Run `pnpm run ci:quality` separately to verify formatting, lint, and types.

**Key insight**: The `lint` script runs ESLint twice: first with `--fix` to auto-fix
issues, then again with `--max-warnings 0` to catch any unfixable warnings.
This ensures auto-fix doesn’t mask problems that require manual attention.

**Key insight**: Using `--log-level warn` with Prettier suppresses the verbose output
that lists every unchanged file.
This keeps output clean—only files that were actually changed (or have issues in check
mode) are shown.

**Assessment**: Separating `--fix` variants (for local use) from verify-only `--check`
variants and keeping `build` pure provides the best developer experience while ensuring
CI catches every form of drift.

* * *

### 11. Git Hooks and Local Validation

#### Lefthook

**Status**: Recommended

**Details**:

Lefthook is a fast, cross-platform Git hooks manager written in Go.
For the full cross-project hook and gate contract, see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#hooks-and-gates-reference)
and
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md#use-hooks-for-local-feedback-not-as-ci-authority).

**Why Lefthook over Husky + lint-staged**:

| Aspect | Lefthook | Husky + lint-staged |
| --- | --- | --- |
| Runtime | Go binary (fast) | Node.js (slower startup) |
| Configuration | Single YAML file | Multiple config files |
| Ordering | Deterministic (`parallel: false` + `priority`) | Requires configuration |
| Staged files | Native support | Via lint-staged |
| Monorepo support | Excellent (`root:` option) | Requires workarounds |

**Installation**:

```bash
pnpm add -Dw lefthook
pnpm exec lefthook install
```

**References**:

- [Lefthook Documentation](https://github.com/evilmartians/lefthook)

- [Lefthook vs Husky](https://evilmartians.com/chronicles/lefthook-knock-your-teams-code-back-into-shape)

* * *

#### Pre-commit Hooks Strategy

**Status**: Recommended

**Details**:

Pre-commit hooks should be **fast** (target: 2–5 seconds), operate on staged files,
invoke **only pinned local binaries** (`pnpm exec`, never `npx` or `pnpm dlx`), and run
**sequentially** (`parallel: false`) whenever `stage_fixed: true` is used.

**Why `parallel: false` is required**: Concurrent `stage_fixed: true` jobs each invoke
`git add` and race on `.git/index.lock`. Moreover, Lefthook honors `priority` only when
`parallel: false` (or `piped: true`)—a `parallel: true` block silently ignores
`priority`.

**Example `lefthook.yml` (pre-commit)**:

```yaml
pre-commit:
  parallel: false # Required: stage_fixed jobs race on .git/index.lock if parallel, and priority requires parallel: false

  commands:
    # Auto-format staged code/config files (~500ms)
    format:
      glob: '*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,json,yaml,yml,css}'
      run: pnpm exec prettier --write --log-level warn {staged_files}
      stage_fixed: true
      priority: 1

    # Auto-format Markdown (using .flowmarkignore + whole-tree run, or exclude: + {staged_files})
    format-md:
      glob: '*.md'
      run: flowmark --auto .
      stage_fixed: true
      priority: 2

    # Lint staged JS/TS files with auto-fix and caching (~1s first, ~200ms cached)
    lint:
      glob: '*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'
      run: >
        pnpm exec eslint
        --cache
        --cache-location node_modules/.cache/eslint
        --fix {staged_files}
      stage_fixed: true
      priority: 3

    # Typecheck workspace packages
    typecheck:
      glob: '*.{ts,tsx,mts,cts}'
      run: pnpm -r typecheck
      priority: 4
```

**Monorepo considerations**: Use `root:` to scope commands to specific packages when
desired:

```yaml
commands:
  lint:
    root: 'packages/core/'
    glob: '*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'
    run: pnpm exec eslint --fix {staged_files}
    stage_fixed: true
```

**Assessment**: Sequential, pinned pre-commit hooks catch issues early without
`.git/index.lock` races or unpinned network downloads.

* * *

#### Pre-push Hooks Strategy

**Status**: Recommended

**Details**:

Pre-push hooks run the **full verify-only quality gate** (`ci:quality`) and the test
suite, matching CI. Keep `lefthook.yml` thin—never embed large bash scripts in YAML (see
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md#keep-shell-at-the-invocation-boundary)).

**Scrubbing `GIT_DIR` in hooks**: Git exports `GIT_DIR` and related variables into hook
environments (always when pushing from a linked worktree).
Any test or script that spawns `git` will target the real repository unless those
variables are scrubbed first (see
[`ci-and-gates-rules.md`](./ci-and-gates-rules.md#scrub-ambient-state-before-gates-spawn-subprocesses)).

**Example `lefthook.yml` (pre-push)**:

```yaml
pre-push:
  parallel: false
  commands:
    quality:
      run: node scripts/scrub-git-env.mjs pnpm run ci:quality
      priority: 1
    test:
      run: node scripts/scrub-git-env.mjs pnpm test
      priority: 2
```

If you want commit-hash test caching or conditional builds (`build-if-needed.mjs`), put
that logic in a checked-in, unit-tested Node script invoked from the hook rather than in
inline shell inside `lefthook.yml`. Document `git push --no-verify` only as an emergency
escape hatch—CI repeats every check unconditionally.

* * *

#### CI vs Local Hook Relationship

**Status**: Best Practice

**Details**:

Local hooks and CI complement each other, with pre-push and CI running the identical
verify-only quality gate:

| Check | Pre-commit | Pre-push | CI |
| --- | --- | --- | --- |
| Format (Prettier + flowmark) | ✅ Auto-fix | ✅ Verify (`ci:quality`) | ✅ Verify (`ci:quality`) |
| Lint | ✅ Auto-fix | ✅ Verify (`ci:quality`) | ✅ Verify (`ci:quality`) |
| Typecheck | ✅ Workspace check | ✅ Full (`ci:quality`) | ✅ Full (`ci:quality`) |
| Unit & integration tests | — | ✅ Full (`pnpm test`) | ✅ Full (`pnpm test`) |
| Dependency audit | — | — | ✅ `pnpm run audit` |
| Build + `publint` + `attw` | — | — | ✅ Full |

**Key insight**: Pre-commit hooks auto-fix staged files; pre-push and CI run the
identical verify-only gate.
Never skip CI because hooks passed—hooks can be bypassed with `--no-verify`.

**Root `package.json` integration**:

```json
{
  "scripts": {
    "prepare": "lefthook install"
  },
  "devDependencies": {
    "lefthook": "^2.3.2"
  }
}
```

**References**:

- [Lefthook Configuration](https://github.com/evilmartians/lefthook/blob/master/docs/configuration.md)

- [`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md)

- [`ci-and-gates-rules.md`](./ci-and-gates-rules.md)

* * *

### 12. Dependency Upgrade Management

#### npm-check-updates (ncu)

**Status**: Recommended

**Details**:

npm-check-updates (`ncu`) provides a safe, structured approach to keeping dependencies
current. It supports upgrade targets that let you control how aggressively to upgrade,
making it easy to separate low-risk minor/patch updates from potentially breaking major
updates.

**Installation**:

```bash
pnpm add -Dw npm-check-updates
```

**Key flags**:

| Flag | Description |
| --- | --- |
| `--cooldown <days>` | **Refuse versions younger than N days. Use `--cooldown 14` for the 14-day package-age rule (see [Supply-Chain Mitigation](#supply-chain-mitigation)).** |
| `--target minor` | Only upgrade to latest minor/patch (safe) |
| `--target patch` | Only upgrade to latest patch (safest) |
| `--target latest` | Upgrade to latest version (includes major) |
| `--format group` | Group output by update type (major/minor/patch) |
| `--interactive` | Select which packages to upgrade |
| `-u` | Update package.json (otherwise just reports) |
| `--errorLevel 2` | Exit non-zero when eligible updates are available (do **not** use to gate fresh packages in CI—`--cooldown 14` excludes fresh versions; inspect `pnpm-lock.yaml` instead) |

**v22+ / v23 breaking changes** (versus v19):

- Pure ESM. Named imports only: `import { run } from 'npm-check-updates'`. Default
  exports no longer work.
- Config files: `.ncurc.js` with `module.exports` no longer works in `"type": "module"`
  projects. Use `.ncurc.cjs`.
- Node.js requirement (v23.1.1): `^22.22.2 || ^24.15.0 || >=26.0.0`.

**Upgrade Targets Explained**:

- **patch**: Only upgrade `1.0.0` → `1.0.x` (bug fixes only)

- **minor**: Upgrade `1.0.0` → `1.x.x` (new features, backwards compatible)

- **latest**: Upgrade to latest published version (may include breaking changes)

- **newest**: Upgrade to newest version, even if not latest (e.g., prereleases)

- **greatest**: Upgrade to greatest version number

**Assessment**: Using upgrade targets separates routine maintenance (minor/patch) from
potentially breaking changes (major), enabling a safer, more frequent upgrade cadence.

**References**:

- [npm-check-updates documentation](https://www.npmjs.com/package/npm-check-updates)

- [ncu GitHub repository](https://github.com/raineorshine/npm-check-updates)

* * *

#### Upgrade Scripts Pattern

**Status**: Recommended

**Details**:

Add structured upgrade scripts to your root `package.json` that encode your upgrade
workflow. This makes upgrades consistent and discoverable.

**Root `package.json` scripts** (with `--cooldown 14` baked in per the 14-day rule):

```json
{
  "scripts": {
    "upgrade:check": "ncu --cooldown 14 --format group",
    "upgrade": "ncu --cooldown 14 --target minor -u && pnpm install && pnpm test",
    "upgrade:patch": "ncu --cooldown 14 --target patch -u && pnpm install && pnpm test",
    "upgrade:major": "ncu --cooldown 14 --target latest --interactive --format group"
  }
}
```

**Script descriptions**:

| Script | Purpose |
| --- | --- |
| `upgrade:check` | Show available updates grouped by type (no changes) |
| `upgrade` | Safe upgrade: minor+patch versions, install, and test |
| `upgrade:patch` | Conservative upgrade: patch versions only |
| `upgrade:major` | Interactive selection for major version changes |

**Workflow**:

1. **Check for updates**: `pnpm upgrade:check`—see what’s available without changing
   anything

2. **Safe upgrade**: `pnpm upgrade`—upgrade minor/patch versions and run tests to verify
   nothing breaks

3. **Major upgrades**: `pnpm upgrade:major`—interactively review major version bumps,
   select which to apply, then test and review changelogs

**Key insight**: Running tests after `upgrade` catches regressions immediately.
If tests fail, you can `git checkout package.json pnpm-lock.yaml && pnpm install` to
rollback before investigating.

**Assessment**: This pattern enables frequent, low-risk dependency updates while
maintaining control over potentially breaking changes.

* * *

#### Monorepo Considerations

**Status**: Best Practice

**Details**:

In a pnpm monorepo, run `ncu` from the workspace root with `--cooldown 14` to update all
packages consistently while honoring the 14-day package-age rule:

```bash
# Check all workspace packages
pnpm exec ncu --cooldown 14 --format group -ws

# Upgrade minor versions in all packages
pnpm exec ncu --cooldown 14 --target minor -u -ws && pnpm install && pnpm test
```

For selective package updates:

```bash
# Upgrade specific packages only
pnpm exec ncu --cooldown 14 --filter "@scope/*" --target minor -u

# Upgrade everything except a held package
pnpm exec ncu --cooldown 14 --reject "react,react-dom" --target minor -u
```

**Handling peer dependency conflicts**:

Some packages may have strict peer dependency requirements that conflict during
upgrades. Resolve them cleanly (never bypass checks with `npm --legacy-peer-deps` or
`pnpm install --force`):

1. **Pin conflicting transitive versions in `pnpm-workspace.yaml`**: In pnpm 11,
   dependency overrides live at the top level of `pnpm-workspace.yaml` (not
   `pnpm.overrides` in `package.json`, which pnpm 11 ignores):

   ```yaml
   # pnpm-workspace.yaml
   overrides:
     some-transitive-dep: ^2.0.0
   ```

2. **Staged upgrades**: Upgrade coupled packages (for example `eslint`, `@eslint/js`,
   and `typescript-eslint`) together in one commit.

**References**:

- [pnpm overrides documentation](https://pnpm.io/settings#overrides)

* * *

### 13. CLI Development Workflow

#### Running CLI from Source

**Status**: Strongly Recommended

**Details**:

During development, CLI commands should run directly from TypeScript source rather than
requiring a build step.
This ensures developers always work with the current code and eliminates the common
frustration of debugging stale builds.

**The dual-script pattern**:

```json
{
  "scripts": {
    "cli-name": "tsx packages/package-name/src/cli/bin.ts",
    "cli-name:bin": "node packages/package-name/dist/bin.mjs"
  }
}
```

| Script | Purpose | When to use |
| --- | --- | --- |
| `cli-name` | Runs source via tsx | Development—always current, no build needed |
| `cli-name:bin` | Runs built binary | Pre-release verification of published output |

**Why this matters**:

1. **No stale builds**: Developers never accidentally run old code while debugging

2. **Faster iteration**: No build step between code changes and testing

3. **Reduced confusion**: “Did I forget to build?”
   is never the answer

4. **Still verifiable**: The `:bin` variant ensures the production build works correctly

* * *

#### tsx vs vite-node vs ts-node

**Status**: tsx Recommended

**Details**:

For running TypeScript CLI commands directly, **tsx** is the recommended choice:

| Aspect | tsx | vite-node | ts-node |
| --- | --- | --- | --- |
| **Speed** | 5-10x faster than ts-node | Fast (esbuild) | Slow |
| **Startup time** | Single-digit milliseconds | Fast | Noticeable delay |
| **Configuration** | Zero-config | Requires Vite familiarity | Often needs config |
| **Use case** | CLI and scripts | Vite ecosystem projects | Legacy projects |
| **Maintenance** | Active | Active | Active but slower |

**When to choose each**:

- **tsx**: Default choice for CLI development, scripts, and simple TypeScript execution

- **vite-node**: When you need Vite’s plugin ecosystem (e.g., CSS imports, asset
  handling)

- **ts-node**: Only for legacy projects already using it

**Example implementation**:

```json
{
  "scripts": {
    "my-cli": "tsx packages/my-cli/src/cli/bin.ts",
    "my-cli:bin": "node packages/my-cli/dist/bin.mjs"
  },
  "devDependencies": {
    "tsx": "^4.23.15"
  }
}
```

**Assessment**: tsx provides the best developer experience for CLI development.
It uses esbuild for near-instant compilation while maintaining compatibility with all
modern TypeScript features.
Reserve vite-node for projects that specifically need Vite’s transformation pipeline.

**References**:

- [tsx documentation](https://tsx.is/)

- [TSX vs ts-node comparison](https://betterstack.com/community/guides/scaling-nodejs/tsx-vs-ts-node/)

- [ts-runtime-comparison benchmarks](https://github.com/privatenumber/ts-runtime-comparison)

* * *

#### CJS Bootstrap for Compile Cache

**Status**: Recommended for CLI tools

**Details**:

Node.js 22.8.0+ supports `module.enableCompileCache()`, which caches compiled bytecode
on disk for faster subsequent runs.
However, this must be called **before** any ESM modules are loaded—ESM static imports
are resolved before module code runs, so calling it in an ESM file is “too late.”

The solution is a **CJS bootstrap**: a tiny CommonJS entry point that enables compile
cache, then dynamically imports the real ESM CLI binary.

**`src/cli/bin-bootstrap.cjs`**:

```js
'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

// Enable compile cache BEFORE loading any ESM modules.
// Available in Node 22.8.0+, gracefully ignored in older versions.
try {
  const mod = require('node:module');
  if (typeof mod.enableCompileCache === 'function') {
    mod.enableCompileCache();
  }
} catch {
  // Silently ignore - caching is an optimization, not required.
}

// Load the bundled CLI binary (ESM) and surface startup failures cleanly.
const binPath = path.join(__dirname, 'bin.mjs');
import(pathToFileURL(binPath).href).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

**`package.json` bin field**:

```json
{
  "bin": {
    "cli-name": "./dist/bin-bootstrap.cjs"
  }
}
```

**Why this matters**: On repeated invocations (common for CLI tools), compile cache
reduces startup time significantly—Node.js skips re-parsing and re-compiling JavaScript
that hasn’t changed.

**Assessment**: Essential optimization for any CLI tool that targets Node.js 22+. The
CJS bootstrap adds minimal complexity (one small file) for meaningful startup
improvement.

* * *

#### Dependency Bundling for CLI Startup

**Status**: Recommended for CLI tools

**Details**:

CLI tools benefit from bundling their runtime dependencies directly into the binary
instead of resolving them from `node_modules` at runtime.
tsdown’s `deps.alwaysBundle` option enables this (replacing the deprecated `noExternal`
and `inlineOnly` options).

**tsdown config for bundled CLI**:

```typescript
{
  entry: { bin: 'src/cli/bin.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  dts: false,
  banner: { js: '#!/usr/bin/env node' },
  deps: {
    alwaysBundle: [
      'yaml',
      'commander',
      'picocolors',
      'zod',
      // ... all runtime deps
    ],
    // Acknowledge intentional bundling (suppresses tsdown's bundled-dep hint)
    onlyBundle: false,
  },
}
```

**Trade-offs**:

| Aspect | Bundled | Unbundled |
| --- | --- | --- |
| Startup time | Faster (no resolution) | Slower (resolves deps) |
| Binary size | Larger (~1MB+ typical) | Smaller |
| Deduplication | No (each package bundles its own) | Yes (shared node\_modules) |
| Use case | CLI tools, serverless | Libraries |

**Assessment**: Bundling is the right choice for CLI tools where startup time matters.
Libraries should NOT bundle dependencies (consumers may need to deduplicate).

* * *

#### Multi-Config tsdown (Array Pattern)

**Status**: Recommended for CLI/library hybrid packages

**Details**:

When a package serves as both a library and a CLI tool, use `defineConfig([...])` with
separate configurations for each output type.
With `platform: 'node'`, `fixedExtension` defaults to `true`, emitting `.mjs`/`.d.mts`
for ESM and `.cjs` for CJS (matching `bin-bootstrap.cjs` loading `./bin.mjs`):

```typescript
import { defineConfig } from 'tsdown';

const commonOptions = {
  format: ['esm'] as 'esm'[],
  platform: 'node' as const,
  target: 'node24' as const,
  sourcemap: true,
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
};

export default defineConfig([
  // Library entry points (ESM .mjs + .d.mts, unbundled deps)
  {
    ...commonOptions,
    entry: {
      index: 'src/index.ts',
      cli: 'src/cli/cli.ts',
    },
    dts: true,
    clean: true,
  },
  // CLI binary (ESM .mjs, no .d.mts, bundled deps for fast startup)
  {
    ...commonOptions,
    entry: { bin: 'src/cli/bin.ts' },
    dts: false,
    banner: { js: '#!/usr/bin/env node' },
    clean: false,
    deps: {
      alwaysBundle: ['yaml', 'commander', 'picocolors', 'zod'],
      onlyBundle: false,
    },
  },
  // CJS bootstrap (enables compile cache before ESM loads)
  {
    format: ['cjs'] as 'cjs'[],
    platform: 'node' as const,
    target: 'node24' as const,
    sourcemap: true,
    dts: false,
    entry: { 'bin-bootstrap': 'src/cli/bin-bootstrap.cjs' },
    banner: { js: '#!/usr/bin/env node' },
    clean: false,
  },
]);
```

**Key patterns**:

1. **`commonOptions` object**: Avoids duplication across configs
2. **`clean: true` only on first config**: Prevents later configs from deleting earlier
   output
3. **Separate DTS generation (`dts: false` on CLI entries)**: Only library entry points
   emit `.d.mts` files, and `banner: { js: '#!/usr/bin/env node' }` scopes the shebang
   to JS chunks
4. **Different `deps.alwaysBundle` per config**: Bundle deps for CLI, leave unbundled
   for library

**Assessment**: This pattern provides optimal output for each use case without
compromise.

* * *

#### Conditional Build Script

**Status**: Recommended

**Details**:

Pre-push hooks should avoid unnecessary rebuilds.
A `build-if-needed` script checks whether the build output is up-to-date before running
the full build:

```json
{
  "scripts": {
    "build:check": "node packages/my-cli/scripts/build-if-needed.mjs"
  }
}
```

The script compares modification times of `src/` files against `dist/` output and only
triggers a build if source is newer.
This makes pre-push hooks near-instant when the build is already current.

* * *

### 14. Private Package Distribution

#### Option A: GitHub Packages (Recommended)

**Status**: Recommended for teams

**Details**:

GitHub Packages provides a private npm registry with standard npm semantics.

**Requirements**:

- Package must be scoped (`@org/package-name`)

- Repository name should match organization/scope

**Publisher `.npmrc`**:

```ini
@your-org:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

**Consumer `.npmrc`**:

```ini
@your-org:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

**Install command**: `pnpm add @your-org/package-name`

**Assessment**: Lowest-friction option for teams.
Works exactly like npm but private.
No build-on-install quirks.

**References**:

- [GitHub npm registry documentation](https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)

- [Publish NPM Package to GitHub Packages Registry](https://www.neteye-blog.com/2024/09/publish-npm-package-to-github-packages-registry-with-github-actions/)

* * *

#### Option B: Direct GitHub Install (pnpm)

**Status**: Viable for development

**Details**:

pnpm v9+ supports installing from a monorepo subdirectory:

```bash
pnpm add github:org/repo#path:packages/package-name
```

**Caveats**:

- Requires the package to be pre-built (dist must exist) OR lifecycle scripts must build
  it

- Less reliable than registry-based installs

- Version pinning is less precise

**Assessment**: Good for rapid development and testing.
Use GitHub Packages or npm for production.

**References**:

- [pnpm discussion: Add dependency from git monorepo](https://github.com/orgs/pnpm/discussions/8194)

* * *

#### Option C: Local Linking

**Status**: Best for development

**Details**:

For active development across repositories:

```bash
# In consumer project
pnpm add ../path-to-monorepo/packages/package-name
```

Or use `pnpm link`:

```bash
# In package directory
pnpm link --global

# In consumer project
pnpm link --global @scope/package-name
```

**Assessment**: Essential for local development iteration.
Not suitable for distribution.

* * *

#### Bun Compatibility Note

**Status**: Limited

**Details**:

Bun supports GitHub dependencies but has limited support for monorepo subdirectory
installs. For Bun consumers, GitHub Packages or npm publishing provides the smoothest
experience.

**References**:

- [Bun: Add a Git dependency](https://bun.sh/docs/guides/install/add-git)

- [Bun issue: Support installing Git dependency from subdirectory](https://github.com/oven-sh/bun/issues/15506)

* * *

### 15. Library/CLI Hybrid Packages

#### Node-Free Core Pattern

**Status**: Recommended

**Details**:

When building a package that functions as both a library and a CLI tool, **isolate all
Node.js dependencies to CLI-only code**. This allows the core library to be used in
non-Node environments (browsers, edge runtimes, Cloudflare Workers, Convex, etc.).

Node.js-specific imports like `node:path`, `node:fs`, or `node:module` will cause
bundler errors or runtime failures in non-Node environments.
Even if only the CLI uses these imports, if they’re in shared code, the entire library
becomes Node-dependent.

**Directory Structure for Isolation**:

Keep CLI code in a dedicated subdirectory:

```
src/
├── index.ts           # Library entry point (NO node: imports)
├── settings.ts        # Configuration constants (NO node: imports)
├── engine/            # Core library code (NO node: imports)
├── cli/               # CLI-only code (node: imports OK here)
│   ├── cli.ts         # CLI entry point
│   ├── commands/      # Command implementations
│   └── lib/           # CLI utilities (path resolution, etc.)
└── integrations/      # Optional integrations (NO node: imports)
```

**Assessment**: This pattern is essential for libraries targeting multiple runtimes.
The directory structure creates clear boundaries that are easy to enforce with automated
tests.

* * *

#### Pattern: Move Node.js Utilities to CLI

**Status**: Recommended

**Details**:

Configuration constants belong in node-free files; functions that use Node.js APIs
belong in CLI-specific code:

```ts
// BAD: Node.js import in shared settings
// src/settings.ts
import { resolve } from 'node:path';

export const DEFAULT_OUTPUT_DIR = './output';

export function getOutputDir(override?: string): string {
  return resolve(process.cwd(), override ?? DEFAULT_OUTPUT_DIR);
}

// GOOD: Constant in settings, function in CLI
// src/settings.ts (node-free)
export const DEFAULT_OUTPUT_DIR = './output';

// src/cli/lib/paths.ts (node: imports OK)
import { resolve } from 'node:path';
import { DEFAULT_OUTPUT_DIR } from '../../settings.js';

export { DEFAULT_OUTPUT_DIR }; // Re-export for CLI convenience

export function getOutputDir(override?: string): string {
  return resolve(process.cwd(), override ?? DEFAULT_OUTPUT_DIR);
}
```

**Assessment**: This pattern keeps the core library portable while providing full
Node.js functionality in CLI contexts.

* * *

#### Pattern: Build-Time Constants

**Status**: Recommended

**Details**:

For values that need Node.js at build time (like reading `package.json`), use bundler
`define` options to inject them as compile-time constants:

```ts
// tsdown.config.ts / esbuild / rollup config
import pkg from './package.json' with { type: 'json' };

export default {
  define: {
    __VERSION__: JSON.stringify(pkg.version),
  },
};

// src/index.ts (node-free)
declare const __VERSION__: string;

export const VERSION: string = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'development';
```

**Assessment**: Build-time injection eliminates runtime Node.js dependencies for values
that are constant at build time.
This is cleaner than dynamic requires or filesystem reads.

* * *

#### Guard Tests for Node-Free Core

**Status**: Strongly Recommended

**Details**:

Add automated tests to prevent Node.js dependency leaks:

```ts
// tests/node-free-core.test.ts
import { readFileSync, readdirSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = 'src';
const NODE_ALLOWED_DIRS = ['cli']; // Only CLI can use Node built-ins

// Escape built-in names once; intentionally omit /g so .test() stays stateless across files.
const bareBuiltins = builtinModules
  .filter((name) => !name.startsWith('node:'))
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const NODE_SPECIFIER = `(?:node:[a-z0-9_/-]+|(?:${bareBuiltins})(?:/[a-z0-9_/-]+)?)`;
const NODE_IMPORT_PATTERN = new RegExp(
  `(?:\\bfrom\\s+|\\bimport\\s+|\\bimport\\s*\\(\\s*|\\brequire\\s*\\(\\s*)['"]${NODE_SPECIFIER}['"]`,
);

function getAllTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getAllTsFiles(fullPath));
    } else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Node-free core library', () => {
  it('source files outside cli/ should not import Node built-ins', () => {
    const violations: string[] = [];

    for (const file of getAllTsFiles(SRC_DIR)) {
      const rel = relative(SRC_DIR, file).replaceAll('\\', '/');
      if (NODE_ALLOWED_DIRS.some((d) => rel.startsWith(`${d}/`))) {
        continue;
      }

      const content = readFileSync(file, 'utf-8');
      if (NODE_IMPORT_PATTERN.test(content)) {
        violations.push(rel);
      }
    }

    expect(violations).toHaveLength(0);
  });

  it('built library entry should not reference Node built-ins', () => {
    const content = readFileSync('dist/index.mjs', 'utf-8');
    expect(content).not.toMatch(NODE_IMPORT_PATTERN);
  });
});
```

**Assessment**: Guard tests catch accidental node: imports during development rather
than discovering them when users try to use the library in browser/edge contexts.

* * *

#### Checklist for Library/CLI Packages

**Status**: Best Practice

**Checklist**:

- [ ] Core library entry point (`index.ts`) has no `node:` imports

- [ ] All `node:` imports are in `cli/` directory only

- [ ] Configuration constants are in node-free files

- [ ] Build-time values use bundler `define` injection

- [ ] Guard tests prevent future regressions

- [ ] Built output (`dist/*.mjs`) has no `node:` references

**References**:

- [CLI Tool Development Rules](typescript-cli-tool-rules.md)—CLI-specific patterns using
  Commander.js, picocolors, and @clack/prompts

* * *

## Supply-Chain Mitigation

Projects that approve a standing first-party exemption should record its package names
and dependency scope in `SUPPLY-CHAIN-SECURITY.md` and apply the matching
`minimumReleaseAgeExclude` entries.
See [First-Party Packages](supply-chain-hardening.md#first-party-packages) for approval,
shared-dependency effects, and tool-specific controls.

Supply-chain hardening applies to **every repo, not just new monorepos**, so the full
policy and hands-on enforcement now live in a standalone guideline:
**`tbd guidelines supply-chain-hardening`**. It covers the cross-ecosystem 14-day
cool-off plus the Node/pnpm/Bun specifics—lifecycle-script allowlists, lockfile
discipline, `npm-check-updates --cooldown 14`, the CI audit gate, and the
`check-package-age` pre-push guard.
Deeper background and the named-incident watch list:
<https://github.com/jlevy/supply-chain-hardening>.

**pnpm specifics**: set `minimumReleaseAge: 20160` (14 days) in `pnpm-workspace.yaml`
(pnpm 11 defaults to 1 day), declare lifecycle-eligible packages via the boolean-map
`allowBuilds` (`esbuild: true`), keep `blockExoticSubdeps` on, keep `.npmrc` strictly
for registry/auth settings, and run `pnpm audit` + `pnpm audit signatures` (requires
pnpm ≥11.1.0) in CI with `pnpm install --frozen-lockfile`.

* * *

## Comparative Analysis

### Build Tools Comparison

| Criteria | tsdown | tsup | unbuild | Rollup |
| --- | --- | --- | --- | --- |
| Active maintenance | Yes | No (abandoned) | Yes | Yes |
| ESM-first | Yes | No (CJS-first) | Yes | Yes |
| DTS generation | Built-in | Built-in | Built-in | Plugin required |
| Multi-entry | Yes | Yes | Yes | Yes |
| Config simplicity | Excellent | Good | Good | Complex |
| Speed | Fast (Rust) | Fast (esbuild) | Moderate | Moderate |
| Plugin ecosystem | Rolldown/Rollup/Vite | esbuild | unbuild | Rollup |

**Recommendation**: tsdown for new projects; migrate from tsup if currently using it.

* * *

### Package Manager Comparison

| Criteria | pnpm | npm | yarn |
| --- | --- | --- | --- |
| Disk efficiency | Excellent | Poor | Moderate |
| Workspace support | Built-in | Built-in (v7+) | Built-in |
| Strict mode | Yes (default) | No | Optional |
| Speed | Fast | Moderate | Fast |
| Monorepo tooling | Excellent | Basic | Good |

**Recommendation**: pnpm for monorepos.

* * *

## Best Practices

1. **Follow the 14-day package-age rule** for every dependency install and upgrade.
   See [Supply-Chain Mitigation](#supply-chain-mitigation).
   Set `minimumReleaseAge: 20160` (14 days in minutes) in pnpm config; use
   `ncu --cooldown 14`; declare lifecycle-script-eligible packages via `allowBuilds`;
   run `pnpm audit` and `pnpm audit signatures` in CI; commit `pnpm-lock.yaml` and use
   `pnpm install --frozen-lockfile` in CI.

2. **Scope your package names**: Use `@org/package-name` format for easier GitHub
   Packages integration and namespace clarity.

3. **Structure for splitting**: Organize internal code (`core/`, `cli/`, `adapters/`) to
   make future package splits painless.

4. **Use subpath exports from day one**: Define `./cli`, `./adapter` exports even in
   v0.1 to stabilize the API surface.

5. **Types first in exports**: Always put `"types"` condition before `"default"` in
   export conditions.

6. **Optional peer deps for integrations**: Don’t force SDK dependencies on users who
   don’t need them.

7. **Validate before publish**: Run publint in CI and before every release.

8. **Changeset per PR**: Require changesets for user-facing changes to maintain accurate
   changelogs.

9. **Lock your tooling versions**: Pin exact versions in `packageManager` field and CI
   configurations.

10. **Test both ESM and CJS**: Ensure both module formats work correctly, especially for
    CLI tools.

11. **Keep the monorepo root private**: The root `package.json` should have
    `"private": true` and only contain workspace tooling.

12. **Use type-aware ESLint**: Configure `strictTypeChecked` plus `stylisticTypeChecked`
    for comprehensive bug detection, especially promise safety rules.
    See Appendix C for detailed configuration.

13. **Enforce code style consistency**: Use `curly: 'all'` to prevent subtle bugs from
    braceless control statements.
    Brace layout belongs to Prettier; do not add the deprecated `brace-style` rule.

14. **Use fast, sequential pre-commit hooks**: Run formatting and linting with auto-fix
    on staged files only (`parallel: false` so `stage_fixed: true` does not race on
    `.git/index.lock` and `priority` is honored), using pinned `pnpm exec` binaries.

15. **Run the full verify gate in pre-push with `GIT_DIR` scrubbed**: Pre-push runs
    `ci:quality` and `pnpm test` via a thin `lefthook.yml` invoking checked-in scripts
    (never inline multi-line bash in YAML).

16. **Use structured upgrade scripts**: Add `upgrade:check`, `upgrade`, and
    `upgrade:major` scripts with `--cooldown 14` baked in to make dependency updates
    consistent and safe.
    Separate minor/patch from major upgrades.

17. **Separate format and lint script variants**: Provide `format`/`format:check` and
    `lint`/`lint:check` scripts wired into one `ci:quality` entry point.
    Use `--fix` variants for local development and verify-only `--check`/zero-warnings
    variants for pre-push and CI.

18. **Keep `build` pure**: `"build": "pnpm -r build"` compiles outputs without mutating
    source files (never run `pnpm format` inside `build`). Run `pnpm run ci:quality`
    separately to verify formatting, lint, and types.

19. **Use dynamic git-based versioning**: Inject version at build time using
    `X.Y.Z-dev.N.hash` format.
    This provides traceability during development without manual version bumps.
    See “Dynamic Git-Based Versioning” section for implementation.

20. **Run CLI from source during development**: Use the dual-script pattern with tsx to
    run CLI commands directly from TypeScript source.
    Provide a separate `:bin` script for verifying the built output.
    This eliminates “did I forget to build?”
    confusion.

21. **Use CJS bootstrap for CLI startup**: Enable Node.js compile cache via a CJS
    bootstrap file that runs before ESM module loading.
    This significantly improves repeated CLI invocation times on Node.js 22.8+.

22. **Bundle CLI dependencies**: Use tsdown’s
    `deps: { alwaysBundle: [...], onlyBundle: false }` to bundle runtime deps into the
    CLI binary for faster startup (no `node_modules` resolution at runtime).

23. **Add guard tests for node-free core**: If your library entry point should be
    node-free, add automated tests that verify no `node:` or bare Node built-in imports
    leak into the public API surface.

* * *

## Open Research Questions

1. **Rolldown Vite Library Mode**: tsdown is positioned to become the foundation for
   Rolldown Vite’s Library Mode.
   Monitor for announcements that may affect best practices.

2. **TypeScript 7.x Compiler API and `typescript-eslint` Integration**: TypeScript 7.0
   (Go-native `tsgo`) reached GA in Jul 2026 (`7.0.2`), delivering ~8–12× faster
   type-checking, while `typescript-eslint` v8 still declares `typescript <6.1.0` for
   its JS compiler API (`projectService: true`). Track `typescript-eslint` support for
   TS 7’s compiler API so type-aware linting and `tsgo` can converge on a single
   TypeScript major.

3. **Native TypeScript Execution**: TypeScript’s `--erasableSyntaxOnly` and Node.js
   24/26 type stripping make direct execution of simple scripts viable without `tsx`.
   Monitor for broader ecosystem adoption across coverage, debuggers, and workspace
   resolution.

4. **pnpm 12 and `@pnpm/pacquet`**: pnpm 12.x (`12.29.0`+) and the Rust-based
   `@pnpm/pacquet` engine are maturing alongside pnpm 11.x. Evaluate migration once
   workspace tooling and `pnpm/action-setup` defaults stabilize on pnpm 12.

* * *

## Recommendations

### Summary

Use a pnpm monorepo with tsdown for building, Changesets for versioning, publint for
validation, Prettier for code formatting, lefthook for fast local git hooks, and
npm-check-updates for structured dependency upgrades.
Structure code internally for future splits while exposing a stable API through subpath
exports.
Start with GitHub Packages for private distribution, then transition to npm when
ready for public release.

### Recommended Approach

1. **Initialize workspace** with pnpm and a single package in `packages/`

2. **Configure tsdown** for dual ESM/CJS output with TypeScript declarations

3. **Set up subpath exports** for main entry and any adapters/integrations

4. **Add Changesets** for version management

5. **Configure Prettier** with eslint-config-prettier for consistent formatting

6. **Configure lefthook** for pre-commit (format, lint, typecheck) and pre-push (tests)

7. **Add upgrade scripts** for structured dependency management

8. **Configure CI** with format:check, lint:check, typecheck, build, publint, and test

9. **Configure release workflow** with Changesets GitHub Action

10. **Validate with publint** before every release

**Rationale**:

- Minimal overhead to start, clear path to scale

- Industry-standard tooling with active maintenance

- Supports both private and public distribution

- Enables fast iteration without accumulating technical debt

### Alternative Approaches

- **Nx or Turborepo**: For larger monorepos with complex dependency graphs, consider
  adding Nx or Turborepo for caching and task orchestration.
  The pnpm + Changesets foundation integrates well with both.

- **unbuild**: If Rolldown/Vite ecosystem alignment isn’t important, unbuild is another
  solid choice with a different plugin ecosystem.

- **Single-package repo**: For truly simple packages that will never grow, a
  non-monorepo structure is fine.
  However, the monorepo structure overhead is minimal and provides flexibility.

* * *

## References

### Official Documentation

- [pnpm Workspaces](https://pnpm.io/workspaces)

- [pnpm Using Changesets](https://pnpm.io/using-changesets)

- [pnpm Continuous Integration](https://pnpm.io/continuous-integration)

- [tsdown Documentation](https://tsdown.dev/)

- [publint Documentation](https://publint.dev/docs/)

- [Prettier Documentation](https://prettier.io/docs/)

- [Changesets GitHub](https://github.com/changesets/changesets)

- [Node.js Packages (exports)](https://nodejs.org/api/packages.html)

- [TypeScript Module Documentation](https://www.typescriptlang.org/docs/handbook/modules/reference.html)

- [GitHub Packages npm registry](https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)

- [Node.js Releases](https://nodejs.org/en/about/previous-releases)

### Guides and Articles

- [Complete Monorepo Guide 2025](https://jsdev.space/complete-monorepo-guide/)

- [Guide to package.json exports field](https://hirok.io/posts/package-json-exports)

- [Ship ESM & CJS in one Package](https://antfu.me/posts/publish-esm-and-cjs)

- [Building npm package compatible with ESM and CJS in 2024](https://snyk.io/blog/building-npm-package-compatible-with-esm-and-cjs-2024/)

- [TypeScript in 2025: ESM and CJS publishing](https://lirantal.com/blog/typescript-in-2025-with-esm-and-cjs-npm-publishing)

- [Switching from tsup to tsdown](https://alan.norbauer.com/articles/tsdown-bundler/)

- [Live types in a TypeScript monorepo](https://colinhacks.com/essays/live-types-typescript-monorepo)

- [Is nodenext right for libraries?](https://blog.andrewbran.ch/is-nodenext-right-for-libraries-that-dont-target-node-js/)

### GitHub Actions

- [pnpm/action-setup](https://github.com/pnpm/action-setup)

- [changesets/action](https://github.com/changesets/action)

* * *

## Appendices

### Appendix A: Complete package.json Example

*Exports below match the `fixedExtension: false` dual-format `tsdown.config.ts` in
Section 3. If you use tsdown’s default `fixedExtension: true`, change `.js`/`.d.ts`
references to `.mjs`/`.d.mts`.*

```json
{
  "name": "@scope/package-name",
  "version": "0.1.0",
  "description": "Package description",
  "license": "MIT",
  "type": "module",
  "sideEffects": false,
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    },
    "./cli": {
      "import": {
        "types": "./dist/cli.d.ts",
        "default": "./dist/cli.js"
      },
      "require": {
        "types": "./dist/cli.d.cts",
        "default": "./dist/cli.cjs"
      }
    },
    "./package.json": "./package.json"
  },
  "bin": {
    "package-name": "./dist/bin.js"
  },
  "files": ["dist"],
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "build": "tsdown",
    "dev": "tsdown --watch",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:coverage": "vitest run --coverage",
    "publint": "publint",
    "attw": "attw --pack ."
  },
  "dependencies": {},
  "peerDependencies": {
    "optional-sdk": "^1.0.0"
  },
  "peerDependenciesMeta": {
    "optional-sdk": { "optional": true }
  },
  "devDependencies": {
    "@arethetypeswrong/cli": "^0.18.5",
    "@types/node": "^24.19.5",
    "@vitest/coverage-v8": "^5.1.2",
    "publint": "^0.3.25",
    "tsdown": "^0.23.10",
    "typescript": "^6.0.3",
    "vitest": "^5.1.2"
  }
}
```

### Appendix B: Root package.json Example

```json
{
  "name": "project-workspace",
  "private": true,
  "packageManager": "pnpm@11.29.1",
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "build": "pnpm -r build",
    "typecheck": "pnpm -r typecheck",
    "test": "pnpm -r test",
    "test:coverage": "pnpm -r test:coverage",
    "publint": "pnpm -r publint",
    "attw": "pnpm -r attw",
    "format": "prettier --write --log-level warn . && pnpm format:md",
    "format:check": "prettier --check --log-level warn . && pnpm format:md:check",
    "format:md": "flowmark --auto .",
    "format:md:check": "flowmark --auto --check .",
    "lint": "eslint . --fix && pnpm typecheck && eslint . --max-warnings 0",
    "lint:check": "pnpm typecheck && eslint . --max-warnings 0",
    "ci:quality": "pnpm format:check && pnpm lint:check",
    "prepare": "lefthook install",
    "changeset": "changeset",
    "version-packages": "changeset version",
    "release": "changeset publish --from-pack-dir release-artifacts",
    "upgrade:check": "ncu --cooldown 14 --format group",
    "upgrade": "ncu --cooldown 14 --target minor -u && pnpm install && pnpm test",
    "upgrade:major": "ncu --cooldown 14 --target latest --interactive --format group",
    "audit": "pnpm audit --audit-level=moderate && pnpm audit signatures"
  },
  "devDependencies": {
    "@arethetypeswrong/cli": "0.18.5",
    "@changesets/changelog-github": "2.0.1",
    "@changesets/cli": "3.1.0",
    "@eslint/js": "^10.0.1",
    "eslint": "^10.16.0",
    "eslint-config-prettier": "^10.2.0",
    "lefthook": "^2.3.2",
    "npm-check-updates": "^23.1.1",
    "publint": "0.3.25",
    "prettier": "^3.10.2",
    "typescript": "^6.0.3",
    "typescript-eslint": "^8.75.0"
  }
}
```

All pinned versions above are ≥14 days old as of **2026-12-25** per the
[Supply-Chain Mitigation](#supply-chain-mitigation) policy.
Newer releases exist (`pnpm` 12.30.1, `typescript` 7.1.2, `tsdown` 0.23.12, `lefthook`
2.3.3, `prettier` 3.10.3, `typescript-eslint` 8.77.0, `tsx` 4.23.16,
`@arethetypeswrong/cli` 0.18.6) but were <14 days old at this document update.
Bump on the next refresh once the 14-day window has elapsed.

### Appendix C: ESLint Flat Config Example

#### Minimal Configuration

For projects just getting started, a minimal configuration (note
`curly: ['error', 'all']` placed **after** `prettier` so the braces floor stays live—see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md)):

```javascript
// eslint.config.js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/.pnpm-store/**', 'eslint.config.*'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier, // After the presets; explicit project rules go after this line
  {
    files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    rules: {
      curly: ['error', 'all'],
    },
  },
];
```

#### Strict Type-Aware Configuration (Recommended)

For production projects, use type-aware linting with strict rules.
This catches more bugs but requires tsconfig integration.
For checked-JavaScript projects (`allowJs: true`, `checkJs: true`), add `js,jsx,mjs,cjs`
to `sourceFiles` below so JavaScript files receive the same promise and type-safety
floor:

```javascript
// eslint.config.js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Type-aware ESLint configuration using flat config.
// Uses TypeScript's project service for precise, cross-project type information.
// Add js,jsx,mjs,cjs for checked-JS projects (see typescript-lint-format-rules.md).
const sourceFiles = ['**/*.{ts,tsx,mts,cts}'];

// Apply type-checked configs only to sourceFiles
const typedStrict = tseslint.configs.strictTypeChecked.map((cfg) => ({
  ...cfg,
  files: sourceFiles,
  languageOptions: {
    ...(cfg.languageOptions ?? {}),
    parserOptions: {
      ...(cfg.languageOptions?.parserOptions ?? {}),
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
}));

const typedStylistic = tseslint.configs.stylisticTypeChecked.map((cfg) => ({
  ...cfg,
  files: sourceFiles,
  languageOptions: {
    ...(cfg.languageOptions ?? {}),
    parserOptions: {
      ...(cfg.languageOptions?.parserOptions ?? {}),
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
}));

export default [
  // Global ignores
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/.pnpm-store/**', 'eslint.config.*'],
  },

  // Base JS rules
  js.configs.recommended,

  // Type-aware TypeScript rules
  ...typedStrict,
  ...typedStylistic,

  // eslint-config-prettier: after every preset it must neutralize, and
  // BEFORE the explicit project rules below, so they survive it. It turns
  // off every rule on its list, including curly. Do not move it to the end.
  prettier,

  // Explicit project rules (later flat-config entries win, so these
  // override eslint-config-prettier where they overlap)
  {
    files: sourceFiles,
    rules: {
      // === Code Style ===
      // Enforce curly braces for all control statements (prevents bugs).
      // Safe with Prettier: the 'all' option only adds braces, which
      // Prettier then formats. Do not add brace-style; brace layout belongs
      // to Prettier and the rule is deprecated in ESLint core.
      curly: ['error', 'all'],

      // === Unused Variables ===
      // Allow underscore prefix for intentionally unused vars/args
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      // === Promise Safety (Critical for Node.js) ===
      // Catch unhandled promises (common source of silent failures)
      '@typescript-eslint/no-floating-promises': 'error',
      // Prevent passing promises where void is expected (e.g., event handlers)
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      // Catch awaiting non-promise values
      '@typescript-eslint/await-thenable': 'error',
      // Prevent confusing void expressions in unexpected places
      '@typescript-eslint/no-confusing-void-expression': 'error',

      // === Type Import Consistency ===
      // Enforce `import type` for type-only imports (better tree-shaking)
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'separate-type-imports',
          disallowTypeAnnotations: true,
        },
      ],
      // Prevent side effects in type-only imports
      '@typescript-eslint/no-import-type-side-effects': 'error',

      // === Restricted Patterns ===
      // Forbid inline import() type expressions (prefer proper imports)
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSImportType',
          message:
            'Inline import() type expressions are not allowed. Use a proper import statement at the top of the file instead.',
        },
      ],
    },
  },

  // === File-Specific Overrides ===
  // Relax rules for test files where dynamic behavior is expected
  {
    files: ['**/*.test.ts', '**/*.spec.ts', '**/tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },

  // Relax rules for scripts/tooling
  {
    files: ['**/scripts/**/*.ts', '**/tools/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
    },
  },
];
```

#### Ordering and the eslint-config-prettier Trap

`eslint-config-prettier` disables every rule on its list, and the list is not limited to
layout rules Prettier owns: it includes rules that change code structure, notably
`curly`, because some of their options can fight Prettier.
With the `'all'` option `curly` never conflicts, so it stays on the floor, but the
ordering is load-bearing: in flat config, later entries win.
The correct order is presets, then `prettier`, then the project’s explicit rules.
A config that ends with `prettier` (following the common “must be last” advice) silently
disables `curly` while `eslint --max-warnings 0` stays green.

After any config reordering, verify the floor is still live:

```bash
pnpm exec eslint --print-config src/index.ts | jq '.rules.curly'
# Expect [2, "all"] or ["error", "all"]; [0] means the floor is off.
```

`strictTypeChecked` is opinionated, and typescript-eslint documents that preset contents
can change outside a major release: pin the tool version, review rule diffs on upgrade,
and tune by narrow exception (the sanctioned adjustments are listed in
`typescript-lint-format-rules`) rather than downgrading to `recommendedTypeChecked`. See
`typescript-lint-format-rules` for the full lint and formatting floor this config
implements.

#### ESLint Best Practices

**Type-Aware vs Basic Linting**:

| Aspect | `recommended` | `strictTypeChecked` + `stylisticTypeChecked` |
| --- | --- | --- |
| Setup complexity | Simple | Requires tsconfig |
| Performance | Fast | Slower (type analysis) |
| Bug detection | Basic | Comprehensive (strictest standard presets) |
| Promise safety | Limited | Full coverage |
| Best for | Quick setup, small projects | Production code (the floor default) |

`recommendedTypeChecked` is the intermediate step; the floor default for production
projects is `strictTypeChecked` plus `stylisticTypeChecked` (see
`typescript-lint-format-rules`).

**Key Rules Explained**:

1. **`no-floating-promises`**: Catches unhandled promises—a common source of silent
   failures in Node.js:

   ```typescript
   // Bad: Promise result ignored, errors swallowed
   saveData();
   // Good: Explicitly handle or void
   await saveData();
   void saveData(); // Intentionally fire-and-forget
   ```

2. **`consistent-type-imports`**: Enforces `import type` for type-only imports, enabling
   better tree-shaking and clearer intent:

   ```typescript
   // Bad: Runtime import for type-only usage
   import { SomeType } from './types';
   // Good: Explicit type import
   import type { SomeType } from './types';
   ```

3. **`curly: ['error', 'all']`**: Prevents bugs from missing braces:

   ```typescript
   // Bad: Easy to introduce bugs when adding lines
   if (condition) doSomething();
   // Good: Always use braces
   if (condition) {
     doSomething();
   }
   ```

4. **Underscore prefix for unused vars**: Convention for intentionally unused
   parameters:
   ```typescript
   // Clear intent: we don't use the error parameter
   .catch((_error) => handleDefaultCase())
   ```

**Common Gotcha with `noUncheckedIndexedAccess`**:

When `noUncheckedIndexedAccess: true` is enabled in tsconfig (part of the floor),
`strictTypeChecked` enables `@typescript-eslint/no-non-null-assertion`, which flags
postfix `!` assertions even after a bounds check:

```typescript
// With noUncheckedIndexedAccess, array[0] has type T | undefined
if (array.length > 0) {
  const first = array[0]!; // Flagged by @typescript-eslint/no-non-null-assertion
}
```

Prefer explicit narrowing (`const first = array[0]; if (first === undefined) ...`) where
practical; where a project sanctions postfix `!` after bounds-checked indexing, either
use file-scoped overrides or document a deliberate exception for
`@typescript-eslint/no-non-null-assertion` (see
[`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#profile-a-eslint-and-prettier)):

```javascript
rules: {
  // Deliberate exception (with noUncheckedIndexedAccess): postfix `!` after
  // bounds-checked indexing is permitted; prefer explicit narrowing elsewhere.
  '@typescript-eslint/no-non-null-assertion': 'off',
}
```

**Naming Convention Rules (Optional)**:

For teams wanting consistent naming, add naming convention rules:

```javascript
"@typescript-eslint/naming-convention": [
  "error",
  {
    selector: "parameter",
    format: ["camelCase", "PascalCase"],
    leadingUnderscore: "forbid",
    filter: { regex: "^_", match: false }, // Allow _ prefix for unused
  },
  {
    selector: "parameter",
    format: ["camelCase", "PascalCase"],
    leadingUnderscore: "allow",
    modifiers: ["unused"],
  },
  {
    selector: "variable",
    format: ["camelCase", "PascalCase", "UPPER_CASE"],
    leadingUnderscore: "forbid",
    filter: { regex: "^(__filename|__dirname)$", match: false },
  },
],
```

**CLI-Specific Rules**:

For CLI packages, consider restricting console usage to centralized output functions:

```javascript
{
  files: ["**/cli/**/*.ts"],
  rules: {
    "no-console": ["warn", { allow: ["error"] }],
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["chalk"],
            message: "Use picocolors for CLI output (smaller, faster).",
          },
        ],
      },
    ],
  },
}
```

**Project-Specific Restricted Imports**:

Use `@typescript-eslint/no-restricted-imports` to enforce project-specific patterns.
For example, requiring atomic file writes across **all four** Node filesystem modules
(`fs`, `node:fs`, `fs/promises`, `node:fs/promises`):

```javascript
{
  files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
  rules: {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'fs',
            importNames: ['writeFile', 'writeFileSync'],
            message: 'Use writeFile from "atomically" instead for atomic writes.',
          },
          {
            name: 'node:fs',
            importNames: ['writeFile', 'writeFileSync'],
            message: 'Use writeFile from "atomically" instead for atomic writes.',
          },
          {
            name: 'fs/promises',
            importNames: ['writeFile'],
            message: 'Use writeFile from "atomically" instead for atomic writes.',
          },
          {
            name: 'node:fs/promises',
            importNames: ['writeFile'],
            message: 'Use writeFile from "atomically" instead for atomic writes.',
          },
        ],
      },
    ],
  },
}
```

**CLI Command Handler Relaxations**:

Commander.js command handlers often have async signatures and unused parameters.
Relax strict rules for these files:

```javascript
{
  files: ['**/cli/commands/**/*.ts'],
  rules: {
    '@typescript-eslint/require-await': 'off',
    '@typescript-eslint/no-unused-vars': [
      'error',
      { argsIgnorePattern: '^_|^options$|^id$|^query$' },
    ],
  },
}
```

### Canonical Locations for Other Configs

To prevent copy-paste drift across the document, each remaining configuration lives once
in its canonical section or sibling guideline:

- **`tsdown.config.ts` (dual-format library & CLI/library multi-config)**: see
  [Section 3 (tsdown)](#tsdown) and
  [Section 13 (Multi-Config tsdown)](#multi-config-tsdown-array-pattern).
- **`lefthook.yml` (sequential pre-commit & pre-push verify gates)**: see
  [Section 11 (Git Hooks and Local Validation)](#11-git-hooks-and-local-validation),
  [`typescript-lint-format-rules.md`](./typescript-lint-format-rules.md#hooks-and-gates-reference),
  and
  [`ci-and-gates-rules.md`](./ci-and-gates-rules.md#use-hooks-for-local-feedback-not-as-ci-authority).
- **Dependency upgrade scripts (`ncu --cooldown 14`)**: see
  [Section 12 (Dependency Upgrade Management)](#12-dependency-upgrade-management),
  [Appendix B](#appendix-b-root-packagejson-example), and
  [`supply-chain-hardening.md`](./supply-chain-hardening.md).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
