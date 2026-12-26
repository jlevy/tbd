---
title: Supply-Chain Hardening
description: Strongly recommended for EVERY repo—apply it if a repo has not been hardened yet. Cross-ecosystem policy for installing dependencies safely (the 14-day cool-off, disabled install scripts, lockfile discipline, untrusted-repo handling). Use whenever a user mentions hardening, security, supply chain, or setting up a new repo; before adding/upgrading dependencies; when auditing for compromised packages; or when reviewing install/build/run commands across npm/pnpm, PyPI, Cargo, or Go.
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
examples:
  - Harden dependencies / supply chain
  - Add a new dependency safely
---
# Supply-Chain Hardening

A concise, cross-ecosystem policy for reducing supply-chain risk when installing or
upgrading dependencies.
Open-source registries (npm, PyPI, crates.io, Go modules) are under sustained attack:
malicious package versions are published, exfiltrate credentials or install persistence,
and are usually yanked within minutes to days.

**Strongly recommended for every repo.** If a project has not been hardened yet, apply
this policy (and the per-ecosystem playbooks it links) as part of setup—it is especially
worth doing when standing up a new repo or whenever security comes up.

**This is the concise policy.** For the full playbooks (per-ecosystem ten-minute setups,
a zero-dependency audit script, a curated watch list of named incidents, CI/publish-side
hardening, and the threat-model research), see the **Supply Chain Hardening guidebook**:
<https://github.com/jlevy/supply-chain-hardening>. For monorepo-specific enforcement,
see `tbd guidelines bun-monorepo-patterns` or `tbd guidelines pnpm-monorepo-patterns`.

**When to use this guideline**: before adding or upgrading any dependency; when
hardening a workstation, repo, or CI pipeline; when assessing whether an installed
package is compromised; or when reviewing any `install` / `build` / `run`
command—especially in a freshly cloned third-party repo.

## The Default: A 14-Day Cool-Off

**Never install or upgrade to a package version less than 14 days old, unless a
documented exception applies.** This is the single most effective default.
It works because registries and researchers detect and yank malicious versions while
legitimate versions keep accruing age—so the only cost of waiting is slightly staler
dependencies.

