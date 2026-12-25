---
title: Bun Monorepo Patterns
description: Modern patterns for Bun-based TypeScript monorepo architecture
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: typescript
examples:
  - Improve Bun monorepo setup
---
# Bun Monorepo Patterns

**Last Updated**: 2026-12-25

**Related**:

- [Bun Workspaces Documentation](https://bun.sh/docs/install/workspaces)
- [Bunup Documentation](https://bunup.dev/)
- [Changesets Documentation](https://github.com/changesets/changesets)
- [Biome Documentation](https://biomejs.dev/)
- [Companion: pnpm Monorepo Patterns](./pnpm-monorepo-patterns.md)
- [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md)
- [Supply-Chain Hardening](./supply-chain-hardening.md)
- [CI and Gates Rules](./ci-and-gates-rules.md)
- [Release Engineering Rules](./release-engineering-rules.md)
- [Supply-Chain Mitigation](#supply-chain-mitigation) (in this document)

* * *

## Updating This Document

### Last Researched Versions

| Tool / Package | Version | Check For Updates |
| --- | --- | --- |
| **Bun** | 1.4.5 (1.5.0 too recent) | [bun.sh/blog](https://bun.sh/blog)—Runtime, bundler, package manager, test runner. Acquired by Anthropic (Dec 2025). **Pinned to 1.4.5 (2026-11-19) per the 14-day rule**—1.5.0 (2026-12-18) is under 14 days old as of 2026-12-25. Bun 1.3+ defaults to `linker = "isolated"` for new workspaces and adds native `[install] minimumReleaseAge` in `bunfig.toml` plus `catalog:`/`catalogs:` workspace dependency catalogs. Bun 1.4.x ships the Rust rewrite (1.3.14 was the last Zig release), adds `bun test --isolate`, `--parallel`, and `--shard`, and adds `bun publish --recursive` (though `bun publish` still rejects `NPM_CONFIG_PROVENANCE=true` / `--provenance`). |
| **TypeScript** | ^7.0.2 (7.1.2 too recent) | [github.com/microsoft/TypeScript/releases](https://github.com/microsoft/TypeScript/releases)—**7.0.2** (2026-07-08, 14-day eligible; 7.1.2 shipped 2026-12-17 and is under 14 days old). TypeScript 7.0 GA (Project Corsa native Go compiler) shipped July 2026. Since TS 6.0+, `compilerOptions.types` defaults to `[]` instead of auto-discovering `@types/*`, so Bun projects must set `"types": ["bun"]` alongside `@types/bun`. |
| **Bunup** | ^0.16.32 | [npmjs.com/package/bunup](https://www.npmjs.com/package/bunup)—Build tool for TS libs (0.16.32 shipped 2026-06-01). Still 0.x; pin to a specific minor/patch version for stability. |
| **Biome** | ^2.6.10 (2.6.12 too recent) | [biomejs.dev](https://biomejs.dev/)—Formatter + linter. **Pinned to 2.6.10 (2026-12-03) per the 14-day rule**; 2.6.12 (2026-12-22) is under 14 days old. Biome v2.0 removed `files.ignore` in favor of `files.includes` (use `!!` force-ignore for build/vendor paths so the `types`/`project` scanner skips them). v2.6.x includes the `types` rule domain (powering nursery promise rules), `html.experimentalFullSupportEnabled`, and experimental Markdown support. |
| **@changesets/cli** | ^3.1.0 (3.2.0 too recent) | [github.com/changesets/changesets/releases](https://github.com/changesets/changesets/releases)—**Pinned to 3.1.0 (2026-11-27) per the 14-day rule**; 3.2.0 (2026-12-11) is within the 14-day window. Still lacks native Bun workspace publishing support; pack with `bun pm pack` and publish tarballs with `npm publish --provenance` as documented below. |
| **@types/bun** | ^1.4.5 (1.5.0 too recent) | [npmjs.com/package/@types/bun](https://www.npmjs.com/package/@types/bun)—Replaces deprecated `bun-types`. Track your pinned Bun version (1.4.5 shipped 2026-11-20; 1.5.0 shipped 2026-12-19) and set `"types": ["bun"]` in `tsconfig.json`. |
| **tryscript** | ^0.4.0 | [npmjs.com/package/tryscript](https://www.npmjs.com/package/tryscript)—Golden/CLI testing via Markdown test files (0.4.0 shipped 2026-11-17). |
| **flowmark** | 0.8.0 | [github.com/jlevy/flowmark](https://github.com/jlevy/flowmark)—Markdown auto-formatter (0.8.0 shipped 2026-09-04). Invoke pinned (`uvx --isolated --exclude-newer "14 days" flowmark@0.8.0` or a local pinned install; never `@latest`). |
| **publint** | ^0.3.25 | [npmjs.com/package/publint](https://www.npmjs.com/package/publint)—Package validation (0.3.25 shipped 2026-10-01). Pin as a devDependency and run via `bun run publint`. |
| **actions/checkout** | v7.0.1 (SHA-pinned) | [github.com/actions/checkout/releases](https://github.com/actions/checkout/releases)—v7.0.1 (2026-07-20). Always pin to a full 40-hex commit SHA (`actions/checkout@<40-hex-sha> # v7.0.1`) with `persist-credentials: false`. |
| **oven-sh/setup-bun** | v2.2.0 (SHA-pinned) | [github.com/oven-sh/setup-bun](https://github.com/oven-sh/setup-bun)—v2.2.0 (2026-03-14; Node 24 runtime). Pin to a full 40-hex commit SHA and set an explicit `bun-version` (never `latest`). |
| **actions/setup-node** | v7.2.0 (SHA-pinned) | [github.com/actions/setup-node/releases](https://github.com/actions/setup-node/releases)—v7.2.0 (2026-12-02). Required in OIDC release jobs for `npm publish --provenance`; use Node 24 (Maintenance LTS through 2028-04-30) or Node 26 (Active LTS since Oct 2026, through 2029-04-30). |
| **lefthook** | ^2.3.2 (2.3.3 too recent) | [github.com/evilmartians/lefthook/releases](https://github.com/evilmartians/lefthook/releases)—**Pinned to 2.3.2 (2026-12-07) per the 14-day rule**; 2.3.3 (2026-12-14) is under 14 days old. Lefthook v2 replaced regexp `exclude` with glob lists (`exclude: ['.tbd/**', ...]`). |
| **npm-check-updates** | ^23.1.1 | [npmjs.com/package/npm-check-updates](https://www.npmjs.com/package/npm-check-updates)—23.1.1 (2026-10-10). Pure ESM; pin as a `devDependency` and invoke via `bun run ncu --cooldown 14` (never unpinned `bunx`). In `"type": "module"` projects, config files must be `.ncurc.cjs`. |

### Reminders When Updating

1. **Check each version** in the table above using the linked release pages

2. **Update the table** with new versions and any relevant notes

3. **Search and update code examples**—version numbers appear in:

   - GitHub Actions workflows (CI and Release sections)

   - `bunup.config.ts` examples

   - `tsconfig.base.json` examples

   - `package.json` examples (`devDependencies`)

   - Appendices (complete examples)

4. **Verify compatibility**—check that tools still work together

5. **Update the “Last Updated” date** at the top of the document

6. **Review “Open Research Questions”** section for any resolved items

7. **Honor the 14-day package-age rule** when bumping versions in code examples.
   See [Supply-Chain Mitigation](#supply-chain-mitigation)—versions cited here should be
   ≥14 days old at the time the table is updated, except where a clearly-noted security
   exception applies.

* * *

## Executive Summary

This research brief provides a comprehensive guide for setting up a modern TypeScript
monorepo using the **Bun ecosystem** end-to-end—Bun as runtime, package manager, bundler
(via Bunup), and test runner.
It serves as a direct comparison to the companion document on pnpm-based monorepos,
covering the same architectural scope but using Bun-native tooling wherever possible.

The recommended stack uses **Bun workspaces** for dependency management, **Bunup** for
building ESM (or dual ESM/CJS) outputs with TypeScript declarations, **Changesets**
(multi-package monorepos, with Bun workarounds) or **tag-triggered OIDC publishing**
(single-package repos) for versioning and release automation, **Biome** for formatting
and linting, **publint** for package validation, and **lefthook** for git hooks.
The architecture also covers Bun’s unique capability for **compiling standalone
executables**—a native binary distribution path unavailable in the pnpm ecosystem.

**Research Questions**:

1. Can the Bun ecosystem fully replace pnpm + Node.js + tsdown for a TypeScript
   monorepo?

2. How does complexity compare between a full-Bun and full-pnpm monorepo setup?

3. What are the trade-offs in ecosystem maturity, tooling gaps, and CI/CD support?

4. What unique capabilities does Bun offer that pnpm-based setups cannot?

* * *

## Research Methodology

### Approach

Research was conducted through official Bun documentation, upstream repository
verification (2025–2026), analysis of real-world Bun monorepo implementations,
evaluation of Bunup and Biome documentation, and direct comparison with the companion
pnpm monorepo research brief.

### Sources

- Official documentation (Bun, Bunup, Biome, TypeScript, Changesets)

- Developer blog posts and migration guides

- GitHub discussions and issue threads

- Benchmark data and comparison articles

- Real-world Bun monorepo implementations

* * *

## Research Findings

### 1. Package Manager and Workspace Structure

#### Bun Workspaces

**Status**: Recommended

**Details**:

- Bun provides built-in workspace support via the `workspaces` field in root
  `package.json`

- Dramatically faster installs than pnpm, npm, or yarn (often 2–10x)

- Uses `bun.lock` (text-based JSONC lockfile, default since Bun 1.2) for diffable,
  deterministic resolution.
  The older binary `bun.lockb` is deprecated.

- Supports `workspace:*` (`workspace:^`, `workspace:~`) for inter-package references and
  `catalog:` / `catalogs:` for centralized shared dependency versions across workspaces

- **Strict dependency isolation by default (Bun 1.3+)**: New workspaces/monorepos
  default to `linker = "isolated"` (`configVersion = 1` in `bun.lock`), installing into
  a pnpm-like `node_modules/.bun` store with symlinks so packages can only import
  dependencies they explicitly declare—eliminating phantom dependencies.
  Existing pre-1.3 projects keep `hoisted` unless configured explicitly in
  `bunfig.toml`.

- **Native 14-day supply-chain release-age gate (Bun 1.3+)**: Bun natively enforces a
  resolver-level cool-off via `[install] minimumReleaseAge = 1209600` (14 days in
  seconds) and `minimumReleaseAgeExcludes` in root `bunfig.toml`, protecting both direct
  and transitive dependencies.

- Missing a few pnpm-specific conveniences (such as `pnpm deploy`), though `bun prune`
  cleans stale `node_modules/.bun` entries.

- **Notable**: Bun was acquired by Anthropic on 2025-12-02 and powers Claude Code, the
  Claude Agent SDK, and other Anthropic AI tooling.
  Bun 1.3.14 (2026-05-13) was the last Zig-based release; the Rust rewrite shipped in
  the Bun 1.4.x series with the external CLI surface (`bun`, `bun install`, `bun test`,
  `bun build`, `bun pm`) preserved.

**Assessment**: With `linker = "isolated"`, native `minimumReleaseAge`, `catalog:`, and
the text-based `bun.lock`, Bun 1.3+/1.4+ workspaces close the earlier strictness and
supply-chain gaps against pnpm while retaining major speed advantages.
The main remaining trade-off is Changesets/OIDC publishing ergonomics (covered in
Section 7).

**Required Root `bunfig.toml`** (commit this to the repository root):

```toml
[install]
# Strict pnpm-style dependency isolation (default for new workspaces since Bun 1.3)
linker = "isolated"
# 14-day package-age cool-off in seconds (14 * 24 * 60 * 60)
minimumReleaseAge = 1209600
# Documented first-party or approved exceptions only (see supply-chain-hardening)
minimumReleaseAgeExcludes = []
```

**Key Configuration with Workspace Catalogs** (root `package.json`):

Use `catalog` (default catalog) and `catalogs` (named groups) inside `workspaces` (or at
the top level of root `package.json`) so shared dependency versions live in one place:

```json
{
  "private": true,
  "workspaces": {
    "packages": ["packages/*", "apps/*"],
    "catalog": {
      "typescript": "^7.0.2",
      "@types/bun": "^1.4.5",
      "zod": "^4.3.6"
    },
    "catalogs": {
      "build": {
        "bunup": "^0.16.32",
        "publint": "^0.3.25"
      }
    }
  }
}
```

Workspace packages reference catalog entries with `"catalog:"` (default) or
`"catalog:<name>"`:

```json
{
  "name": "@scope/core",
  "dependencies": {
    "zod": "catalog:"
  },
  "devDependencies": {
    "bunup": "catalog:build",
    "typescript": "catalog:"
  }
}
```

When publishing, both `bun pm pack` and `bun publish` rewrite `workspace:*` and
`catalog:` entries into resolved semver strings inside the published `package.json`.

**Adding dependencies to specific workspaces**:

```bash
# Use --cwd to target a specific workspace
bun add express --cwd packages/server

# Or from the workspace directory
cd packages/server && bun add express
```

**References**:

- [Bun Workspaces](https://bun.sh/docs/install/workspaces)

- [Bun Isolated Installs](https://bun.sh/docs/install/isolated)

- [Bun Catalogs](https://bun.sh/docs/install/catalogs)

- [Guide to Monorepo Setup: NPM, Yarn, Pnpm & Bun Workspaces](https://jsdev.space/mastering-monorepos/)

* * *

#### Monorepo Structure Strategy

**Status**: Recommended

**Details**:

The same “start mono, stay sane” approach from the pnpm research applies here.
Place packages in `packages/` from day one, even with a single package.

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
      bunup.config.ts
  scripts/
    extract-changelog.ts
    publish-packages.ts
    scrub-git-env.ts
  biome.json
  bun.lock
  bunfig.toml
  lefthook.yml
  package.json
  tsconfig.base.json
```

**Key differences from pnpm structure**:

| File | pnpm Monorepo | Bun Monorepo |
| --- | --- | --- |
| Lockfile | `pnpm-lock.yaml` | `bun.lock` (text JSONC, diffable) |
| Workspace config | `pnpm-workspace.yaml` | `workspaces` in `package.json` |
| Package manager config | `pnpm-workspace.yaml` (pnpm 11+) | `bunfig.toml` (required: `linker`, `minimumReleaseAge`) |
| Lint/format config | `.prettierrc` + `eslint.config.js` | `biome.json` (single file) |
| Build config | `tsdown.config.ts` | `bunup.config.ts` |

**Assessment**: The directory structure is nearly identical.
Bun consolidates lint/format configuration into a single `biome.json` while
`bunfig.toml` carries required install policy (`linker = "isolated"` and
`minimumReleaseAge = 1209600`).

* * *

### 2. TypeScript Configuration

#### Base Configuration

**Status**: Recommended

**Details**:

TypeScript configuration for Bun monorepos shares the universal strictness floor defined
in [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md).
Because Bun natively executes TypeScript without type-checking and Bunup strips types
during bundling, `tsc --noEmit` with the full floor below is a mandatory gate.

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
    "verbatimModuleSyntax": true,
    "isolatedDeclarations": true
  }
}
```

**Package-level `tsconfig.json`**:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["bun"],
    "noEmit": true
  },
  "include": ["src"]
}
```

**Key details**:

- **Use `@types/bun` and `"types": ["bun"]`** (never the deprecated `bun-types`
  package). Starting in TypeScript 6.0 and continuing in TypeScript 7.0,
  `compilerOptions.types` defaults to `[]` instead of auto-discovering all `@types/*`
  packages, so you must install `@types/bun` (`bun add -d @types/bun`) and list
  `"types": ["bun"]` explicitly.
- **Full tsconfig floor**: `strict: true` alone is not enough—keep
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
  `noImplicitReturns`, `noFallthroughCasesInSwitch`, and
  `forceConsistentCasingInFileNames` enabled in every new project’s base config (see
  `typescript-lint-format-rules` for the legacy-code ratchet if adopting on an existing
  codebase).
- **`isolatedDeclarations: true`** is strongly recommended for Bun projects because
  Bunup’s DTS generation is dramatically faster when enabled (it avoids invoking the
  full TypeScript compiler).

**Override at package level**: For packages with complex types that cannot satisfy
isolated declaration emit, override to `false` at the package level while keeping `true`
in the base config:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["bun"],
    "noEmit": true,
    "isolatedDeclarations": false
  },
  "include": ["src", "tests", "*.config.ts"]
}
```

This lets most packages benefit from fast DTS generation while allowing exceptions.

**Assessment**: Nearly identical to the pnpm setup—matching the shared tsconfig floor in
`typescript-lint-format-rules`—with `isolatedDeclarations` and `"types": ["bun"]`
(backed by `@types/bun`) as the Bun-specific additions.
Using `moduleResolution: "Bundler"` is appropriate since Bunup handles the final output.

**References**:

- [Bun TypeScript Documentation](https://bun.sh/docs/typescript)

- [TypeScript: Choosing Compiler Options](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options.html)

* * *

#### Bun-Specific TypeScript Features

**Status**: Informational

**Details**:

Bun supports a `"bun"` export condition in `package.json` that allows consumers running
Bun to directly import TypeScript source files, bypassing compiled output entirely:

```json
{
  "exports": {
    ".": {
      "bun": "./src/index.ts",
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      }
    }
  }
}
```

This means during development within the monorepo, Bun can consume TypeScript directly
without a build step—a significant DX advantage over Node.js-based setups.

**Assessment**: This is a unique Bun advantage.
During local development, packages can be consumed without building.
Published packages still need compiled output for Node.js consumers.

* * *

### 3. Build Tooling

#### Bunup

**Status**: Strongly Recommended

**Details**:

Bunup is the modern build tool for TypeScript libraries, powered by Bun’s native
bundler. It is the Bun-ecosystem analog to tsdown in the pnpm ecosystem.

Key advantages:

- **Extremely fast**: ~37ms builds vs multi-second builds with tsdown/tsup

- **Dual format output**: Generates both ESM (`.js`) and CJS (`.cjs`)

- **TypeScript declarations**: Built-in `.d.ts` and `.d.cts` generation (much faster
  with `isolatedDeclarations`)

- **Multi-entry support**: Build multiple entry points in one config

- **Workspace support**: `defineWorkspace()` for monorepo builds with incremental
  rebuilds

- **Auto-exports**: Automatically generates and updates `package.json` `exports` field

- **Compile support**: Can produce standalone executables via `bun --compile`

- **Rapid iteration**: Bunup is still 0.x (0.16.32 as of late 2026). Pin to a specific
  minor/patch version for stability.

**Library configuration (`bunup.config.ts`)**:

```typescript
import { defineConfig } from 'bunup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    cli: 'src/cli/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: 'linked',
});
```

*(For packages that also ship a CLI executable `src/bin.ts`, do not mix `bin` into a
config that sets a JS banner like `"use strict";`—a string before `#!` breaks POSIX
shebang execution. Use the [Multi-Config Bunup](#multi-config-bunup-array-pattern) array
pattern below with `banner: '#!/usr/bin/env bun'`, `dts: false`, and `clean: false`.)*

**Workspace configuration (`bunup.config.ts` at root)**:

```typescript
import { defineWorkspace } from 'bunup';

export default defineWorkspace([
  {
    name: 'core',
    root: 'packages/core',
    config: {
      entry: ['src/index.ts'],
      format: ['esm', 'cjs'],
      dts: true,
    },
  },
  {
    name: 'cli',
    root: 'packages/cli',
    config: [
      {
        name: 'library',
        entry: ['src/index.ts'],
        format: ['esm'],
        dts: true,
        clean: true,
      },
      {
        name: 'bin',
        entry: ['src/bin.ts'],
        format: ['esm'],
        dts: false,
        clean: false,
        banner: '#!/usr/bin/env bun',
      },
    ],
  },
]);
```

**Comparison with tsdown**:

| Criteria | Bunup | tsdown |
| --- | --- | --- |
| Build speed | ~37ms | ~200ms–1s |
| Runtime dependency | Bun | Node.js |
| DTS generation | Built-in (fast with isolatedDeclarations) | Built-in |
| Auto-exports | Yes (generates `exports` field) | No |
| Workspace mode | Built-in `defineWorkspace()` | No (use pnpm -r) |
| Plugin ecosystem | Growing (Bun plugins) | Rolldown/Rollup/Vite |
| Maturity | Newer (2025) | More established |
| Standalone executables | Yes (`compile: true`) | No |

**Assessment**: Bunup is the clear choice for Bun-native projects.
The auto-exports feature eliminates a common source of configuration errors.
The workspace mode provides monorepo-aware builds that tsdown does not offer natively.

**References**:

- [Bunup Documentation](https://bunup.dev/)

- [Building a TypeScript Library in 2026 with Bunup](https://dev.to/arshadyaseen/building-a-typescript-library-in-2026-with-bunup-3bmg)

* * *

#### ESM-Only Build Strategy

**Status**: Recommended (when appropriate)

**Details**:

Not every package needs dual ESM/CJS output.
For Bun-native CLI tools and packages targeting modern Node.js (Node 24 Maintenance LTS
/ Node 26 Active LTS; or `>=22` while Node 22 Maintenance LTS runs through 2027-04-30),
ESM-only is simpler and avoids CJS compatibility concerns entirely.

**When ESM-only is appropriate**:

- CLI tools that run via `#!/usr/bin/env bun` or `#!/usr/bin/env node`
- Libraries targeting only modern consumers (Node.js >=22/24/26, Bun, Deno)
- Internal monorepo packages not published to npm

**When you still need dual ESM/CJS**:

- Libraries consumed by older Node.js versions or legacy bundlers
- Packages that must work in CommonJS-only environments

**ESM-only configuration** (`bunup.config.ts`):

```typescript
import { defineConfig } from 'bunup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],  // No CJS output
  dts: true,
  clean: true,
  sourcemap: 'linked',
});
```

**ESM-only exports** (`package.json`):

```json
{
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "bun": "./src/index.ts",
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      }
    },
    "./package.json": "./package.json"
  }
}
```

Note: The legacy `"main"` and `"types"` fields still work for ESM-only packages and
provide fallback resolution for older tooling.

**Assessment**: ESM-only is the right default for new Bun-native projects.
Only add CJS if you have specific consumers that require it.

* * *

#### Multi-Config Bunup (Array Pattern)

**Status**: Recommended for CLI packages

**Details**:

For packages that produce both a library and a CLI binary, use `defineConfig([...])`
with separate configurations.
This provides fine-grained control over each output:

```typescript
import { defineConfig } from 'bunup';

export default defineConfig([
  // Library entry point — consumers import this
  {
    name: 'index',
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    sourcemap: 'linked',
    target: 'node',
  },
  // CLI binary — users run this directly
  {
    name: 'bin',
    entry: ['src/bin.ts'],
    format: ['esm'],
    dts: false,        // No declarations for CLI entry
    clean: false,      // Don't delete library output from first config
    sourcemap: 'linked',
    target: 'node',
    banner: '#!/usr/bin/env bun',
  },
]);
```

**Key details**:

- Set `clean: true` only on the first config—subsequent configs must use `clean: false`
  to avoid deleting earlier outputs.
- CLI binaries typically don’t need `dts` since they aren’t imported by consumers.
- The `banner` field adds the shebang line for direct execution.

**Assessment**: The array pattern is cleaner than a single config with multiple entries
when the library and CLI have different build requirements (dts, format, banner, etc.).

* * *

#### Dependency Bundling for CLI Startup

**Status**: Recommended for CLI tools

**Details**:

Bunup’s `noExternal` option can inline specific dependencies into the CLI binary,
reducing startup time by eliminating require/import resolution at runtime:

```typescript
{
  name: 'bin',
  entry: ['src/bin.ts'],
  format: ['esm'],
  banner: '#!/usr/bin/env bun',
  noExternal: ['picocolors'],  // Bundle into output for faster startup
}
```

**When to bundle**:

- Small, frequently-imported packages (e.g., `picocolors`, `kleur`)
- Dependencies used on every CLI invocation (startup-path dependencies)
- Dependencies with deep `node_modules` resolution chains

**When NOT to bundle**:

- Large dependencies (increases output size significantly)
- Dependencies with native bindings
- Dependencies shared with the library entry point (consumers may already have them)

**Cross-platform considerations**: Some dependencies may trigger Bun bundler bugs on
specific platforms. Use platform guards when needed:

```typescript
const isWindows = process.platform === 'win32';

export default defineConfig([
  {
    name: 'bin',
    entry: ['src/bin.ts'],
    format: ['esm'],
    banner: '#!/usr/bin/env bun',
    // Skip bundling on Windows due to Bun bundler bug with Windows paths
    // See: https://github.com/oven-sh/bun/issues/15007
    noExternal: isWindows ? [] : ['picocolors'],
  },
]);
```

**Assessment**: Dependency bundling is a practical optimization for CLI tools.
The cross-platform guard pattern ensures builds work everywhere even when Bun’s bundler
has platform-specific issues.

* * *

### 4. Package Exports and Dual Module Support

#### Subpath Exports

**Status**: Essential

**Details**:

Package exports work identically to the pnpm setup.
The key difference is that Bunup can **auto-generate** the exports field, reducing
manual configuration errors.

**With Bunup auto-exports** (`bunup.config.ts`):

```typescript
import { defineConfig } from 'bunup';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  exports: true, // Auto-generates package.json exports
});
```

This auto-generates:

```json
{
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
    }
  }
}
```

**Manual configuration** (if not using auto-exports):

Identical to the pnpm research—use the same `exports` structure with `"types"` before
`"default"` in each condition block.

**Bun export condition**: Optionally add a `"bun"` condition pointing to TypeScript
source for Bun consumers:

```json
{
  "exports": {
    ".": {
      "bun": "./src/index.ts",
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    }
  }
}
```

**Assessment**: Bunup’s auto-exports feature is a significant DX improvement over manual
exports configuration.
It eliminates a common class of publishing errors.

**References**:

- [Bunup Exports Configuration](https://bunup.dev/)

- [Guide to package.json exports field](https://hirok.io/posts/package-json-exports)

* * *

### 5. Optional Peer Dependencies

**Status**: Recommended

**Details**:

This pattern is identical to the pnpm ecosystem approach.
Bun handles peer dependencies the same way as npm/pnpm.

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

**Assessment**: No differences from the pnpm approach.
Works identically in Bun.

* * *

### 6. Package Validation

#### publint

**Status**: Essential

**Details**:

publint works identically in the Bun ecosystem.
Install it as a pinned `devDependency` and invoke the local binary via `bun run` (never
unpinned `bunx publint`, which violates `supply-chain-hardening` Rule 6):

```bash
bun add -d publint
```

**Integration** (in each publishable package’s `package.json`):

```json
{
  "scripts": {
    "publint": "publint",
    "prepack": "bun run build"
  }
}
```

And delegate across all workspaces from root `package.json`:

```json
{
  "scripts": {
    "publint": "bun run --filter '*' publint"
  }
}
```

**Assessment**: No runtime differences from the pnpm approach.
Always run `bun run publint` at the workspace level so every publishable package’s
`exports`, `main`, `types`, and `bin` entries are validated.

* * *

### 7. Versioning and Release Automation

#### Changesets and OIDC Provenance Publishing (with Bun Workarounds)

**Status**: Recommended for multi-package monorepos, with workarounds (for a single
published package, prefer the tag-triggered OIDC approach in Section 10)

**Details**:

Changesets is the standard tool for multi-package monorepo versioning, but it still has
two concrete friction points with Bun workspaces:

1. **`changeset publish` runs `npm publish` on source directories**: `npm` does not
   understand Bun’s `workspace:*` or `catalog:` dependency protocols, so publishing raw
   workspace directories via `changeset publish` fails or publishes broken manifests.
2. **`bun publish` rejects npm provenance**: Although `bun publish` (and
   `bun publish --recursive`) resolves `workspace:*` and `catalog:`, **`bun publish`
   intentionally rejects `--provenance`, `"provenance": true` in `publishConfig`, and
   `NPM_CONFIG_PROVENANCE=true`** with an error.
   Never wrap `bun publish` in `|| true`—that swallows the provenance failure, exits
   `0`, runs `changeset tag`, and publishes an empty GitHub Release with nothing on npm.

The clean, provenance-safe pattern for Bun workspaces is to **pack tarballs with
`bun pm pack`** (which resolves `workspace:*` and `catalog:` into standard semver
strings inside the packed `package.json`) and **publish those tarballs with
`npm publish <tarball> --provenance --access public`** under Node.js OIDC trusted
publishing.

**Setup**:

```bash
bun add -d @changesets/cli @changesets/changelog-github
bun run changeset init
```

**`.changeset/config.json`**: Identical to the pnpm setup:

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

**Note**: For solo or small projects, `"changelog": "@changesets/cli/changelog"` is a
simpler alternative that uses the built-in changelog generator without requiring the
`@changesets/changelog-github` dependency.

**Recommended scripts** (root `package.json`):

```json
{
  "scripts": {
    "changeset": "changeset",
    "version-packages": "changeset version && bun install",
    "pack-packages": "bun run scripts/publish-packages.ts --pack-only --out-dir release-artifacts",
    "publish-packages": "bun run scripts/publish-packages.ts",
    "release:changesets": "bun run build && bun run publint && bun run publish-packages && bun run changeset tag"
  }
}
```

**Why `bun install` (never `bun update`) after `changeset version`**: When Changesets
bumps workspace version numbers in `package.json` files, `bun install` updates
`bun.lock` for the changed workspace metadata without upgrading external dependencies.
Running `bun update` would resolve newer versions of third-party dependencies unreviewed
at release time.

**Why `scripts/publish-packages.ts` instead of a shell loop with `|| true`**: Per
[`release-engineering-rules`](release-engineering-rules.md), release logic belongs in a
checked-in, unit-tested program—never an inline shell loop that masks errors with
`|| true`. The script:

1. Discovers publishable (`private !== true`) workspace packages.
2. Packs each package with `bun pm pack --destination <dir> --quiet` (resolving
   `workspace:*` and `catalog:` cleanly).
   In two-job CI pipelines, the read-only `build` job runs
   `--pack-only --out-dir release-artifacts` and uploads the tarballs so the `publish`
   job promotes those exact validated bytes.
3. Queries the npm registry (`GET https://registry.npmjs.org/<name>/<version>`)
   explicitly before publishing each package: skips **only** when HTTP `200` confirms
   that exact version is already published, proceeds on HTTP `404`, and fails hard on
   any other status or network error.
4. Publishes each tarball with `npm publish <tarball> --provenance --access public`
   (using Node.js OIDC trusted publishing) and fails immediately on any non-zero exit
   code.
5. **Decouples `changeset tag` from publishing**: `publish-packages` never calls
   `changeset tag`. Only `release:changesets` (used by the Changesets workflow on
   `main`) calls `bun run changeset tag` after publishing succeeds; tag-triggered `v*`
   workflows already run from a git tag and must never invoke `changeset tag`.

*(If a repository does not require npm provenance attestation, `bun publish --recursive`
can replace the `bun pm pack` + `npm publish` step because it skips private and
already-published packages and halts on the first error—still never with `|| true`.)*

**Checked-in `scripts/publish-packages.ts`** (unit-test with mocked registry/process
runners before your first release):

```typescript
// scripts/publish-packages.ts
// Packs Bun workspaces with `bun pm pack` (resolving workspace:* and catalog:)
// and publishes tarballs via `npm publish --provenance --access public`.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

interface PackageManifest {
  name?: string;
  version?: string;
  private?: boolean;
}

const args = process.argv.slice(2);
const packOnly = args.includes('--pack-only');
const dryRun = args.includes('--dry-run');
const outDirIdx = args.indexOf('--out-dir');
const fromDirIdx = args.indexOf('--from-dir');
const outDir = resolve(outDirIdx >= 0 ? (args[outDirIdx + 1] ?? 'release-artifacts') : 'release-artifacts');
const fromDir = fromDirIdx >= 0 ? resolve(args[fromDirIdx + 1] ?? 'release-artifacts') : null;

function runChecked(cmd: string[], cwd: string): string {
  const proc = Bun.spawnSync(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const stdout = proc.stdout.toString().trim();
  const stderr = proc.stderr.toString().trim();
  if (proc.exitCode !== 0) {
    throw new Error(`Command failed (${proc.exitCode}): ${cmd.join(' ')}\n${stderr || stdout}`);
  }
  return stdout;
}

async function isAlreadyPublished(name: string, version: string): Promise<boolean> {
  const url = `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (res.status === 200) {
    return true;
  }
  if (res.status === 404) {
    return false;
  }
  throw new Error(`Unexpected registry status ${res.status} checking ${name}@${version}`);
}

function getPublishableWorkspaces(): { dir: string; name: string; version: string }[] {
  const packagesDir = resolve('packages');
  const results: { dir: string; name: string; version: string }[] = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dir = join(packagesDir, entry.name);
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) {
      continue;
    }
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PackageManifest;
    if (pkg.private || !pkg.name || !pkg.version) {
      continue;
    }
    results.push({ dir, name: pkg.name, version: pkg.version });
  }
  if (results.length === 0) {
    throw new Error('No publishable workspace packages found under packages/');
  }
  return results;
}

function tarballFilename(name: string, version: string): string {
  const safeName = name.replace(/^@/, '').replace(/\//g, '-');
  return `${safeName}-${version}.tgz`;
}

const packages = getPublishableWorkspaces();
const targetDir = fromDir ?? outDir;
mkdirSync(targetDir, { recursive: true });

for (const pkg of packages) {
  const expectedTarball = join(targetDir, tarballFilename(pkg.name, pkg.version));

  if (!fromDir) {
    const packed = runChecked(
      ['bun', 'pm', 'pack', '--destination', targetDir, '--quiet'],
      pkg.dir,
    );
    const tarballPath = resolve(targetDir, packed.split('\n').at(-1) ?? '');
    if (!existsSync(tarballPath)) {
      throw new Error(`Expected packed tarball not found for ${pkg.name}: ${tarballPath}`);
    }
    console.log(`Packed ${pkg.name}@${pkg.version} -> ${tarballPath}`);
  }

  if (packOnly) {
    continue;
  }

  if (await isAlreadyPublished(pkg.name, pkg.version)) {
    console.log(`Skipping ${pkg.name}@${pkg.version} (already on npm)`);
    continue;
  }

  if (!existsSync(expectedTarball)) {
    throw new Error(`Missing pre-packed tarball for ${pkg.name}@${pkg.version}: ${expectedTarball}`);
  }

  const publishCmd = ['npm', 'publish', expectedTarball, '--provenance', '--access', 'public'];
  if (dryRun) {
    publishCmd.push('--dry-run');
  }
  runChecked(publishCmd, process.cwd());
  console.log(`Published ${pkg.name}@${pkg.version}`);
}
```

**Comparison with pnpm Changesets workflow**:

| Aspect | pnpm | Bun |
| --- | --- | --- |
| Setup | Works out of the box | Requires pack + npm publish script for OIDC provenance |
| Version command | `changeset version` | `changeset version && bun install` |
| Publish with OIDC provenance | `changeset publish` (uses `pnpm publish --provenance`) | `bun pm pack` + `npm publish <tarball> --provenance --access public` |
| Publish without provenance | `changeset publish` | `bun publish --recursive` |
| Workspace / catalog resolution | Automatic on `pnpm publish` | Automatic on `bun pm pack` and `bun publish` |

**Assessment**: Changesets works with Bun, but publishing with npm OIDC provenance
requires packing via `bun pm pack` and publishing tarballs via
`npm publish --provenance` because `bun publish` does not yet support provenance
attestation. This remains the largest ergonomic gap in the Bun ecosystem compared to
pnpm.

**References**:

- [Setting up Changesets with Bun Workspaces](https://ianm.com/posts/2025-08-18-setting-up-changesets-with-bun-workspaces)

- [Changesets GitHub repository](https://github.com/changesets/changesets)

* * *

#### Dynamic Git-Based Versioning

**Status**: Recommended for dev builds

**Details**:

The git-based versioning pattern from the pnpm research works identically with Bun.
The only difference is the dev script uses `bun` instead of `tsx`:

**Dev Script** (`package.json`):

```json
{
  "scripts": {
    "dev": "PROJECT_DEV_VERSION=$(bun scripts/git-version.mjs) bun src/cli/bin.ts"
  }
}
```

**Key advantage**: Bun executes TypeScript directly, so there is no need for `tsx`. The
`scripts/git-version.mjs` script works unchanged since it uses only Node.js built-in
modules which Bun supports.

**Assessment**: Identical pattern, simpler execution.
No `tsx` dependency needed.

* * *

### 8. Testing

#### Bun Test Runner

**Status**: Recommended (with caveats)

**Details**:

Bun ships with a built-in test runner that is API-compatible with Jest/Vitest.
It is extremely fast—roughly 2x faster than Node’s built-in test runner and
significantly faster than Jest or Vitest.

**Key features**:

- Zero-config: works out of the box with TypeScript

- Jest-compatible API (`describe`, `it`, `expect`, `mock`, etc.)

- Watch mode with HMR (re-runs only affected tests)

- Snapshot testing

- Code coverage (built-in, `--coverage`)

- Lifecycle hooks (`beforeAll`, `afterAll`, `beforeEach`, `afterEach`)

**Running tests**:

```bash
bun test                    # Run all tests (shared global, fastest for pure suites)
bun test --isolate          # Isolate each test file in a fresh global
bun test --parallel         # Run files across CPU cores (implies --isolate)
bun test --shard=1/4        # Deterministic CI sharding (combine with --timings)
bun test --watch            # Watch mode
bun test --coverage         # With coverage
bun test --timeout 10000    # Custom timeout
```

**Test file patterns**: `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx`, or files
in `__tests__/` directories.

**Example test**:

```typescript
import { describe, it, expect, mock } from 'bun:test';
import { processData } from '../src/index.ts';

describe('processData', () => {
  it('handles valid input', () => {
    expect(processData({ key: 'value' })).toEqual({ key: 'VALUE' });
  });

  it('throws on invalid input', () => {
    expect(() => processData(null)).toThrow('Invalid input');
  });
});
```

**Test isolation, parallelism, and sharding (Bun 1.4+)**:

- Plain `bun test` runs files sequentially in a shared global (fastest for small pure
  suites, though side effects can leak across files).
- `bun test --isolate` gives every test file a fresh global object.
- `bun test --parallel` runs test files across worker processes (one per CPU core by
  default) and **implies `--isolate`** (pass `--parallel --no-isolate` to opt out).
- `bun test --shard=i/n` splits test files deterministically across CI machines (pair
  with `--timings` to balance shards by duration).

**Known limitations**:

- Less mature IDE integration than Vitest

- No browser mode or Vitest-style type testing (`expectTypeOf`)

**Fake timers** (added in Bun v1.3.4, Dec 2025):

Bun’s test runner supports Jest-compatible fake timers via `jest.useFakeTimers()`,
`jest.advanceTimersByTime(ms)`, and `jest.useRealTimers()`. The system time mock
(`setSystemTime` from `bun:test`) has been available longer.
Bun v1.3.6 added further compatibility fixes for `@testing-library/react` fake timer
detection.

**Comparison with Vitest / Node test runner**:

| Criteria | Bun test | Vitest 5 | Node test runner |
| --- | --- | --- | --- |
| Speed | Fastest | Fast | Fast |
| Setup | Zero-config | Requires install + config | Zero-config (Node 24/26 LTS) |
| TypeScript | Native | Via Vite transform | Native type stripping (Node 24+) |
| API | Jest-compatible | Jest-compatible | Node-native API |
| Watch mode | HMR-based | HMR-based | File-system based |
| Isolation | Shared by default; per-file with `--isolate` or `--parallel` | Isolated by default | Isolated |
| Sharding | Built-in (`--shard=i/n`) | Built-in (`--shard`) | Manual |
| Fake timers | Jest-compatible (v1.3.4+) | Full support | Full support |
| Coverage | Built-in | Built-in (v8/istanbul) | Built-in |
| IDE support | Basic | Excellent (VS Code) | Moderate |
| Ecosystem | Growing | Mature (browser mode, type testing) | Node-native |

**Assessment**: With fake timers, `--isolate`, `--parallel`, and `--shard`, `bun test`
covers nearly every backend and CLI testing need out of the box.
Use `bun test --parallel` (or `bun test --isolate`) in CI to prevent cross-file state
leaks.
Reach for Vitest 5 when you need browser mode, type-level tests, or strict Node.js
runtime parity.

**References**:

- [Bun Test Runner](https://bun.sh/docs/cli/test)

- [Comparing Test Frameworks: Jest vs Vitest vs Bun](https://dev.to/kcsujeet/your-tests-are-slow-you-need-to-migrate-to-bun-9hh)

- [Node Test Runner vs Bun Test Runner](https://dev.to/boscodomingo/node-test-runner-vs-bun-test-runner-with-typescript-and-esm-44ih)

* * *

#### Golden/CLI Testing with tryscript

**Status**: Recommended for CLI tools

**Details**:

For CLI tools, `bun test` covers unit tests but doesn’t validate end-to-end CLI behavior
(argument parsing, output formatting, exit codes).
Use [tryscript](https://github.com/jlevy/tryscript) for golden/snapshot testing of CLI
output.

**Setup**:

```bash
bun add -d tryscript
```

**Dual-test pattern** (`package.json`):

```json
{
  "scripts": {
    "test": "bun test && tryscript run tests/cli.tryscript.md",
    "test:unit": "bun test",
    "test:golden": "tryscript run tests/*.tryscript.md"
  }
}
```

This ensures `bun run test` runs both unit tests and golden tests.
Developers can also run them separately during development.

**Example golden test** (`tests/cli.tryscript.md`):

````markdown
# CLI Golden Tests

## Help output

```shell
$ my-cli --help
Usage: my-cli [options] [command]
...
```

## Version output

```shell
$ my-cli --version
0.1.0
```
````

**Assessment**: Golden tests are especially valuable for CLI tools where output
stability matters. They catch regressions in help text, formatting, and argument parsing
that unit tests may miss.
The `tryscript` tool uses Markdown files as test cases, making them easy to read and
maintain.

**References**:

- [tryscript](https://github.com/jlevy/tryscript)

* * *

### 9. Code Formatting and Linting

#### Biome

**Status**: Recommended

**Details**:

Biome is an all-in-one formatter and linter written in Rust.
It replaces both Prettier and ESLint with a single tool, aligning well with the Bun
ecosystem’s philosophy of consolidation and speed.
This section implements Profile B of the shared quality floor defined in
[TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md).

**Key advantages**:

- **10–25x faster** than ESLint + Prettier combined

- **Single configuration file** (`biome.json`) instead of `.prettierrc` +
  `eslint.config.js`

- **Single binary** instead of 127+ npm packages

- **97% Prettier-compatible** formatting

- **300+ lint rules** including type-aware linting via the `types` rule domain (v2.0+,
  without requiring `tsc`)

- **Built-in migration** from ESLint and Prettier configs

- **v2.6.x** includes the `types` rule domain (powering nursery promise rules
  `noFloatingPromises`, `noMisusedPromises`, `useAwaitThenable`), HTML support
  (`html.experimentalFullSupportEnabled`), and evolving Markdown support

**Installation**:

```bash
bun add -d @biomejs/biome
```

**Canonical `biome.json`** (single source of truth for the full production config):

```json
{
  "$schema": "https://biomejs.dev/schemas/2.6.10/schema.json",
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "ignoreUnknown": true,
    "includes": [
      "**",
      "!!**/dist",
      "!!**/node_modules",
      "!!**/bun.lock",
      "!!**/.tbd",
      "!**/*.d.ts",
      "!**/*.d.mts"
    ]
  },
  "assist": { "actions": { "source": { "organizeImports": "on" } } },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100,
    "lineEnding": "lf"
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "single",
      "trailingCommas": "all",
      "semicolons": "always",
      "arrowParentheses": "always"
    }
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "correctness": {
        "noUnusedVariables": "error",
        "noUnusedImports": "error",
        "noUnusedFunctionParameters": "error",
        "useExhaustiveDependencies": "warn"
      },
      "suspicious": {
        "noExplicitAny": "warn",
        "noConfusingVoidType": "error"
      },
      "style": {
        "useBlockStatements": "error",
        "useConst": "error",
        "noNonNullAssertion": "warn",
        "useImportType": "error"
      },
      "complexity": {
        "noForEach": "warn"
      },
      "nursery": {
        "noFloatingPromises": "error",
        "noMisusedPromises": "error",
        "useAwaitThenable": "error"
      }
    }
  },
  "overrides": [
    {
      "includes": ["**/*.test.ts", "**/*.spec.ts", "**/tests/**/*.ts"],
      "linter": {
        "rules": {
          "suspicious": {
            "noExplicitAny": "off"
          }
        }
      }
    },
    {
      "includes": ["**/scripts/**/*.ts"],
      "linter": {
        "rules": {
          "suspicious": {
            "noExplicitAny": "off"
          }
        }
      }
    }
  ]
}
```

**Key configuration notes**:

- **`files.ignore` was removed in Biome v2.0**—do not use it.
  Use `files.includes` with negation patterns instead.
- **Use `!!` (force-ignore) for build/vendor/lockfile directories**: A single `!`
  excludes files from formatting and linting, but Biome’s scanner can still index them
  when rules in the `project` or `types` domains are enabled.
  A leading `!!` (`"!!**/dist"`, `"!!**/node_modules"`, `"!!**/bun.lock"`,
  `"!!**/.tbd"`) prevents the scanner from indexing those paths entirely.
- **The promise rules use Biome’s `types` domain and remain in `nursery` in v2.6.x**, so
  they must be enabled explicitly.
  Pin the Biome version and re-verify on upgrade.
  `tsc --noEmit` does not diagnose floating promises, so these rules are the only static
  promise floor in a Biome-only TypeScript project; checked-JavaScript projects add the
  minimal typescript-eslint promise overlay from
  [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md).
- **`useBlockStatements: "error"` is the braces floor**: mandatory braces on every
  control statement. The recommended preset does **not** include it, so omitting this
  line means no braces enforcement at all.
  Its auto-fix is classed unsafe (it rewrites statements into blocks), so local fixing
  uses `biome check --write --unsafe` while CI stays verify-only with
  `biome ci --error-on-warnings`. This mirrors `curly: ['error', 'all']` in ESLint; see
  `typescript-lint-format-rules` for the full cross-toolchain floor.
- **VCS integration**:
  `"vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true }` tells Biome
  to respect `.gitignore` for file exclusion, reducing config duplication.
- **Import organization**: In Biome 2.x, the top-level `"organizeImports"` key was
  replaced by `"assist": { "actions": { "source": { "organizeImports": "on" } } }`.
- **`ignoreUnknown: true`**: Prevents Biome from erroring on file types it doesn’t
  support (e.g., images, binaries).
- **`useImportType: "error"`**: Enforces `import type` for type-only imports, aligning
  with `verbatimModuleSyntax` in TypeScript.

**Scripts** (root `package.json`):

```json
{
  "scripts": {
    "format": "biome format --write . && bun run format:md",
    "format:check": "biome format . && bun run format:md:check",
    "format:md": "uvx --isolated --exclude-newer \"14 days\" flowmark@0.8.0 --auto .",
    "format:md:check": "uvx --isolated --exclude-newer \"14 days\" flowmark@0.8.0 --check .",
    "lint": "biome check --write --unsafe . && bun run typecheck",
    "lint:check": "biome ci --error-on-warnings . && bun run typecheck",
    "check": "biome check --write --unsafe .",
    "check:ci": "biome ci --error-on-warnings .",
    "ci:quality": "bun run check:ci && bun run format:md:check && bun run typecheck"
  }
}
```

*(If `flowmark` is installed locally at a pinned version, invoke `flowmark` directly
instead of `uvx --isolated --exclude-newer "14 days" flowmark@0.8.0`. Place generated
Markdown exclusions in `.flowmarkignore` so `format:md:check` and local hooks agree; see
Section 11.)*

**Biome `check` vs `ci`**: `biome check` runs formatting and linting in a single pass.
Use `biome check --write --unsafe .` for local development (auto-fixes formatting,
imports, and `useBlockStatements`) and `biome ci --error-on-warnings .` for CI
(verify-only, cleaner output for CI logs).
The `--error-on-warnings` flag is required for the zero-warning gate: without it, both
`biome check` and `biome ci` exit zero on warnings, and this config deliberately keeps
some rules at `warn` severity.
The flag makes those warnings fail the gate while staying softer in-editor.

**Comparison with Prettier + ESLint**:

| Criteria | Biome 2.6 | Prettier + ESLint |
| --- | --- | --- |
| Speed | 10–25x faster | Baseline |
| Config files | 1 (`biome.json`) | 2–4 files |
| npm packages | 1 | 5–10+ (with plugins) |
| Type-aware linting | Built-in `types` domain (v2.0+) | ESLint + typescript-eslint |
| Language support | JS/TS/JSON/CSS + HTML (`experimentalFullSupportEnabled`) + experimental Markdown | Broader (full HTML, Markdown, SCSS, YAML, etc.) |
| Plugin ecosystem | Growing (v2.x GritQL plugins) | Mature (decade of plugins) |
| IDE support | Good (VS Code, JetBrains) | Excellent |
| Prettier compatibility | 97% | 100% (is Prettier) |

**Known limitations**:

- HTML support is gated behind `html.experimentalFullSupportEnabled`, and Markdown
  formatting is newer than dedicated tools—keep pinned `flowmark` for Markdown
  formatting (and Prettier only if you need YAML/SCSS formatting)

- Younger plugin ecosystem than ESLint

- Missing some specialized ESLint plugins (security, custom architectural rules)

**Assessment**: Biome is the natural choice for a full-Bun ecosystem, with dramatically
less configuration and better performance than Prettier + ESLint.
Be honest about the promise floor: `tsc --noEmit` checks types but does not diagnose
floating promises, and tests are not a static guarantee, so the `types`-domain nursery
rules above are the only static promise safety in a Biome-only TypeScript project—and
they do not cover plain JavaScript (use the typescript-eslint overlay from
`typescript-lint-format-rules` for checked JS). Keep the strict `tsc --noEmit` gate and
`flowmark --check` alongside `biome ci --error-on-warnings` in `ci:quality`.

**References**:

- [Biome Documentation](https://biomejs.dev/)

- [Biome vs ESLint + Prettier: The 2025 Linting Revolution](https://medium.com/better-dev-nextjs-react/biome-vs-eslint-prettier-the-2025-linting-revolution-you-need-to-know-about-ec01c5d5b6c8)

- [Migrating from Prettier and ESLint to BiomeJS](https://blog.appsignal.com/2025/05/07/migrating-a-javascript-project-from-prettier-and-eslint-to-biomejs.html)

* * *

### 10. CI/CD Configuration

Every GitHub Actions workflow below follows
[`ci-and-gates-rules`](ci-and-gates-rules.md),
[`release-engineering-rules`](release-engineering-rules.md), and
[`supply-chain-hardening`](supply-chain-hardening.md):

- **Pin every Action to a full 40-hex commit SHA**
  (`<owner>/<repo>@<40-hex-sha> # vX.Y.Z`)—mutable version tags (`@v6`, `@v2`) are a
  supply-chain risk. Resolve exact SHAs when copying these workflows into a repository
  (e.g., via `gh api` or Dependabot/Renovate).
- **Pin exact toolchain versions** (`bun-version: '1.4.5'`, never
  `bun-version: latest`).
- **Set `persist-credentials: false`** on every `actions/checkout` step.
- **Set workflow-level `permissions: { contents: read }`** and grant write or OIDC
  permissions only on the dedicated protected publish job.
- **Set `concurrency`** (cancel-in-progress on PR/CI runs; `cancel-in-progress: false`
  on release runs) and **`timeout-minutes`** on every job.
- **Set `cache-mode: none`** on all release and release-artifact producer jobs so cached
  state can never alter published bytes.

#### GitHub Actions: CI Workflow

**Status**: Recommended

**`.github/workflows/ci.yml`** (basic single-job CI with full quality, publint, and
audit gates):

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      - run: bun install --frozen-lockfile

      - run: bun run check:ci
      - run: bun run format:md:check
      - run: bun run typecheck
      - run: bun run build
      - run: bun run publint
      - run: bun audit --audit-level=moderate
      - run: bun run test
```

*(Ensure `uv` is available on the runner—GitHub-hosted Ubuntu runners include `uv` or
install it via a SHA-pinned `astral-sh/setup-uv` step—so `format:md:check` runs pinned
`flowmark@0.8.0 --check .`.)*

**Cross-platform CI with separate lint/audit and test jobs** (recommended for CLI
tools):

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  lint:
    name: Lint, Typecheck & Audit
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      - run: bun install --frozen-lockfile
      - run: bun run ci:quality
      - run: bun run build
      - run: bun run publint
      - run: bun audit --audit-level=moderate

  test:
    name: Test (${{ matrix.os }})
    runs-on: ${{ matrix.os }}
    timeout-minutes: 20
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      - run: bun install --frozen-lockfile
      - run: bun run build
      - run: bun run --filter '*' test
```

**`biome ci` vs `biome check`**: Use `biome ci --error-on-warnings .` (via
`"check:ci": "biome ci --error-on-warnings ."`) in CI workflows instead of
`biome check .`. The `biome ci` command is verify-only—it errors on formatting issues
rather than fixing them, and produces cleaner output for CI logs—and
`--error-on-warnings` makes warning-severity rules fail the gate too, which is what the
zero-warning floor requires.
Use `biome check --write --unsafe .` for local development and
`biome ci --error-on-warnings .` in CI.

**Key differences from pnpm CI**:

| Aspect | pnpm CI | Bun CI |
| --- | --- | --- |
| Setup action | `pnpm/action-setup@<40-hex-sha> # v6.1.1` + `actions/setup-node@<40-hex-sha> # v7.2.0` | `oven-sh/setup-bun@<40-hex-sha> # v2.2.0` (one action for CI) |
| Install | `pnpm install --frozen-lockfile` | `bun install --frozen-lockfile` |
| Lockfile | `pnpm-lock.yaml` (YAML) | `bun.lock` (JSONC, text-based since Bun 1.2) |
| Lint + format | Separate `format:check` + `lint:check` | Single `biome ci --error-on-warnings .` (+ `flowmark --check` for Markdown) |
| Node.js setup | Required in CI & release | Not required in CI; still required in OIDC release jobs for `npm publish --provenance` |

**Assessment**: Bun CI is simpler—one setup action instead of two, and a single Biome
check command instead of separate Prettier and ESLint steps.
The text-based `bun.lock` (since Bun 1.2) is diffable in PRs, on par with
`pnpm-lock.yaml`.

**References**:

- [Bun CI/CD Guide](https://bun.sh/docs/guides/runtime/cicd)

- [oven-sh/setup-bun](https://github.com/oven-sh/setup-bun)

* * *

#### GitHub Actions: Release Workflow (Changesets)

**Status**: Recommended for multi-package monorepos

**`.github/workflows/release.yml`**:

Keep caching disabled (`cache-mode: none`) for every release job, keep workflow-level
permissions read-only, and split read-only validation from the environment-protected
release job per [`release-engineering-rules`](release-engineering-rules.md).

```yaml
name: Release

on:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false

# Disable Actions caches for every release step so cached state cannot alter artifacts.
cache-mode: none

jobs:
  validate:
    name: Validate Release Candidate
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
    cache-mode: none
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      - run: bun install --frozen-lockfile
      - run: bun run ci:quality
      - run: bun run build
      - run: bun run publint
      - run: bun audit --audit-level=moderate
      - run: bun run test

  release:
    name: Version PR or Publish
    needs: validate
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: npm-release
    permissions:
      contents: write
      pull-requests: write
      id-token: write # Required for npm OIDC trusted publishing & provenance
    cache-mode: none
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      # Node.js is required for `npm publish --provenance` OIDC trusted publishing
      - uses: actions/setup-node@<40-hex-sha> # v7.2.0
        with:
          node-version: '24'
          registry-url: 'https://registry.npmjs.org'

      - run: bun install --frozen-lockfile

      - name: Create Release PR or Publish
        id: changesets
        uses: changesets/action@<40-hex-sha> # v2.1.2
        with:
          version: bun run version-packages
          publish: bun run release:changesets
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

**Important**:

- `version` must run `bun run version-packages` (`changeset version && bun install`,
  never `bun update`).
- `publish` runs `bun run release:changesets`, which packs via `bun pm pack`, publishes
  tarballs via `npm publish <tarball> --provenance --access public` (through
  `scripts/publish-packages.ts`), and then runs `bun run changeset tag`.
- Configure npm Trusted Publishing for the `npm-release` GitHub Environment so no
  long-lived `NPM_TOKEN` secret is needed (only add a short-lived bootstrap token while
  initially publishing a brand-new package name).

**Assessment**: Slightly more complex than the pnpm release workflow because
`bun publish` does not support provenance yet, but cleanly separates validation from
environment-protected OIDC publication.

* * *

#### Alternative: Tag-Triggered OIDC Release Workflow

**Status**: Recommended (especially for single-package repos or manual release timing)

**Details**:

Instead of `changesets/action`, a tag-triggered workflow cuts releases from immutable
`v*` tags with npm OIDC trusted publishing and provenance attestation.

> **When to prefer this over Changesets (LLM-era note):** For a **single published
> package**, Changesets’ main wins (multi-package coordination, per-PR changelog
> accumulation) mostly evaporate while its ceremony stays—and Bun adds the extra
> `workspace:*` workarounds above.
> When releases are cut by an agent/maintainer who assembles notes from clean
> conventional commits at release time (see `release-notes-guidelines`), tag-triggered
> publishing is simpler: clean commits → bump + `## X.Y.Z` CHANGELOG section → tag →
> auto-publish. Keep Changesets when you publish several interdependent packages or want
> contributors to declare intent in each PR.

**Why two jobs (`build` → `publish`) and `bun pm pack` + `npm publish --provenance`**:

- **Do NOT call `bun publish` with `NPM_CONFIG_PROVENANCE=true`**: `bun publish` rejects
  provenance flags/env vars with an error.
  Packing tarballs once in the read-only `build` job via `bun pm pack` resolves
  `workspace:*` and `catalog:` references, and promoting those exact validated tarballs
  into the protected `publish` job via
  `npm publish <tarball> --provenance --access public` guarantees that npm publishes the
  exact bytes validated in CI with cryptographic OIDC provenance.
- **No `changeset tag` in tag-triggered workflows**: the `v*` tag already triggered this
  workflow; `publish-packages.ts` never calls `changeset tag` and never masks failures
  with `|| true`.
- **Cross-platform TypeScript changelog extraction**: avoid GNU-only shell pipelines
  like `awk ... | head -n -1` (which fails on BSD/macOS and masks errors with
  `|| true`). Use a checked-in, unit-tested `scripts/extract-changelog.ts`.

**`.github/workflows/release.yml`**:

```yaml
name: Release

on:
  push:
    tags:
      - 'v*'

permissions:
  contents: read

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false

# Disable Actions caches for every release step so cached state cannot alter artifacts.
cache-mode: none

jobs:
  build:
    name: Validate & Pack Artifacts
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
    cache-mode: none
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      - run: bun install --frozen-lockfile
      - run: bun run ci:quality
      - run: bun run build
      - run: bun run publint
      - run: bun audit --audit-level=moderate
      - run: bun run test

      - name: Pack npm tarballs (resolves workspace:* and catalog:)
        run: bun run pack-packages

      - name: Extract release notes
        env:
          TAG_NAME: ${{ github.ref_name }}
        run: |
          VERSION="${TAG_NAME#v}"
          bun run scripts/extract-changelog.ts "$VERSION" > release-artifacts/release-notes.md

      - name: Upload validated release artifacts
        uses: actions/upload-artifact@<40-hex-sha> # v7.0.2
        with:
          name: release-artifacts
          path: release-artifacts/
          retention-days: 7

  publish:
    name: Publish to npm & GitHub Releases
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 15
    environment: npm-release
    permissions:
      contents: write
      id-token: write # Required for npm OIDC trusted publishing & provenance
    cache-mode: none
    steps:
      - uses: actions/checkout@<40-hex-sha> # v7.0.1
        with:
          persist-credentials: false

      - uses: oven-sh/setup-bun@<40-hex-sha> # v2.2.0
        with:
          bun-version: '1.4.5'

      # Node.js is required for `npm publish --provenance` OIDC trusted publishing
      - uses: actions/setup-node@<40-hex-sha> # v7.2.0
        with:
          node-version: '24'
          registry-url: 'https://registry.npmjs.org'

      - name: Download validated release artifacts
        uses: actions/download-artifact@<40-hex-sha> # v8.0.2
        with:
          name: release-artifacts
          path: release-artifacts

      - name: Publish tarballs to npm with OIDC provenance
        run: bun run scripts/publish-packages.ts --from-dir release-artifacts

      # Runs only after npm publish succeeds (no `|| true` masking failures)
      - name: Create GitHub Release
        uses: softprops/action-gh-release@<40-hex-sha> # v3.0.5
        with:
          body_path: release-artifacts/release-notes.md
          prerelease: ${{ contains(github.ref_name, '-') }}
```

**Checked-in `scripts/extract-changelog.ts`** (cross-platform, unit-testable, no GNU
`head -n -1`):

```typescript
// scripts/extract-changelog.ts
// Extracts the `## X.Y.Z` section from CHANGELOG.md (root or packages/*/CHANGELOG.md).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function extractSection(markdown: string, version: string): string | null {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const heading = new RegExp(`^## \\s*(?:\\[?v?${escaped}\\]?)(?:\\s|$)`, 'm');
  const match = heading.exec(markdown);
  if (!match) {
    return null;
  }
  const rest = markdown.slice(match.index);
  const nextHeading = rest.slice(match[0].length).search(/^## /m);
  const section = nextHeading >= 0 ? rest.slice(0, match[0].length + nextHeading) : rest;
  return section.trim();
}

if (import.meta.main) {
  const version = process.argv[2];
  if (!version) {
    console.error('Usage: bun run scripts/extract-changelog.ts <version>');
    process.exit(1);
  }
  const candidates = ['CHANGELOG.md'];
  if (existsSync('packages')) {
    for (const entry of readdirSync('packages', { withFileTypes: true })) {
      if (entry.isDirectory()) {
        candidates.push(join('packages', entry.name, 'CHANGELOG.md'));
      }
    }
  }
  const sections: string[] = [];
  for (const file of candidates) {
    if (!existsSync(file)) {
      continue;
    }
    const section = extractSection(readFileSync(file, 'utf8'), version);
    if (section) {
      sections.push(section);
    }
  }
  console.log(sections.length > 0 ? sections.join('\n\n') : `Release v${version}`);
}
```

**Release process with tag-triggered workflow**:

1. Bump version(s) in `package.json` and update `CHANGELOG.md` (either manually or via
   `bun run changeset && bun run version-packages`).
2. Commit the version bump and changelog update.
3. `git tag vX.Y.Z && git push origin vX.Y.Z`—triggers the release workflow.

**Key requirements**:

- `id-token: write` permission scoped strictly to the protected `publish` job.
- Node.js (`24` or `26` LTS) in the `publish` job because `npm publish --provenance`
  handles OIDC trusted publishing and attestation generation (`bun publish` rejects
  provenance).
- Protected `npm-release` GitHub Environment configured as a Trusted Publisher on
  npmjs.com (restricting deployments to `v*` tags).

**Comparison with Changesets Action**:

| Aspect | Changesets Action | Tag-Triggered OIDC |
| --- | --- | --- |
| Trigger | Push to `main` | Push of `v*` tag |
| PR creation | Automatic “Version Packages” PR | Manual (or local `changeset version`) |
| npm provenance | Supported via `bun pm pack` + `npm publish --provenance` | Built-in via two-job `build` → `publish` OIDC promotion |
| GitHub Release | Manual / separate step | Automatic (only after npm publish succeeds) |
| Control | More automated | Explicit tag authority |
| Complexity | Simpler for multi-package coordination | Cleaner for single-package repos and immutable artifact promotion |

**Assessment**: Tag-triggered two-job OIDC releases are the cleanest choice when you
want build-once artifact promotion, cryptographic npm provenance, automatic GitHub
Releases, and explicit tag control.

* * *

### 11. Git Hooks and Local Validation

#### Lefthook with Biome

**Status**: Recommended

**Details**:

Lefthook runs Biome and flowmark sequentially on staged files at commit time and runs
the full verify-only gate (`ci:quality`, `build`, `test`) sequentially at push time,
matching the hook contract in
[TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md).

**Installation**:

```bash
bun add -d lefthook
bun run lefthook install
```

**Canonical `lefthook.yml`** (single source of truth):

```yaml
# lefthook.yml
# Pre-commit: Fast sequential auto-fix on staged files (target: 2-5 seconds)
# Pre-push: Full verify-only quality gate, build, and test (with GIT_DIR scrubbed)

pre-commit:
  # Sequential, NOT parallel: stage_fixed jobs each run `git add` and contend on
  # .git/index.lock if parallel. Lefthook also only honors `priority` when
  # parallel is false (or piped is true).
  parallel: false

  commands:
    # Format + lint with pinned local Biome (~200ms)
    # `--unsafe` enables auto-fix for `useBlockStatements` (braces floor).
    check:
      glob: '*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}'
      run: bun run biome check --write --unsafe {staged_files}
      stage_fixed: true
      priority: 1

    # Format Markdown with pinned flowmark (~500ms)
    # Lefthook v2 uses glob lists for `exclude` (v1 regexp syntax was removed).
    format-md:
      glob: '*.md'
      exclude:
        - '.tbd/**'
        - '.claude/skills/**'
        - 'AGENTS.md'
      run: uvx --isolated --exclude-newer "14 days" flowmark@0.8.0 --auto {staged_files}
      stage_fixed: true
      priority: 2

    # Workspace typecheck (~2s; uses root script rather than bare root `tsc`)
    typecheck:
      glob: '*.{ts,tsx,mts,cts}'
      run: bun run typecheck
      priority: 3

pre-push:
  # Sequential, NOT parallel: build must finish before tests run.
  parallel: false

  commands:
    # Scrub GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE/GIT_COMMON_DIR before running
    # hook commands so tests spawning `git` in temp dirs (especially from linked
    # worktrees) cannot redirect into the parent repository.
    quality:
      run: bun run scripts/scrub-git-env.ts bun run ci:quality
      priority: 1

    build:
      run: bun run scripts/scrub-git-env.ts bun run build
      priority: 2

    test:
      run: bun run scripts/scrub-git-env.ts bun run test
      priority: 3
```

**Checked-in `scripts/scrub-git-env.ts`**:

```typescript
// scripts/scrub-git-env.ts
// Runs a command with git hook environment variables removed so subprocesses
// operating on temporary git fixtures never mutate the real repository.
const GIT_HOOK_VARS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
];

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd) {
  console.error('Usage: bun run scripts/scrub-git-env.ts <command> [args...]');
  process.exit(1);
}

const env = { ...process.env };
for (const key of GIT_HOOK_VARS) {
  delete env[key];
}

const proc = Bun.spawnSync([cmd, ...rest], {
  env,
  stdin: 'inherit',
  stdout: 'inherit',
  stderr: 'inherit',
});
process.exit(proc.exitCode);
```

**Key details**:

- **Never use unpinned `bunx` or `uvx flowmark@latest` in hooks**: `bun run biome`
  resolves the pinned local `node_modules/.bin/biome` binary and fails if absent;
  `uvx --isolated --exclude-newer "14 days" flowmark@0.8.0` (or a locally installed
  pinned `flowmark`) pins the exact Markdown formatter version.
- **Lefthook v2 `exclude` uses glob lists, not regexps**: v1 regexp `exclude` strings
  were removed in Lefthook v2.
- **`.flowmarkignore` vs.
  `exclude:`**: If you keep exclusions in `.flowmarkignore` instead of repeating them in
  `lefthook.yml`, run flowmark against `.` (keeping `glob: '*.md'` as the trigger)
  rather than `{staged_files}`—because flowmark resolves `.flowmarkignore` relative to
  its target argument.
  Pick one exclusion mechanism and match the run target to it (see
  [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md)).
- **`GIT_DIR` scrubbing in `pre-push`**: Git exports `GIT_DIR` into hooks (always when
  pushing from linked worktrees).
  Without scrubbing, any test that runs `git` inside a temp directory will silently
  target your real repository.

**Assessment**: Sequential hooks with pinned local tools eliminate `.git/index.lock`
races, build-vs-test races, and worktree `GIT_DIR` corruption while keeping pre-commit
fast and pre-push identical to CI.

* * *

### 12. Standalone Executable Compilation

#### Bun Compile

**Status**: Unique Capability

**Details**:

Bun can compile TypeScript/JavaScript into standalone executables that include the Bun
runtime. This is a capability not available in the pnpm/Node.js ecosystem without
third-party tools like `pkg` (deprecated) or `vercel/pkg`.

**Basic usage**:

```bash
bun build --compile ./src/bin.ts --outfile myapp
```

**Cross-compilation**:

```bash
# Build for Linux x64 from any platform
bun build --compile --target=bun-linux-x64 ./src/bin.ts --outfile myapp

# Build for Windows
bun build --compile --target=bun-windows-x64 ./src/bin.ts --outfile myapp.exe

# Build for macOS ARM
bun build --compile --target=bun-darwin-arm64 ./src/bin.ts --outfile myapp
```

**Via Bunup config**:

```typescript
import { defineConfig } from 'bunup';

export default defineConfig({
  entry: 'src/bin.ts',
  compile: true, // Compile for current platform
});

// Or cross-compile:
export default defineConfig({
  entry: 'src/bin.ts',
  compile: {
    target: 'bun-linux-x64',
    outfile: './bin/myapp',
  },
});
```

**Embedding assets**:

Use the `with { type: 'file' }` import attribute so Bun embeds the file into the
compiled binary and resolves its virtual `/$bunfs/...` path at runtime (do **not**
concatenate `import.meta.dir + '/config.json'`, which breaks inside standalone
executables):

```typescript
import configPath from './config.json' with { type: 'file' };

const config = await Bun.file(configPath).text();
```

**Available targets**:

| Target | Architecture |
| --- | --- |
| `bun-linux-x64` | Linux x86_64 |
| `bun-linux-arm64` | Linux ARM64 |
| `bun-darwin-x64` | macOS Intel |
| `bun-darwin-arm64` | macOS Apple Silicon |
| `bun-windows-x64` | Windows x86_64 |

**Optimization flags**:

```bash
# Reduce startup time (not binary size) with bytecode pre-compilation
bun build --compile --bytecode --minify ./src/bin.ts --outfile myapp

# Minify source to reduce embedded code size
bun build --compile --minify --sourcemap ./src/bin.ts --outfile myapp
```

**Known limitations**:

- Binary size starts at ~50–100MB (includes Bun runtime).
  This is an open issue ([#5854](https://github.com/oven-sh/bun/issues/5854)).

- Embedded directory support is beta-quality

- The executable is Bun-runtime-specific (not a true native binary like Go/Rust)

**Comparison with other distribution methods**:

| Method | Size | Runtime needed | Cross-platform | Speed |
| --- | --- | --- | --- | --- |
| npm publish | Small (~KB) | Node.js or Bun | Yes | Startup depends on runtime |
| `bun --compile` | ~50–100MB | None | Cross-compile | Fast startup |
| Go binary | ~10–20MB | None | Cross-compile | Fast startup |
| Rust binary | ~5–15MB | None | Cross-compile | Fast startup |

**Assessment**: Bun’s compile feature is valuable for distributing CLI tools to users
who don’t have Node.js or Bun installed.
The binary size is the main downside.
This is a unique advantage that the pnpm ecosystem does not offer natively.

**References**:

- [Bun Single-file Executables](https://bun.sh/docs/bundler/executables)

- [Bunup Compile Documentation](https://bunup.dev/docs/advanced/compile.html)

- [Bun Cross-Compilation](https://developer.mamezou-tech.com/en/blogs/2024/05/20/bun-cross-compile/)

* * *

### 13. Dependency Upgrade Management

**Status**: Recommended

**Details**:

npm-check-updates (`ncu`) works with Bun.
Install `npm-check-updates` as a pinned `devDependency` in root `package.json` and
invoke its local binary via `bun run ncu` (never unpinned `bunx npm-check-updates`,
which violates `supply-chain-hardening` Rule 6). **All upgrade commands must honor the
14-day package-age rule**—see [Supply-Chain Mitigation](#supply-chain-mitigation) for
the rationale and exception process.
`ncu` (`^23.1.1`) enforces this at upgrade-selection time via `--cooldown 14`, while
root `bunfig.toml` (`minimumReleaseAge = 1209600`) enforces the same 14-day cool-off at
install/resolution time across direct and transitive dependencies.

**Root `package.json` scripts**:

```json
{
  "scripts": {
    "upgrade:check": "bun run ncu --cooldown 14 --format group",
    "upgrade": "bun run ncu --cooldown 14 --target minor -u && bun install && bun run test",
    "upgrade:major": "bun run ncu --cooldown 14 --target latest --interactive --format group"
  }
}
```

**Note on npm-check-updates v22+/v23**: Pure ESM, named imports only
(`import { run } from 'npm-check-updates'`), and config files must be `.ncurc.cjs` (not
`.ncurc.js`) in projects with `"type": "module"`. Always pass `--cooldown 14`.

**Assessment**: Identical workflow to pnpm, backed by both upgrade-time
(`ncu --cooldown 14`) and resolver-time (`bunfig.toml` `minimumReleaseAge = 1209600`)
enforcement.

* * *

### 14. CLI Development Workflow

#### Running CLI from Source

**Status**: Strongly Recommended

**Details**:

Bun natively executes TypeScript, eliminating the need for `tsx` entirely.

**The dual-script pattern** (simplified vs pnpm):

```json
{
  "scripts": {
    "cli-name": "bun packages/package-name/src/cli/bin.ts",
    "cli-name:bin": "bun packages/package-name/dist/bin.js"
  }
}
```

**Comparison with pnpm approach**:

| Aspect | pnpm (tsx) | Bun |
| --- | --- | --- |
| Dev command | `tsx packages/pkg/src/cli/bin.ts` | `bun packages/pkg/src/cli/bin.ts` |
| Extra dependency | `tsx` (~4.22.3) | None (built-in) |
| TypeScript support | Via esbuild transform | Native |
| Startup time | ~50ms | ~5ms |

**Assessment**: Bun eliminates the `tsx` dependency entirely.
One fewer devDependency, faster startup, simpler scripts.

* * *

### 15. Private Package Distribution

**Status**: Same as pnpm

**Details**:

Distribution options are identical:

1. **GitHub Packages** (recommended for teams)

2. **Direct GitHub install**: `bun add github:org/repo`—Bun has limited support for
   monorepo subdirectory installs (lagging behind pnpm)

3. **Local linking**: `bun link` works similarly to `pnpm link`

**Bun-specific option**: Standalone executables via `bun --compile` provide an
additional distribution path that bypasses package registries entirely.

* * *

### 16. Library/CLI Hybrid Packages

**Status**: Same as pnpm

**Details**:

The Node-free core pattern from the pnpm research applies identically.
Keep `node:` imports out of core library code and isolated to CLI-specific modules.

The only addition for Bun projects: you may also want to avoid Bun-specific APIs
(`Bun.file()`, `Bun.serve()`, etc.)
in core library code if the library needs to work in Node.js environments.

* * *

## Supply-Chain Mitigation

Supply-chain hardening applies to **every repo, not just new monorepos**, so the full
policy and hands-on enforcement live in a standalone guideline:
**`tbd guidelines supply-chain-hardening`**. It covers the cross-ecosystem 14-day
cool-off plus the Node/pnpm/Bun specifics—lifecycle-script allowlists, lockfile
discipline, `npm-check-updates --cooldown 14`, and CI audit gates.
Deeper background and the named-incident watch list:
<https://github.com/jlevy/supply-chain-hardening>.

**Bun specifics (Bun 1.3+ / 1.4+)**:

- **Native 14-day release-age gate in root `bunfig.toml` (required)**: Commit a root
  `bunfig.toml` with `[install]`, `linker = "isolated"`, `minimumReleaseAge = 1209600`
  (14 days in seconds), and `minimumReleaseAgeExcludes = []` (add entries only for
  documented first-party or approved exceptions per `supply-chain-hardening`). This
  protects both direct and transitive dependencies at resolution time.
- **Lifecycle scripts blocked by default**: Bun blocks dependency lifecycle scripts
  unless listed in `trustedDependencies` in `package.json`.
- **Lockfile and audit discipline**: Commit `bun.lock`, install with
  `bun install --frozen-lockfile`, run `bun audit --audit-level=moderate` in CI, and
  invoke pinned local binaries (`bun run ncu --cooldown 14`, `bun run biome`,
  `bun run publint`) rather than unpinned `bunx`.

* * *

## Comparative Analysis

### Full-Stack Tooling Comparison

| Concern | pnpm Monorepo | Bun Monorepo |
| --- | --- | --- |
| **Package manager** | pnpm | Bun |
| **Runtime** | Node.js (24/26 LTS) | Bun (1.4.x) |
| **Build tool** | tsdown | Bunup |
| **Test runner** | Node test / Vitest 5 | `bun test` (`--isolate`, `--parallel`, `--shard`) |
| **Formatter** | Prettier | Biome (+ pinned `flowmark` for Markdown) |
| **Linter** | ESLint | Biome |
| **Git hooks** | Lefthook | Lefthook |
| **Versioning** | Changesets | Changesets (`bun install` + `bun pm pack` + `npm publish --provenance`) |
| **Validation** | publint | publint |
| **Dev execution** | tsx / Node native TS | Bun (native TS) |
| **Native binaries** | N/A | `bun build --compile` |
| **CI setup** | 2 actions (pnpm + node) | 1 action for CI (`setup-bun`); add `setup-node` in OIDC release jobs |

### Complexity Comparison

| Aspect | pnpm | Bun | Winner |
| --- | --- | --- | --- |
| **Config file count** | 6–8 | 5–6 (including required `bunfig.toml`) | Bun |
| **devDependencies** | 10–15 | 5–8 | Bun |
| **Setup actions (CI)** | 2 | 1 (CI) / 2 (OIDC release) | Bun |
| **Lint + format config** | 2–4 files | 1 file (`biome.json`) | Bun |
| **Build config** | Equivalent | Equivalent | Tie |
| **Changesets + OIDC publish** | Works natively | Requires `bun pm pack` + `npm publish --provenance` | pnpm |
| **Dependency isolation** | Strict (`node_modules/.pnpm`) | Strict (`linker = "isolated"` default since Bun 1.3) | Tie |
| **Release-age gate** | Native (`minimumReleaseAge` in minutes) | Native (`minimumReleaseAge` in seconds in `bunfig.toml`) | Tie |
| **Lockfile diffability** | YAML (diffable) | JSONC (diffable since Bun 1.2) | Tie |
| **Ecosystem maturity** | Very mature | Rapidly maturing (Anthropic backing) | pnpm |
| **Test runner maturity** | Vitest 5 (browser mode, type testing) | `bun test` (fake timers, `--isolate`, `--parallel`, `--shard`) | Slight edge pnpm |

### Speed Comparison

| Operation | pnpm + Node.js | Bun | Improvement |
| --- | --- | --- | --- |
| Package install | Baseline | 2–10x faster | Bun |
| Build (tsdown vs Bunup) | ~200ms–1s | ~37ms | 5–25x (Bun) |
| Test execution | Baseline | ~2x faster | Bun |
| Lint + format | ~3–5s | ~200ms | 10–25x (Biome) |
| CI total | Baseline | Significantly faster | Bun |
| Dev server startup | ~50ms (tsx) | ~5ms | 10x (Bun) |

* * *

## Best Practices

1. **Enforce the 14-day package-age rule at both resolution and upgrade time**: commit a
   root `bunfig.toml` with `[install]`, `linker = "isolated"`, and
   `minimumReleaseAge = 1209600`; pin `npm-check-updates` as a `devDependency` and run
   `bun run ncu --cooldown 14`; run `bun audit --audit-level=moderate` in CI; declare
   `trustedDependencies` explicitly; commit `bun.lock`; and run
   `bun install --frozen-lockfile` in CI.

2. **Use Bun workspaces and catalogs** with `"workspaces"` (`packages`, `catalog`,
   `catalogs`) in root `package.json`. Use `--cwd` to target specific workspaces when
   adding dependencies.

3. **Enforce the full tsconfig floor** from
   [TypeScript and JavaScript Lint and Format Rules](./typescript-lint-format-rules.md)
   (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
   `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`,
   `forceConsistentCasingInFileNames`), install `@types/bun` with `"types": ["bun"]`
   (required in TS 6/7), and enable `isolatedDeclarations` for fast Bunup DTS emit.

4. **Use Bunup’s auto-exports** (`exports: true`) to keep `package.json` exports
   synchronized with build output, and separate CLI `bin` entries into their own array
   config with `banner: '#!/usr/bin/env bun'`, `dts: false`, and `clean: false`.

5. **Use Biome for formatting + linting** via a single `biome.json` using `!!`
   force-ignore for `dist`/`node_modules`/`bun.lock`/`.tbd`. Use
   `biome check --write --unsafe` locally and `biome ci --error-on-warnings` in CI for
   the zero-warning gate.

6. **Run `bun install` (never `bun update`) after `changeset version`** so `bun.lock`
   refreshes workspace versions without upgrading external dependencies unreviewed.

7. **Pack with `bun pm pack` and publish via
   `npm publish <tarball> --provenance --access public`** inside a checked-in,
   unit-tested script (`scripts/publish-packages.ts`) that verifies registry state
   explicitly. Never pass `NPM_CONFIG_PROVENANCE=true` to `bun publish`, never mask
   errors with `|| true`, and never invoke `changeset tag` inside a tag-triggered
   release workflow.

8. **Run CLI from source with `bun`** directly—no need for `tsx` or any TypeScript
   execution wrapper.

9. **Consider `bun build --compile`** for distributing CLI tools as standalone
   executables, embedding assets with `import path from './file' with { type: 'file' }`.

10. **Use `bun test --parallel` (or `--isolate`)** in CI for per-file isolation and
    `--shard=i/n` for multi-runner sharding.
    Switch to Vitest 5 only when you need browser mode, type-level testing, or strict
    Node.js runtime parity.

11. **Keep the root `package.json` private** with `"private": true` and only workspace
    tooling.

12. **Scope your package names** with `@scope/package-name` for GitHub Packages
    compatibility.

13. **Validate before publish** with pinned local `bun run publint` (never
    `bunx publint`) across all workspaces in CI and before every release.

14. **Use Lefthook sequentially (`parallel: false`)** in both `pre-commit` and
    `pre-push`, with Lefthook v2 glob-list `exclude`, pinned local binaries (`bun run`),
    and `GIT_DIR` scrubbing in `pre-push`.

15. **Add the `"bun"` export condition** to let Bun consumers import TypeScript source
    directly, bypassing compiled output.

16. **Use dynamic git-based versioning** for dev builds—the pattern works identically
    with Bun, and `bun` replaces `tsx` for script execution.

17. **Use `bun run ci:quality`** (`biome ci --error-on-warnings .` + pinned
    `flowmark --check` + `bun run typecheck`) identically in `pre-push` and CI.

18. **Consider ESM-only output** for Bun-native CLI tools and packages targeting modern
    Node.js (Node 24 Maintenance LTS / Node 26 Active LTS; or `>=22`). Only add CJS if
    specific consumers require it.

19. **Use pinned `flowmark`** (`uvx --isolated --exclude-newer "14 days" flowmark@0.8.0`
    or a locally installed pinned version—never `@latest`) for Markdown formatting in
    both pre-commit (`--auto`) and CI (`--check`).

20. **Add golden/CLI tests** with pinned `tryscript` alongside `bun test` for CLI
    tools—they catch regressions in help text, output formatting, and argument parsing.

21. **Harden every GitHub Actions workflow**: SHA-pin all actions, pin exact
    `bun-version`, set `persist-credentials: false`, workflow-level
    `permissions: { contents: read }`, `concurrency`, `timeout-minutes`, and
    `cache-mode: none` with two-job `build` → protected `publish` separation for
    releases.

* * *

## Open Research Questions

1. **Changesets + `bun publish` provenance**: As of late 2026, Changesets (`^3.1.0`)
   still has no native Bun workspace publishing support
   ([#1468](https://github.com/changesets/changesets/issues/1468),
   [oven-sh/bun#16074](https://github.com/oven-sh/bun/issues/16074)), and `bun publish`
   still rejects `--provenance` / `NPM_CONFIG_PROVENANCE=true`. Packing with
   `bun pm pack` and publishing tarballs via `npm publish --provenance` remains the
   required workaround for OIDC provenance.
   Monitor for native provenance support in `bun publish`.

2. ~~**Bun test runner: fake timers, isolation, and sharding**~~: **RESOLVED** across
   Bun 1.3.4–1.4.x. Fake timers, per-file isolation (`--isolate`), multi-process
   parallel runs (`--parallel`, implying `--isolate`), and CI sharding (`--shard=i/n`)
   are all built in. Remaining Vitest 5 advantages: browser mode and type-level tests.

3. ~~**Bun lockfile format**~~: **RESOLVED** in Bun 1.2. The text-based `bun.lock`
   (JSONC format) is diffable in code review and supported by GitHub rendering.
   The binary `bun.lockb` is deprecated.

4. **Biome plugin ecosystem & language coverage**: Biome 2.6.x includes the `types` rule
   domain (powering nursery promise rules), `html.experimentalFullSupportEnabled`,
   experimental Markdown support, and GritQL plugins.
   Custom JavaScript ESLint rules remain a reason to keep ESLint when domain-specific
   architectural rules are needed (see Appendix G).

5. ~~**Bun workspace strictness & release-age gate**~~: **RESOLVED** in Bun 1.3+. New
   workspaces default to `linker = "isolated"` (eliminating phantom dependencies via
   `node_modules/.bun`), and `bunfig.toml` natively enforces
   `[install] minimumReleaseAge = 1209600`.

6. **`bun build --compile` binary size**: Standalone executables still start at
   ~50–100MB (including the Bun runtime; tracked in
   [#5854](https://github.com/oven-sh/bun/issues/5854)). `--minify` and `--bytecode`
   improve startup speed rather than binary size.

7. ~~**TypeScript 6.0 & 7.0 (Project Corsa)**~~: **SHIPPED**. TypeScript 6.0 shipped
   March 2026 and TypeScript 7.0 GA (native Go compiler) shipped July 2026 (`7.0.2`
   14-day eligible as of 2026-12-25). Remember that TS 6.0+ defaults
   `compilerOptions.types` to `[]`, so Bun projects must install `@types/bun` and set
   `"types": ["bun"]`.

8. **Bunup maturity**: Bunup remains 0.x (`0.16.32` as of late 2026). The API surface
   (`defineConfig`, `defineWorkspace`, `exports`, `compile`) is stable, but pin versions
   carefully.

9. **Bun + Anthropic + Rust rewrite**: Bun was acquired by Anthropic on 2025-12-02 and
   powers Claude Code and the Claude Agent SDK. The Rust rewrite shipped in the Bun
   1.4.x series (1.3.14 was the last Zig release) with the external CLI surface
   preserved.

10. **`bun audit` & signature verification**: `bun audit --audit-level=moderate` is a
    required CI check. A `bun audit signatures` equivalent to npm/pnpm signature
    verification has not yet shipped—monitor.

* * *

## Recommendations

### Summary

For projects that prioritize **speed and simplicity**, the full-Bun ecosystem is now a
strong peer to the pnpm stack: Bun 1.3+/1.4+ matches pnpm on strict isolated installs,
native 14-day release-age gating, workspace catalogs, and isolated/sharded test runs
while keeping fewer configuration files and faster build/lint loops.

For projects that prioritize **native Changesets/OIDC publishing ergonomics, mature
ESLint plugin ecosystems, Vitest browser mode, or Node.js as the primary runtime**, the
pnpm stack remains the safer default.

### When to Choose the Bun Ecosystem

- New projects without legacy Node.js dependencies

- Projects that value speed and low config overhead

- CLI tools that benefit from standalone executable distribution (`bun build --compile`)

- Teams comfortable with the `bun pm pack` + `npm publish --provenance` release script
  until `bun publish` adds provenance support

- Projects where the Bun runtime is the primary execution environment

### When to Stay with pnpm

- Projects requiring zero-workaround Changesets + OIDC publishing

- Projects requiring mature ESLint plugins (security, accessibility, custom rules)

- Projects needing Vitest browser mode or type-level tests

- Projects that must support Node.js as the primary runtime

### Recommended Approach (Full-Bun)

1. **Initialize workspace** with Bun, `packages/`, `catalog:` in root `package.json`,
   and required root `bunfig.toml` (`linker = "isolated"`,
   `minimumReleaseAge = 1209600`)

2. **Configure Bunup** for ESM (or dual ESM/CJS) output with auto-exports and separate
   `bin` config (`banner: '#!/usr/bin/env bun'`, `dts: false`, `clean: false`)

3. **Enforce the full tsconfig floor** (`typescript-lint-format-rules`), `@types/bun` +
   `"types": ["bun"]`, and `isolatedDeclarations`

4. **Set up Biome 2.6.x** (`!!` force-ignores, `useBlockStatements`, nursery promise
   rules) plus pinned `flowmark` for Markdown

5. **Add `scripts/publish-packages.ts`** (`bun pm pack` + `npm publish --provenance`),
   `scripts/extract-changelog.ts`, and `scripts/scrub-git-env.ts`

6. **Configure Lefthook** (`parallel: false`, glob-list `exclude`, pinned local tools,
   `GIT_DIR` scrubbing in `pre-push`)

7. **Set up CI** with SHA-pinned `oven-sh/setup-bun`, pinned `bun-version`,
   `ci:quality`, `build`, `publint`, `bun audit --audit-level=moderate`, and `bun test`

8. **Set up two-job release workflow** (`cache-mode: none`, read-only `build` →
   environment-protected `publish` with OIDC trusted publishing)

9. **Optionally configure `bun build --compile`** with `with { type: 'file' }` asset
   embedding for standalone executables

* * *

## References

### Official Documentation

- [Bun Documentation](https://bun.sh/docs)

- [Bun Workspaces](https://bun.sh/docs/install/workspaces)

- [Bun Isolated Installs](https://bun.sh/docs/install/isolated)

- [Bun Catalogs](https://bun.sh/docs/install/catalogs)

- [Bun TypeScript](https://bun.sh/docs/typescript)

- [Bun Test Runner](https://bun.sh/docs/cli/test)

- [Bun Bundler](https://bun.sh/docs/bundler)

- [Bun Single-file Executables](https://bun.sh/docs/bundler/executables)

- [Bunup Documentation](https://bunup.dev/)

- [Biome Documentation](https://biomejs.dev/)

- [Changesets GitHub](https://github.com/changesets/changesets)

- [publint Documentation](https://publint.dev/docs/)

### Guides and Articles

- [Building a TypeScript Library in 2026 with Bunup](https://dev.to/arshadyaseen/building-a-typescript-library-in-2026-with-bunup-3bmg)

- [Setting up Changesets with Bun Workspaces](https://ianm.com/posts/2025-08-18-setting-up-changesets-with-bun-workspaces)

- [Monorepo with Bun](https://dev.to/vikkio88/monorepo-with-bun-474n)

- [Guide to Monorepo Setup: NPM, Yarn, Pnpm & Bun Workspaces](https://jsdev.space/mastering-monorepos/)

- [Setting up a Bun Workspace](https://medium.com/@oluijks/setting-up-a-bun-workspace-23543df61e52)

- [Biome vs ESLint + Prettier](https://medium.com/better-dev-nextjs-react/biome-vs-eslint-prettier-the-2025-linting-revolution-you-need-to-know-about-ec01c5d5b6c8)

- [Migrating from Prettier and ESLint to BiomeJS](https://blog.appsignal.com/2025/05/07/migrating-a-javascript-project-from-prettier-and-eslint-to-biomejs.html)

- [CommonJS is not going away (Bun Blog)](https://bun.sh/blog/commonjs-is-not-going-away)

- [Bun’s New Text-Based Lockfile](https://bun.com/blog/bun-lock-text-lockfile)

- [Fake Timers in Bun Test](https://js2brain.com/blog/fake-timers-in-bun-test/)

- [Bun v1.3.4 Release (Fake Timers)](https://bun.com/blog/bun-v1.3.4)

- [Bun Cross-Compilation](https://developer.mamezou-tech.com/en/blogs/2024/05/20/bun-cross-compile/)

- [Bun Joins Anthropic](https://bun.com/blog/bun-joins-anthropic)

### GitHub Actions

- [oven-sh/setup-bun](https://github.com/oven-sh/setup-bun)

- [changesets/action](https://github.com/changesets/action)

* * *

## Appendices

### Appendix A: Complete Package package.json Example

**ESM-only** (recommended for Bun-native CLI tools and modern packages):

```json
{
  "name": "@scope/package-name",
  "version": "0.1.0",
  "description": "Package description",
  "license": "MIT",
  "type": "module",
  "sideEffects": false,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "bun": "./src/index.ts",
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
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
    "prebuild": "bun -e \"await Bun.write('./README.md', Bun.file('../../README.md'))\"",
    "build": "bunup",
    "dev": "bun --watch src/bin.ts",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "bun test --isolate",
    "publint": "publint",
    "prepack": "bun run build"
  },
  "dependencies": {},
  "devDependencies": {
    "@types/bun": "^1.4.5",
    "bunup": "^0.16.32",
    "publint": "^0.3.25",
    "typescript": "^7.0.2"
  }
}
```

*(Note: `"prebuild"` uses `Bun.write`/`Bun.file` instead of POSIX-only `cp` so builds
work identically on macOS, Linux, and Windows.
Use `"engines": { "node": ">=22" }` if you also support Node 22 Maintenance LTS through
2027-04-30.)*

**Dual ESM/CJS** (for libraries that must support older Node.js or CJS consumers):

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
      "bun": "./src/index.ts",
      "import": {
        "types": "./dist/index.d.ts",
        "default": "./dist/index.js"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    },
    "./package.json": "./package.json"
  },
  "bin": {
    "package-name": "./dist/bin.js"
  },
  "files": ["dist"],
  "scripts": {
    "build": "bunup",
    "dev": "bunup --watch",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "bun test --isolate",
    "publint": "publint",
    "prepack": "bun run build"
  },
  "dependencies": {},
  "peerDependencies": {
    "optional-sdk": "^1.0.0"
  },
  "peerDependenciesMeta": {
    "optional-sdk": { "optional": true }
  },
  "devDependencies": {
    "@types/bun": "^1.4.5",
    "bunup": "^0.16.32",
    "publint": "^0.3.25",
    "typescript": "^7.0.2"
  }
}
```

### Appendix B: Root package.json Example

Pair this root `package.json` with the required root `bunfig.toml` in Section 1
(`linker = "isolated"`, `minimumReleaseAge = 1209600`).

```json
{
  "name": "project-workspace",
  "private": true,
  "type": "module",
  "workspaces": [
    "packages/*"
  ],
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "prepare": "lefthook install",
    "build": "bun run --filter '*' build",
    "typecheck": "bun run --filter '*' typecheck",
    "test": "bun run --filter '*' test",
    "publint": "bun run --filter '*' publint",
    "audit": "bun audit --audit-level=moderate",
    "format": "biome format --write . && bun run format:md",
    "format:check": "biome format . && bun run format:md:check",
    "format:md": "uvx --isolated --exclude-newer \"14 days\" flowmark@0.8.0 --auto .",
    "format:md:check": "uvx --isolated --exclude-newer \"14 days\" flowmark@0.8.0 --check .",
    "lint": "biome check --write --unsafe . && bun run typecheck",
    "lint:check": "biome ci --error-on-warnings . && bun run typecheck",
    "check": "biome check --write --unsafe .",
    "check:ci": "biome ci --error-on-warnings .",
    "ci:quality": "bun run check:ci && bun run format:md:check && bun run typecheck",
    "changeset": "changeset",
    "version-packages": "changeset version && bun install",
    "pack-packages": "bun run scripts/publish-packages.ts --pack-only --out-dir release-artifacts",
    "publish-packages": "bun run scripts/publish-packages.ts",
    "release:changesets": "bun run build && bun run publint && bun run publish-packages && bun run changeset tag",
    "upgrade:check": "bun run ncu --cooldown 14 --format group",
    "upgrade": "bun run ncu --cooldown 14 --target minor -u && bun install && bun run test",
    "upgrade:major": "bun run ncu --cooldown 14 --target latest --interactive --format group"
  },
  "devDependencies": {
    "@biomejs/biome": "^2.6.10",
    "@changesets/cli": "^3.1.0",
    "@types/bun": "^1.4.5",
    "lefthook": "^2.3.2",
    "npm-check-updates": "^23.1.1",
    "typescript": "^7.0.2"
  }
}
```

**Notes**:

- All pinned versions above are ≥14 days old as of 2026-12-25 per the
  [Supply-Chain Mitigation](#supply-chain-mitigation) policy.
  Newer releases (`@biomejs/biome` 2.6.12, `@changesets/cli` 3.2.0, `@types/bun` 1.5.0,
  `lefthook` 2.3.3, `typescript` 7.1.2) were still inside the 14-day cool-off window.
- `"check:ci": "biome ci --error-on-warnings ."` uses `biome ci` (verify-only) with the
  flag that makes warnings fail the zero-warning gate; `"ci:quality"` pairs it with
  `format:md:check` and `typecheck`.
- `bun run --filter '*' <script>` delegates to each workspace package.
- `"version-packages"` runs `bun install` (never `bun update`) after `changeset version`
  to refresh `bun.lock` without unreviewed external upgrades.
- `"publish-packages"` delegates to `scripts/publish-packages.ts` (`bun pm pack` +
  `npm publish --provenance --access public`, never `|| true`), keeping `changeset tag`
  strictly in `"release:changesets"` so tag-triggered releases never invoke it.
- `npm-check-updates` (`^23.1.1`, pure ESM) is pinned as a `devDependency` and invoked
  via `bun run ncu --cooldown 14` (never unpinned `bunx`).

### Appendix C: Biome 1.x to 2.x Migration Notes

The single canonical complete `biome.json` (including `!!` force-ignores,
`javascript.formatter`, floor rules, nursery `types`-domain promise rules, and
`overrides`) lives in [Section 9](#biome)—do not maintain a duplicate copy.

**Key breaking changes when migrating from Biome 1.x to 2.x**:

- **`"files.ignore"` was removed in Biome v2.0** (it does **not** work in v2.x). Migrate
  exclusions to `"files.includes"` using `!` to exclude from formatting/linting and
  **`!!`** (force-ignore) for build/vendor/lockfile directories (`"!!**/dist"`,
  `"!!**/node_modules"`, `"!!**/bun.lock"`, `"!!**/.tbd"`) so the `project`/`types`
  scanner never indexes them.
- `"organizeImports": { "enabled": true }` was replaced by
  `"assist": { "actions": { "source": { "organizeImports": "on" } } }`.
- Enable `"vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true }` to
  respect `.gitignore` automatically.
- Keep `"files.ignoreUnknown": true` so non-code assets do not trigger errors.

### Appendix D: Workspace bunup.config.ts Example

Single-package library and multi-config CLI examples live in [Section 3](#bunup).
Use `defineWorkspace()` at the monorepo root when coordinating builds across packages
from one file (note `dts: false`, `clean: false`, and an unquoted shebang `banner` on
the `binary` entry so byte 0 starts with `#!`):

```typescript
// bunup.config.ts (workspace root)
import { defineWorkspace } from 'bunup';

export default defineWorkspace([
  {
    name: 'core',
    root: 'packages/core',
    config: {
      entry: ['src/index.ts'],
      format: ['esm', 'cjs'],
      dts: true,
      clean: true,
      sourcemap: 'linked',
      exports: true,
      define: {
        __VERSION__: JSON.stringify(process.env.PROJECT_VERSION ?? 'development'),
      },
    },
  },
  {
    name: 'cli',
    root: 'packages/cli',
    config: [
      {
        name: 'library',
        entry: ['src/index.ts'],
        format: ['esm', 'cjs'],
        dts: true,
        clean: true,
        exports: true,
      },
      {
        name: 'binary',
        entry: ['src/bin.ts'],
        format: ['esm'],
        dts: false,
        clean: false,
        banner: '#!/usr/bin/env bun',
      },
    ],
  },
]);
```

### Appendix E: Lefthook Configuration Reference

The single canonical `lefthook.yml` (sequential `parallel: false` in both `pre-commit`
and `pre-push`, Lefthook v2 glob-list `exclude`, pinned local binaries, `--unsafe` for
`useBlockStatements`, and `GIT_DIR` scrubbing via `scripts/scrub-git-env.ts`) lives in
[Section 11](#lefthook-with-biome).

### Appendix F: Standalone Executable Multi-Platform Build Scripts

Bunup and `bun build --compile` usage (including `with { type: 'file' }` asset
embedding) lives in [Section 12](#bun-compile).
To cross-compile standalone binaries for all major targets from one `package.json`:

```json
{
  "scripts": {
    "build:binary": "bun run build:binary:linux && bun run build:binary:mac && bun run build:binary:windows",
    "build:binary:linux": "bun build --compile --target=bun-linux-x64 src/bin.ts --outfile bin/myapp-linux",
    "build:binary:mac": "bun build --compile --target=bun-darwin-arm64 src/bin.ts --outfile bin/myapp-darwin",
    "build:binary:windows": "bun build --compile --target=bun-windows-x64 src/bin.ts --outfile bin/myapp.exe"
  }
}
```

### Appendix G: Case Study—craft-agents-oss (Real-World Bun Monorepo)

**Repository**:
[lukilabs/craft-agents-oss](https://github.com/lukilabs/craft-agents-oss) (Apache 2.0,
Electron desktop app for AI agent interactions)

This appendix documents how a real-world, production Bun monorepo is structured.
It serves as a concrete reference implementation for the patterns described in this
research.

#### Structure Overview

```
craft-agents-oss/
├── apps/
│   ├── electron/          # Electron desktop app (primary product)
│   └── viewer/            # Web viewer for sessions
├── packages/
│   ├── core/              # Types and core utilities (no deps)
│   ├── shared/            # Business logic (agent, auth, config, MCP)
│   └── ui/                # React UI components
├── scripts/               # Bun build/dev scripts (TypeScript)
├── biome.json             # (not present — uses ESLint)
├── bunfig.toml            # Minimal: preload only
├── bun.lock               # Text lockfile (JSONC, default since Bun 1.2)
├── package.json           # Root workspace config
└── tsconfig.json          # Root TypeScript config
```

**Workspace configuration** (root `package.json`):

```json
{
  "name": "craft-agent",
  "version": "0.2.34",
  "type": "module",
  "private": true,
  "workspaces": [
    "packages/*",
    "apps/*",
    "!apps/online-docs"
  ]
}
```

#### Key Patterns Worth Adopting

**1. Source-Level Exports (No Build Step for Internal Consumption)**

All internal packages export TypeScript source directly—no `dist/` directory:

```json
// packages/shared/package.json — 27 subpath exports
{
  "exports": {
    ".": "./src/index.ts",
    "./agent": "./src/agent/index.ts",
    "./auth": "./src/auth/index.ts",
    "./config": "./src/config/index.ts",
    "./mcp": "./src/mcp/index.ts",
    "./sessions": "./src/sessions/index.ts",
    // ... 21 more subpaths
  }
}
```

This works because Bun natively imports TypeScript.
Apps consume packages directly from source, eliminating build-watch complexity for local
development.
Published packages would need compiled output for Node.js consumers, but for
internal-only packages this is ideal.

**2. TypeScript Build Scripts (No Shell Scripts)**

All build orchestration is in TypeScript, executed directly by Bun:

```json
{
  "scripts": {
    "electron:build:main": "bun run scripts/electron-build-main.ts",
    "electron:build:preload": "bun run scripts/electron-build-preload.ts",
    "electron:build:renderer": "bun run scripts/electron-build-renderer.ts",
    "electron:dev": "bun run scripts/electron-dev.ts"
  }
}
```

This eliminates platform-specific shell script issues and provides type safety for build
logic.

**3. Hybrid Build Architecture**

Uses esbuild for Node.js targets (Electron main/preload), Vite for browser targets
(renderer, viewer), and TypeScript for type checking only (`noEmit: true`). Bun serves
as the orchestrator but does not replace specialized build tools.

**4. Global Preload via bunfig.toml**

```toml
# bunfig.toml
preload = ["./packages/shared/src/network-interceptor.ts"]
```

Preloads a network interceptor for API error capture and MCP schema injection across all
Bun processes. This is a Bun-unique pattern for cross-cutting concerns.

**5. Single-Source Version Management**

Version lives in one TypeScript constant (`packages/shared/src/version/app-version.ts`),
synced to all `package.json` files via `bun run scripts/sync-version.ts`. Avoids
Changesets entirely for a private monorepo that distributes as a single Electron app.

**6. Custom ESLint Rules for Architectural Constraints**

Instead of Biome, this project uses ESLint with 4 custom rules:

- `no-direct-navigation-state`—enforces navigation state abstraction
- `no-localstorage`—prevents browser localStorage usage (Bun incompatible)
- `no-direct-platform-check`—enforces platform detection abstraction
- `no-hardcoded-path-separator`—enforces cross-platform paths

This demonstrates that ESLint’s custom rule ecosystem remains valuable for
domain-specific architectural constraints that Biome cannot yet replicate.

**7. Inter-Package Dependencies (Workspace Protocol)**

```
apps/electron → @craft-agent/core, shared, ui (workspace:*)
apps/viewer   → @craft-agent/core, ui (workspace:*)
packages/shared → @craft-agent/core (workspace:*)
packages/ui     → @craft-agent/core (workspace:*)
packages/core   → (no internal deps)
```

Clean dependency graph with `core` as the leaf package.

#### What This Repo Does NOT Have

- **No Bunup**: Uses esbuild + Vite directly (hybrid approach)
- **No Biome**: Uses ESLint (needed custom rules)
- **No Changesets**: Single-version private app, manual sync script
- **No CI/CD workflows**: No `.github/workflows/` directory
- **No publint**: Not publishing to npm
- **No git hooks**: No lefthook, husky, or pre-commit
- **No tests**: No test files found in the codebase
- **No `bun --compile`**: Ships Bun binary in vendor/ directory via electron-builder

#### Lessons for Published Library Monorepos

This project optimizes for a different use case (private Electron app) than a published
npm library monorepo.
Key takeaways:

| craft-agents-oss Pattern | Adaptation for Published Library |
| --- | --- |
| Source-level exports | Add `"bun"` condition + compiled dist for Node.js consumers |
| esbuild + Vite build | Use Bunup for library/CLI packages |
| Manual version sync | Use Changesets with Bun workarounds |
| No CI | Add GitHub Actions with SHA-pinned `oven-sh/setup-bun` |
| ESLint with custom rules | Use Biome unless custom rules needed |
| No tests | Add `bun test` suite |
| No publint | Add publint validation |
| No git hooks | Add lefthook with `biome check` |

The source-level exports pattern and TypeScript build scripts are directly applicable.
The hybrid esbuild/Vite approach is more relevant for Electron/full-stack apps than for
pure library packages where Bunup would be simpler.

### Appendix H: Case Study—clam (Published Bun CLI Monorepo)

**Repository**: [jlevy/clam](https://github.com/jlevy/clam) (MIT, shell-like interface
for Claude Code and other agents)

This appendix documents a real-world, published Bun monorepo that closely follows the
patterns in this guide.
Unlike Appendix G (craft-agents-oss, a private Electron app), clam is a public npm
package that exercises the full publishing pipeline.

#### Structure Overview

```
clam/
├── .changeset/
│   └── config.json          # Changesets with @changesets/cli/changelog
├── .github/
│   └── workflows/
│       ├── ci.yml            # 3-OS matrix + separate lint job
│       └── release.yml       # Tag-triggered OIDC release
├── packages/
│   └── clam/
│       ├── src/
│       │   ├── bin.ts        # CLI entry point
│       │   ├── index.ts      # Library barrel exports
│       │   └── lib/          # Core modules (co-located *.test.ts)
│       ├── tests/
│       │   └── cli.tryscript.md  # Golden CLI tests
│       ├── bunup.config.ts   # Multi-config: library + CLI binary
│       ├── package.json      # ESM-only, "bun" export condition
│       └── tsconfig.json     # extends base, bun-types, isolatedDeclarations: false
├── biome.json                # VCS integration, assist API, ignoreUnknown
├── bun.lock                  # Text JSONC lockfile
├── lefthook.yml              # Biome + flowmark pre-commit, cached tests pre-push
├── package.json              # Root workspace config
└── tsconfig.base.json        # ES2024, strict, isolatedDeclarations: true
```

#### Key Patterns Demonstrated

**1. ESM-Only Build with Multi-Config Bunup**

```typescript
// bunup.config.ts
export default defineConfig([
  {
    name: 'index',
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    sourcemap: 'linked',
    target: 'node',
  },
  {
    name: 'bin',
    entry: ['src/bin.ts'],
    format: ['esm'],
    dts: false,
    clean: false,
    sourcemap: 'linked',
    target: 'node',
    banner: '#!/usr/bin/env bun',
    noExternal: isWindows ? [] : ['picocolors'],
  },
]);
```

Separate configs for library (with DTS) and CLI binary (with shebang, dependency
bundling, no DTS). ESM-only output—no CJS.

**2. Tag-Triggered OIDC Release with npm Provenance**

Release workflow triggers on `v*` tags with job-scoped `id-token: write` permission
inside a protected environment.
*(Historical snapshot note: `clam` originally wired `NPM_CONFIG_PROVENANCE: true`, but
because `bun publish` rejects provenance flags/env vars, new repos should pack with
`bun pm pack` and publish via `npm publish <tarball> --provenance --access public` as
shown in [Section 10](#alternative-tag-triggered-oidc-release-workflow).)* Automatically
creates GitHub Releases with CHANGELOG extraction via SHA-pinned
`softprops/action-gh-release`.

**3. Cross-Platform CI Matrix**

Tests run on ubuntu, macos, and windows with `fail-fast: false`. Linting, type checking,
and publint run in a separate ubuntu-only job for efficiency.

**4. Dual Testing Strategy**

Unit tests with `bun test` (co-located `*.test.ts` files) plus golden CLI tests with
`tryscript` (Markdown-based test files in `tests/`). Combined via:
`"test": "bun test && tryscript run tests/cli.tryscript.md"`.

**5. Biome with VCS Integration**

Uses `"vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true }` and the
new Biome 2.x `"assist"` API for import organization.
`"check:ci": "biome ci --error-on-warnings ."` for strict CI checks.

**6. Intentional `isolatedDeclarations: false` at Package Level**

The base config enables `isolatedDeclarations: true` (as recommended), but the package
overrides it to `false` because its types are complex enough to require the full
TypeScript compiler for DTS generation.
This is a valid pattern—enable in the base, override in packages that need it.

#### What This Repo Uses

| Area | Choice |
| --- | --- |
| Package manager | Bun workspaces |
| Build | Bunup `^0.16.22` (multi-config array) |
| Output format | ESM-only |
| TypeScript | `^5.9.3`, ES2024, Bundler resolution |
| Linting | Biome `^2.3.14` |
| Markdown formatting | flowmark (via `uvx`) |
| Testing | bun test + tryscript (golden) |
| Git hooks | lefthook `^1.11.13` |
| Versioning | Changesets `^2.29.8` |
| CI | 3-OS matrix + separate lint job |
| Release | Tag-triggered OIDC with npm provenance |
| Package validation | publint `^0.3.17` |

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