**14 days is a floor, not a ceiling.** A 30/60/90-day window is strictly safer; machines
with publish tokens or production access should go higher.
Scope: applies to `dependencies`, `devDependencies` (historically *more* dangerous—build
tooling runs with full privileges), `peer`/`optionalDependencies`, new installs, and
upgrades. Pins resolved before adopting the policy are grandfathered until their next
planned upgrade. Projects can record a standing first-party exemption as described in
[First-Party Packages](#first-party-packages).

### Per-ecosystem control

| Tool | 14-day control |
| --- | --- |
| npm (any) | `NPM_CONFIG_BEFORE=<now-14d>` (absolute ISO date) |
| npm 11.10+ | `NPM_CONFIG_MIN_RELEASE_AGE=14` (days) |
| pnpm 10.16–10.x | `NPM_CONFIG_MINIMUM_RELEASE_AGE=20160` (minutes) |
| pnpm 11+ | `minimumReleaseAge: 20160` in `pnpm-workspace.yaml` (pnpm 11 ignores `NPM_CONFIG_*`; env prefix is `PNPM_CONFIG_*`) |
| Bun 1.3+ | `[install]` `minimumReleaseAge = 1209600` (seconds) in `bunfig.toml` (with optional `minimumReleaseAgeExcludes` for approved exemptions) |
| uv (≥ 0.9.17) | `UV_EXCLUDE_NEWER="14 days"` (or `exclude-newer = "14 days"` in `uv.toml`/`pyproject.toml`; versions `< 0.9.17` require an ISO timestamp) |
| pip 26.1+ | `PIP_UPLOADED_PRIOR_TO="P14D"` |
| Cargo (Rust 1.100+) | `[registry] global-min-publish-age = "14 days"` in `.cargo/config.toml` or `CARGO_REGISTRY_GLOBAL_MIN_PUBLISH_AGE="14 days"` (pair with `[resolver] incompatible-publish-age = "deny"` and `--locked`) |
| Cargo (< 1.100) / Go | no native gate: commit the lockfile, pass `--locked` (Cargo) / keep `go.sum` and `-mod=readonly` (Go), and require human review before re-resolving; gate automated bumps with Renovate/Dependabot release-age policy |

At upgrade-decision time, `npm-check-updates --cooldown 14` (pin the `ncu` version)
gates which upgrades are even offered.
To check one version’s age: `npm view <pkg> "time[<ver>]"`.

## The Other Install Rules

1. **Never install unthinkingly.** Before any `pnpm add` / `npm i` / `uv add` /
   `pip install` / `cargo install` / `go install`: confirm the package is needed, the
   name is spelled correctly (typosquats are common), and the version clears the
   cool-off (or is lockfile-pinned, or has a stated exception).
2. **Disable install/lifecycle scripts by default**—the primary exfiltration vector in
   worm-class attacks (`NPM_CONFIG_IGNORE_SCRIPTS=true`; pnpm 11 `strictDepBuilds: true`
   with a boolean-map `allowBuilds` allowlist, or `ignoreScripts: true` to block all
   scripts; refuse PyPI sdist builds with `UV_NO_BUILD=1` / `PIP_ONLY_BINARY=:all:`).
3. **Commit lockfiles; install frozen.** `pnpm install --frozen-lockfile` / `npm ci` /
   `--locked`. Never auto-update without review.
4. **Audit after every install**—`pnpm audit` / `npm audit` / `pip-audit` /
   `cargo audit` / `govulncheck`; address findings before continuing.
5. **Don’t update for its own sake.** The safest update is the one you skip—each bump is
   fresh attack surface.
   Bump only for a concrete reason ("show me the commit we need"); prefer fewer,
   vendored/pinned dependencies; let audits and CVE monitoring tell you when a real
   update is warranted.
6. **No unpinned zero-install runners.** Avoid `npx` / `pnpm dlx` / `bunx` / `uvx` /
   `go run <remote>` without an explicit `@version` pin and a review of the resolved
   `package@version`—they fetch and execute the latest code, bypassing the cool-off.
   Exact, isolated execution such as `uvx --isolated tool@X.Y.Z` satisfies the version
   part of this rule; it does not waive review, release-age, provenance, or sandbox
   policy. Persistent installs need the same exact constraint, for example
   `uv tool install tool==X.Y.Z`. When a skill references a CLI, use the local-first
   acquisition order in `tbd guidelines cli-agent-skill-patterns`.
7. **No `curl | sh` from untrusted sources.** Verify the installer URL belongs to the
   documented project; check signatures/checksums where available.

## The Exception Process

When a version inside the 14-day window is genuinely needed (e.g. a CVE patch published
yesterday), take the exception **explicitly and on the record**:

- State the reason in the commit/PR: the CVE ID (or vulnerability description) and a
  `Reviewed-by:` sign-off.
- Pin the exact `package@version` (not a range); verify it against the authoritative
  sources (OSV, GHSA, maintainer postmortem).
- Log it, with a follow-up to confirm the version was not yanked afterward.

No exception is “trivial”—the rule exists because we don’t trust ourselves to eyeball
which fresh versions are safe.
**Agents never self-approve an exception**: prepare the record and a human signs off.

### Safe-override patterns (verify, then install surgically)

A release-age gate applies at **version resolution**, so `pkg@latest` (or a bare range)
silently resolves to the newest version *outside* the window—which can mean you get a
**stale** version without noticing.
(This is the dogfood case: an `~/.npmrc` `minimum-release-age` resolved
`npm i -g get-tbd@latest` to an older release because the newer one was still inside the
window.) When you genuinely need the fresh version, do not weaken the global
policy—override **surgically** for the one install, and **verify first**. The pattern is
always *verify the publisher, timestamp, and integrity → install an exact version with a
scoped exception → confirm afterwards.*

**1. Verify before fetching** (publisher identity, publish time, integrity hash):

| Ecosystem | Verify command |
| --- | --- |
| npm | `npm view <pkg>@<ver> _npmUser maintainers "time[<ver>]" dist.integrity dist.tarball` |
| PyPI | Query PyPI’s JSON API (`curl -fsSL https://pypi.org/pypi/<pkg>/<ver>/json`) for `upload_time_iso_8601` and `digests.sha256` without running package code, or run `pip index versions <pkg>`; if hashing locally, download only a wheel with `pip download --no-deps --only-binary :all: <pkg>==<ver>` (never `--no-binary :all:`, which executes untrusted sdist build hooks) |
| Cargo | `cargo info <pkg>@<ver>` for crate metadata, plus `cargo owner --list <pkg>` or `https://crates.io/api/v1/crates/<pkg>/owners` and `/<ver>` for owners, `created_at`, and checksum (`Cargo.lock` verifies checksums) |
| Go | `go list -m -json <module>@<ver>` (the proxy returns the checksum DB entry) |

For a package **you maintain** (the dogfood case), the strongest check is that the
published artifact matches the git tag—confirm the commit/tag and, where the registry
supports provenance/attestations (npm `--provenance`), that it was built from that
source.

**2. Install the approved version with the narrowest supported override:**

```bash
# npm — download the exact `dist.tarball` URL from `npm view` (for scoped packages:
# https://registry.npmjs.org/@<scope>/<name>/-/<name>-X.Y.Z.tgz), verify its SHA-512
# against `dist.integrity`, then install the verified local archive
npm install -g --ignore-scripts ./<name>-X.Y.Z.tgz

# npm — pinned 40-hex commit SHA (never a mutable #vX.Y.Z tag); note that
# `--ignore-scripts` skips `prepare` build steps, so use this only when the repo ships
# prebuilt artifacts or after building from an audited local checkout
npm install -g --ignore-scripts git+https://github.com/<org>/<repo>#<40-hex-commit-sha>

# uv — pin the approved version and exempt only the named package
uv pip install --no-build "<pkg>==X.Y.Z" --exclude-newer-package "<pkg>=false"

# cargo / go — pin exact in the manifest; the committed lockfile/sum carries the checksum
cargo add <pkg>@=X.Y.Z       # then `cargo build --locked`
go get <module>@vX.Y.Z       # then `go mod verify`
```

An npm tarball URL or Git reference identifies the top-level artifact directly.
Its registry dependencies still undergo resolution and must satisfy the configured age
gate or their own documented exceptions.
Review the resolved dependency tree as well as the top-level artifact.
The uv form preserves the global cutoff while exempting the named package.
The Cargo and Go forms record exact versions in their lockfile or checksum workflow.

**3. Keep it surgical and on the record.** The override must affect **one install**, not
global `~/.npmrc` / env / CI config; carry the same commit/PR record as any exception
(reason, exact `pkg@version`, the verification output); and **confirm afterwards** that
the version was not subsequently yanked.
Never relax the global cool-off to get one fresh package—that re-exposes every install.

## First-Party Packages

A package is **first-party** when the project’s own maintainers publish it.
Verify ownership through the registry account and record the identities separately for
npm, PyPI, and other registries.
Package metadata such as an author name or source URL can be set by any uploader.
The same package name on another registry needs its own ownership check.

A maintainer can approve a standing exemption to use new releases of their own packages
immediately, accepting the risk of a compromise in their publishing process.
Record the approval, registry, publisher identity, and exact package names in the
project’s `SUPPLY-CHAIN-SECURITY.md` before configuring the exemption.
Agents can apply that recorded decision and must obtain approval before expanding it.
Keep exact install pins, disabled lifecycle scripts, provenance checks, and audits.

**Default scope is the named first-party packages.** Their third-party dependencies
still need to clear the cool-off, so a new first-party release may need to wait for one
of its dependencies.
A maintainer can explicitly extend the scope to dependencies.
Record each third-party package and exact version admitted under that decision, its
first-party parent, and the reason it is needed.
Package-manager exclusions apply throughout a resolution, including when that same
package is also a direct third-party dependency or is required by another parent.
The approval must cover that effect.
Remove a version-specific exclusion when it clears the cool-off or leaves the graph.

### Package-manager controls

Use each tool’s supported exclusion with the existing global age gate enabled.
Use exact package names for first-party entries and avoid wildcard or negated patterns.
Verify the resolved versions and effective configuration before running the installed
code, since support differs across tool versions and commands.

- **pnpm** supports `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`. An entry for a
  first-party package exempts its versions.
  Additional dependencies each need their own entry.
  An exact version limits a third-party exception to that version throughout the graph.
  [pnpm exclusion reference](https://pnpm.io/settings/dependency-resolution#minimumreleaseageexclude).
  ```yaml
  minimumReleaseAge: 20160
  minimumReleaseAgeExclude:
    - my-cli # Recorded first-party npm package
    # Add only after the documented dependency exception is approved:
    # - some-dep@1.4.2 # Required by my-cli; also exempt if used directly
  ```

- **uv** supports `--exclude-newer-package my-cli=false` for a named package, or
  `exclude-newer-package = { my-cli = false }` under `[tool.uv]` in `pyproject.toml` or
  at the top level of `uv.toml`. A date gives that package its own cutoff.
  Each dependency needs a separate exclusion, which applies to every resolution of that
  name, so pin and review any approved third-party version.
  [uv exclusion reference](https://docs.astral.sh/uv/reference/settings/#exclude-newer-package).

  `uvx` ignores project configuration and reads user and system configuration.
  Passing the package flag directly preserves normal configuration discovery.
  An explicit file selected with `--config-file` or `UV_CONFIG_FILE` replaces discovered
  configuration. Preserve the project’s age cutoff and other required settings in that
  file, including any cutoff longer than 14 days.
  For a project with a 14-day cutoff, use this top-level `uv.toml` configuration.
  [uv configuration reference](https://docs.astral.sh/uv/concepts/configuration-files/).

  ```toml
  exclude-newer = "14 days"
  exclude-newer-package = { my-cli = false }
  ```

- **npm 11.17+** supports `--min-release-age-exclude=my-cli` with `npm install`,
  applying the exemption by name while dependencies keep the age gate.
  Its exclusions match names, so an approved third-party exclusion covers all versions
  of that name even when the install separately pins one version.
  [npm exclusion reference](https://docs.npmjs.com/cli/v11/using-npm/config/#min-release-age-exclude),
  [npm 11.17 release](https://github.com/npm/cli/releases/tag/v11.17.0).

  Verify support for the command being used.
  `npx` has had separate exclusion-handling failures, so a working `npm install`
  exclusion does not establish that `npx` applies it.
  Install the pinned tool with the verified controls and invoke its installed binary.
  [npm exec exclusion issue](https://github.com/npm/cli/issues/9765).

Omitting `--before` from an npm or npx invocation leaves inherited configuration in
effect. Clearing the age gate for the whole command also admits fresh third-party
dependencies and requires approval for that broader scope.
Use a supported package exclusion or a release whose entire dependency resolution
satisfies the existing gate.

## Node / TypeScript Enforcement (npm, pnpm, Bun)

The hands-on controls for the rules above in the Node ecosystem.
Applies to **any** repo, not just new monorepos—drop these into an existing project.

**Lifecycle-script hygiene (the highest-value control).** Block install/build scripts by
default and allowlist only what you trust:

- **pnpm 11**: declare allowed packages as a boolean map under `allowBuilds` in
  `pnpm-workspace.yaml` with `strictDepBuilds: true` (pnpm 11’s default); keep
  `blockExoticSubdeps` on.
  Everything else installs with no `postinstall`/`preinstall`. Do not combine
  `ignoreScripts: true` with `allowBuilds`—`ignoreScripts: true` disables all scripts,
  including allowlisted ones; use it only when blocking every dependency script.
  ```yaml
  # pnpm-workspace.yaml
  minimumReleaseAge: 20160 # 14 days in minutes (pnpm 11 default is 1440 = 1 day)
  strictDepBuilds: true
  allowBuilds:
    esbuild: true
    sharp: true
  ```
- **Bun 1.3+** uses its built-in dependency lifecycle allowlist when the root
  `package.json` omits `trustedDependencies`. An explicit array replaces that list.
  Use `[]` to block all dependency lifecycle scripts.
  Set the resolution-time cool-off in seconds in `bunfig.toml`.
  [Bun lifecycle scripts](https://bun.com/docs/pm/lifecycle#behavior-of-the-trusteddependencies-field)
  ```toml
  # bunfig.toml
  [install]
  minimumReleaseAge = 1209600 # 14 days in seconds
  # minimumReleaseAgeExcludes = ["my-cli"] # approved first-party/exception entries only
  ```
  ```json
  { "trustedDependencies": ["esbuild", "sharp"] }
  ```
- **npm**: `NPM_CONFIG_IGNORE_SCRIPTS=true` (or `.npmrc` `ignore-scripts=true`).

**Release-age gate** (resolution time): pnpm `minimumReleaseAge: 20160` (minutes); Bun
1.3+ `minimumReleaseAge = 1209600` (seconds); npm `NPM_CONFIG_BEFORE` /
`NPM_CONFIG_MIN_RELEASE_AGE` (npm 11.10+).

**Upgrade-time check** (complements resolution-time gating): `npm-check-updates`
`--cooldown 14` works on npm/pnpm/Bun/yarn projects.
Install `npm-check-updates` as a pinned devDependency (or run an exact pinned version
manually); do not use `ncu --errorLevel 2` as a CI age gate, because `--cooldown 14`
filters out young versions and `--errorLevel 2` exits non-zero whenever *aged* upgrades
exist (pressuring unnecessary upgrades against Rule 5 rather than detecting young
installed versions).

```bash
pnpm exec ncu --cooldown 14 --errorLevel 1      # list aged upgrades only (exits 0)
npm view <pkg> "time[<version>]"                # one version's publish time; if < 14d, wait
```

**Lockfile discipline**: always commit the lockfile (`pnpm-lock.yaml` / `bun.lock` /
`package-lock.json`); install frozen in CI (`pnpm install --frozen-lockfile` /
`bun install --frozen-lockfile` / `npm ci`); never `pnpm update` / `bun update` without
reviewing the lockfile diff like a code diff.
One root lockfile in a monorepo.

**Provenance**: prefer deps that publish
[npm provenance attestations](https://docs.npmjs.com/generating-provenance-statements)
(TypeScript, Vitest, Prettier, ESLint do).
Run `pnpm audit signatures` (pnpm 11.1+) / `npm audit signatures` periodically.
A provenance badge is necessary, not sufficient—the May 2026 Mini Shai-Hulud / `@antv`
incident shipped from a compromised CI/OIDC pipeline with a cryptographically valid
provenance attestation.

**CI audit gate** (alongside lint/test):

```yaml
audit:
  runs-on: ubuntu-latest
  permissions:
    contents: read
  timeout-minutes: 10
  env:
    NPM_CONFIG_IGNORE_SCRIPTS: 'true'
  steps:
    - uses: actions/checkout@<40-hex-sha> # v6 — a tag is mutable; the SHA is the pin
      with:
        persist-credentials: false
    - run: npm ci --ignore-scripts
    - run: npm audit --audit-level=moderate
    - run: npm audit signatures
    - run: npm run check:package-age
```

**Pre-push and CI lockfile age guard.** This npm example runs after `npm ci`. Add
`"check:package-age": "node scripts/check-package-age.mjs"` to the root scripts and
invoke it with `npm run check:package-age`. It supports
[package-lock v2/v3](https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json/#packages)
with HTTPS registry tarballs and recorded integrity.
Root manifests, local workspaces, links, and `file:` dependencies have no registry
release date. Other sources, including git dependencies and unidentifiable bundled
packages, need a separate policy.
For `pnpm-lock.yaml` or `bun.lock`, read the corresponding package graph.

```js
#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const cooldownMs = 14 * 24 * 60 * 60 * 1000;
const exceptions = new Set(); // Approved exact name@version entries with recorded reasons.
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Invoke with npm run check:package-age');

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
if (![2, 3].includes(lock.lockfileVersion) || !isRecord(lock.packages) ||
    !isRecord(lock.packages[''])) {
  throw new Error('Expected an npm v2/v3 package graph with a root manifest');
}

const localTargets = new Set();
for (const entry of Object.values(lock.packages)) {
  if (!isRecord(entry)) throw new Error('Invalid package graph entry');
  if (entry.link === true) {
    if (!isRecord(lock.packages[entry.resolved])) throw new Error('Missing local link target');
    localTargets.add(entry.resolved);
  }
}

const metadata = new Map();
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || localTargets.has(path) || entry.link === true || entry.resolved?.startsWith('file:')) continue;
  const installed = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(path);
  if (!installed) throw new Error(`Unrecognized package graph path: ${path}`);
  const name = entry.name ?? installed[1]; // An npm alias records the real name in the entry.
  const { version, integrity, resolved } = entry;
  if (!/^(?:@[\w~][\w.~-]*\/)?[\w~][\w.~-]*$/.test(name) ||
      !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version) ||
      !resolved?.startsWith('https://') || !integrity) {
    throw new Error(`Unsupported source or incomplete lockfile entry: ${path}`);
  }
  const id = `${name}@${version}`;
  if (!metadata.has(id)) {
    // npm applies project/default and scoped registry configuration, including authentication.
    const json = execFileSync(process.execPath, [npmCli, 'view', id, '--json'], {
      encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
    metadata.set(id, JSON.parse(json));
  }
  const pkg = metadata.get(id);
  // Proxies can rewrite tarball URLs. Check that the configured registry serves these bytes.
  if (pkg.name !== name || pkg.version !== version || pkg.dist?.integrity !== integrity) {
    throw new Error(`Registry identity or integrity mismatch: ${id} (${path})`);
  }
  const published = Date.parse(pkg.time?.[version]);
  if (!Number.isFinite(published)) throw new Error(`Missing publish time: ${id}`);
  if (!exceptions.has(id) && Date.now() - published < cooldownMs) {
    throw new Error(`${id} was published ${pkg.time[version]} (< 14 days ago)`);
  }
}
```

**Exception bookkeeping**: `package.json` is strict JSON—never add `//` comments to it,
which break `npm`, `pnpm`, and Node.
Record approved exceptions in the commit/PR message, `SUPPLY-CHAIN-SECURITY.md` (or
`CHANGELOG.md`), and the repo’s age-guard exception list—or as YAML/TOML comments beside
the matching entry in `pnpm-workspace.yaml` (`minimumReleaseAgeExclude`), `bunfig.toml`
(`minimumReleaseAgeExcludes`), or `uv.toml` (`exclude-newer-package`).

## Untrusted Repos and Modes

- **Treat any freshly-cloned third-party repo as untrusted.** Do not run
  `install`/`build`/`test`/`run`/`npx`/`uvx`/`cargo run`/`go run <remote>` against it on
  a machine with ambient credentials until you’ve reviewed it—ideally in a container or
  namespace-isolated sandbox.
  (`build.rs`, proc-macros, `require()`-time payloads, and test files all execute code.)
- **Modes**: default to **Balanced** (the policy above).
  Enter **Strict** (no upgrade without reviewing the change set; build-script allowlist
  required; mandatory sandbox; CI scanners checksum-verified) when the repo declares it,
  when the repo is untrusted, or on a machine with publish tokens / production access.
  **Emergency Exception** is a single logged per-command bypass—never self-approved by
  an agent.

## What This Does and Doesn’t Cover

A cool-off plus disabled scripts neutralizes the dominant **fast-yanked-incident**
pattern. It does **not** stop: long-lived typosquats that survive past the window; a
lockfile that already captured a bad version; payloads that fire on import/build rather
than install; or **publish-pipeline compromises** (the May 2026 Mini Shai-Hulud /
`@antv` incident shipped from a compromised CI/OIDC pipeline with a cryptographically
valid provenance attestation—a green badge proves only which workflow published the
artifact, not that its build or source was uncompromised).
Those need lockfile review, typosquat checks, build-time controls, and—if you publish
packages—the publish-side controls in the guidebook’s `hardening-ci-cd.md` (OIDC trusted
publishing, staged publishing, SHA-pinned actions, runner egress limits, provenance
monitoring). `release-engineering-rules` owns the release state machine, channel
authority, artifact promotion, and recovery; do not duplicate that architecture in
dependency policy.

## Apply It Here (tbd)

- The repo root carries `SUPPLY-CHAIN-SECURITY.md` (the portable flag file) referenced
  from `AGENTS.md`/`CLAUDE.md`, so any agent sees the install rules before adding deps.
- tbd is a pnpm project: the 14-day rule, `ncu --cooldown 14`, and the
  `scripts/check-package-age.mjs` pre-push guard are covered in
  `tbd guidelines pnpm-monorepo-patterns` → Supply-Chain Mitigation.

## References

- **Supply Chain Hardening guidebook** (full playbooks, audit script, watch list,
  CI/publish hardening, research): <https://github.com/jlevy/supply-chain-hardening>
- Authoritative sources: [OSV.dev](https://osv.dev), GitHub Advisory DB, `npm audit` /
  `pip-audit` / `cargo audit` / `govulncheck`; incident feeds (Aikido Intel,
  StepSecurity, Socket, Unit 42).
- Monorepo enforcement: `tbd guidelines pnpm-monorepo-patterns`,
  `tbd guidelines bun-monorepo-patterns`.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
