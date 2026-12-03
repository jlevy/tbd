# Publishing (npm)

The get-tbd project’s own release flow.
It is **not** a general-purpose shortcut shipped to tbd users—releasing a Node package
is project-specific, so the content lives here in the project repo, not in
`packages/tbd/docs/shortcuts/standard/`.

This project uses **tag-based releases** with npm **trusted publishing (OIDC)** and
provenance attestation (no Changesets, and no npm token secret).
Version and release notes are assembled by hand from clean conventional commits at
release time; pushing a `v*` tag publishes automatically.

For daily development workflow, see [development.md](development.md).
For release notes format and guidelines, see `tbd guidelines release-notes-guidelines`.

## One-Time Setup

Before the first release, complete these steps:

### 1. Manual First Publish

The package must exist on npm before automated releases can work.

**IMPORTANT**: Create the git tag FIRST, then build.
The version is baked in at build time from git tags.
If you build before tagging, you’ll get a `-dev.N.hash` version suffix.

```bash
cd packages/tbd

# 1. Create and push the tag FIRST (so build sees the correct version)
git tag v0.1.0
git push --tags

# 2. Build (now getGitVersion() will return "0.1.0" not "0.1.0-dev.N.hash")
pnpm build

# 3. Publish
npm publish --access public
```

This will prompt for web-based authentication in your browser.

### 2. Configure npm Trusted Publishing (OIDC)

CI publishing authenticates via
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers), not a token secret.
On npmjs.com, open the package’s Settings → Trusted Publisher, select GitHub Actions,
and enter:

- Organization or user: `jlevy`
- Repository: `tbd`
- Workflow filename: `release.yml`
- Environment: leave empty

No `NPM_TOKEN` repository secret exists or is needed.
The `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` line in `release.yml` resolves to empty
and is unused; publish authenticates via OIDC when no token is configured.

The trust is bound to the repository plus the workflow **filename** (the git ref is
deliberately not part of the match, so tag builds work).
Two consequences:

- A workflow under any other filename cannot publish from CI—not even in this repo with
  `id-token: write`. It fails with `npm error need auth`.
- Renaming `release.yml` breaks publishing until the trusted publisher config is updated
  to match.

### 3. Verify Repository Setup

- Repository must be public for provenance attestation
- Ensure the release workflow at `.github/workflows/release.yml` has `id-token: write`
  permission—it is required both for trusted-publishing auth and for provenance

## During Development

Merge PRs to `main` with clean, conventional commits.
There are no changeset files—the version bump and release notes are assembled from the
commits at release time.

## Release Workflow

Follow these steps to publish a new version.

### Step 0: Open One Release Train and Decide Whether to Publish

A merged fix is not, by itself, a reason to publish.
Collect related fixes into one release candidate, validate that candidate, and publish
once. A request to release authorizes one published version.
Publishing an additional patch requires a new, explicit human approval after reporting
what failed, what changed, and why the new release cannot wait for the next train.

Before creating the release branch:

1. Open or identify one release bead for the candidate version.
2. Inventory commits since the previous tag, open fix PRs, release-blocking beads, and
   known downstream upgrade findings.
3. Merge every fix intended for the train or record an explicit deferral.
   Do not start the release while another known fix for the same failure class is still
   in flight.
4. Freeze the candidate scope and complete the supply-chain, package, upgrade, and
   downstream checks below.

If validation finds another defect, fix it on the same train and restart candidate
validation. Do not publish an intermediate patch merely to test the next patch against
the registry. Packed candidates and temporary downstream branches provide that proof
without creating a public version.

After publication, queue a newly discovered problem for the next train.
An immediate patch is reserved for an emergency that affects the published release, such
as active data loss or corruption, a severe exploitable runtime vulnerability, or an
install or startup regression that blocks normal use.
The emergency record must include:

- the concrete user impact and affected published versions;
- why waiting for the next batched release is unsafe;
- the smallest corrective scope and its validation evidence; and
- a new human approval for that specific additional version.

The ordinary release gates still apply to an emergency.
When time makes one impossible, the approval record must name the skipped evidence and
the follow-up that will restore it.

### Step 1: Prepare

```bash
git checkout main
git pull
git status  # Must be clean
```

### Step 2: Determine Version

Review changes since last release:

```bash
PREV=$(git describe --tags --abbrev=0)
git log $PREV..HEAD --oneline

# Releases are not code-only: also review shipped content that users invoke
# (bundled guidelines, skills, shortcuts, templates) — its changes belong in the notes.
git diff --stat $PREV..HEAD -- 'packages/tbd/docs/guidelines/**' \
  'packages/tbd/docs/shortcuts/**'
```

Choose version bump:

- `patch` (0.1.0 → 0.1.1): Bug fixes, docs, internal changes
- `minor` (0.1.0 → 0.2.0): New features, non-breaking changes
- `major` (0.1.0 → 1.0.0): Breaking changes

Bump by the substance of the user-facing change, not the commit-type label.
A commit marked `feat` whose payload is documentation or guidance content (bundled
guidelines, skills, shortcuts, templates) or internal tooling polish is still a `patch`.
Reserve `minor` for new CLI capabilities or behavior users program against.

### Step 3: Supply-Chain Review

Before bumping the version, review every dependency change since the previous release.
Recent npm supply-chain attacks (typosquatted packages, hijacked maintainer accounts,
post-install scripts) make this step non-optional even when the manifests look clean.

#### 3a. Diff manifests and lockfile

```bash
PREV=$(git describe --tags --abbrev=0)

# Manifest changes (what the project intended)
git diff $PREV..HEAD -- '**/package.json'

# Lockfile delta (what actually gets installed, including transitives)
git diff $PREV..HEAD -- pnpm-lock.yaml | head -200

# Hash check: if lockfile is byte-identical, the resolved tree is unchanged
sha256sum pnpm-lock.yaml
git show $PREV:pnpm-lock.yaml | sha256sum
```

If the lockfile hash is unchanged, the resolved dependency tree is identical to the
previous release—record this in the release notes and skip to 3c.

For each lockfile change, classify it:

- **New direct dependency**: review on npm (publish date, maintainers, weekly downloads,
  provenance attestation), check `package.json` for `scripts` entries (`preinstall`,
  `install`, `postinstall`).
- **Removed dependency**: confirm intentional.
- **Version bump**: skim the upstream CHANGELOG and diff between the two versions on
  https://diffs.dev or `npm diff <pkg>@<old> <pkg>@<new>`. Treat large unexpected diffs
  as a stop sign.
- **New transitive dependency**: same scrutiny as a new direct dep—supply-chain attacks
  often arrive through deep transitives.

#### 3b. Vulnerability audit

```bash
pnpm audit                   # All advisories
pnpm audit --prod            # Runtime-only (shipped to users)
```

Triage:

- **Runtime advisories** (paths through `packages/tbd>...` that don’t traverse dev
  tooling): treat as release-blockers unless the impact is documented as
  out-of-threat-model.
  Fix by bumping the affected dependency.
- **Dev-only advisories** (paths through `vitest`, `c8`, `tsdown`, `typescript-eslint`,
  `eslint`, `prettier`, `lefthook`, etc.): note them but do not block release.

#### 3c. Package-age and provenance check

```bash
pnpm check:package-age       # Enforces the 14-day rule
```

For any newly added direct dependency, manually verify on npm:

- Publication date >=14 days old for the resolved version
- Maintainer list is recognizable / unchanged from the prior release
- Provenance attestation present where the upstream publishes with one:
  `npm view <pkg>@<version> --json | jq '.dist.attestations // "none"'`

#### 3d. Record findings

Capture the audit summary in `release-notes.md` under a `### Security` section whenever
there is anything notable (lockfile changes, new advisories, deferred fixes, new direct
dependencies). If the lockfile is byte-identical and no new advisories landed, a single
sentence ("Lockfile unchanged since vX.X.X; no new advisories.") is enough.

### Step 4: Bump Version and Update CHANGELOG

No Changesets—bump by hand on a `claude/release-vX.X.X` branch:

```bash
# 1. Set "version" in packages/tbd/package.json to X.X.X
# 2. Prepend a section to packages/tbd/CHANGELOG.md (heading MUST be exactly "## X.X.X" —
#    release.yml's extractor matches that exact heading to build the GitHub Release body):
#
#    ## X.X.X
#
#    <release notes — see Step 5>
```

The notes you write here ARE the release notes (Step 5); there is no separate changeset
summary to keep in sync.

Before publishing every release, run `pnpm qa:upgrade-package`. It packs the candidate
with the release version and upgrades disposable repositories created by the exact
published same-format and previous-format baselines.
Update `TBD_UPGRADE_SAME_FORMAT_FROM`, `TBD_UPGRADE_COMMON_FROM`, or
`TBD_UPGRADE_PREVIOUS_FORMAT_FROM` when validating a different usage or compatibility
boundary.

The gate starts with four *upgrade* scenarios: a repository created by a published
baseline, upgraded once by the candidate — one per compatibility boundary (same-format,
common pre-bump, last pre-bump), plus a legacy remote whose `tbd-sync` branch lost its
data scaffold and has to be recovered from history.
The *coexistence* proof has a clone on the same-format baseline and a clone on the
candidate share one bare remote.
Each must read, merge, and push the other’s beads, attic entries, and bridge state
without loss while teammates use different versions on f08. Coexistence proves
*preservation* of bridge state the older client has no credentials to read, not its
*interpretation*; whether an older reader accepts candidate-written link records and
journaled intents needs a live provider and is covered by the mixed-version tracker
convergence test instead.

In the *config round trip*, the candidate writes `.tbd/config.yml`, then a published
client rewrites it with `tbd config set` and `tbd setup --auto`, and the keys have to
still be there at the nesting level they were written at.
A key survives that rewrite only where its level is `.passthrough()`, and the levels are
not uniform, so every config key a release adds is a bet on what the clients already in
the field will carry.
It probes one key per level and includes a key that must be *dropped*, so a run that
detects nothing fails rather than passes.
This scenario uses the **newest** published f08 release, not the oldest: it asks what
the client a teammate is most likely to be running will preserve.
The gate always packs that release from npm, even when its manifest version matches the
candidate.
The candidate archive comes from the checkout, so equal version strings do not
make the published and unpublished artifacts identical.
Override it with `TBD_UPGRADE_LATEST_FORMAT_FROM`.

The *parser proof* explains failures at the field level.
The other scenarios drive a published CLI as a process, which shows that commands work
but not why when they do not; this one imports the published package’s own exported
`parseIssue`, `serializeIssue` and schemas and runs them against candidate-written
files, so a compatibility break is reported as the field it happened to.
It pins three things worth knowing before a release: beads parse identically under both
versions (including a description containing the `## Notes` delimiter, and f08 fields
the older schema never declared); a bead that goes through the older client and back has
lost nothing, though it may come back with its fields in a different order, since the
older field order does not mention them; and a bridge link record loses *exactly* the
fields already decided it would and no others, because `LinkRecordSchema` and
`BridgeBaseSchema` are deliberately not `.passthrough()`. That last list is the one to
watch: adding a field to a bridge record fails this gate until the
minimum-client-version consequence is recorded with it.

The *mixed-version Linear proof* alternates the exact published same-format client and
the packed candidate against one shared repository and one mock Linear workspace.
It covers blocked and future-deferred work, an `In Review` refinement, duplicate
half-state recovery, the deep-child exclusion boundary, and a team without a Backlog
state. The published client deliberately writes legacy state in the middle of the run;
the candidate must repair it after that client stops and then settle.
If the two versions cannot be safe concurrent integration-sync writers, this scenario
records the candidate as the minimum version for every clone that runs integration sync
instead of pretending they converge.

The *f09 activation proof* uses published v0.12.1 to write and synchronize an f08 bead.
It checks that activation preserves that bead and its mapping byte for byte.
In a separate clone, the older client must refuse the committed stamp and give a
compatible upgrade command.
The candidate must then create a decision in the clone.

For changes to setup, generated launchers, installation, fallback selection, format
migration, or upgrade recovery, also exercise the packed candidate in a first-party
downstream repository such as `jlevy/tryscript`. Start from a fresh clone or temporary
branch at the representative old version, preserve the resulting diff for review, run
the downstream repository’s complete quality gate, and repeat the upgrade to prove
idempotency. The downstream test uses the packed candidate directly; publishing a patch
is never a prerequisite for testing the next patch.
Same-repository release PRs whose branch name contains `/release-v` run this proof
against pinned Tryscript and Flowmark source and bead data in the packaging job.
Both run repeated upgrades.
The job runs the complete Linux quality gate in the upgraded Flowmark checkout.
Set `TBD_UPGRADE_DOWNSTREAM=true` to include this proof in a local Linux run with uv
0.12.0 and Python 3.12 available.

Record the candidate commit, baseline versions, downstream starting commit, commands,
and results in the release PR. Any candidate change after this evidence was collected
invalidates it: rerun the applicable package and downstream proofs before tagging.

**If the release changes a repository format** (`READABLE_FORMAT` or `CURRENT_FORMAT` in
[`tbd-format.ts`](../packages/tbd/src/lib/tbd-format.ts) differs from the last release):

Distinguish optional activation from an automatic migration.
v0.13.0 ships f09 reading and per-repository activation together.
Its automatic target and built-in launcher fallback still cover f08, so existing
repositories can upgrade the CLI without enabling new kind values.
An automatic migration requires an already published, age-eligible fallback that can
read the new target.

For either change:

- Update and run `tests/cli-format-compatibility.tryscript.md`. Its goldens name the
  readable ceiling, and it checks that a repository on a newer format fails closed.
- State which formats the release reads, which format it uses automatically, and how a
  repository can activate an optional format.

If `READABLE_FORMAT` changed:

- Confirm that the format’s `introduced` in `FORMAT_HISTORY` is the version being
  released and that the version reads the format.
  Activation, setup, and doctor use these stamps to select a compatible fallback.

  ```bash
  pnpm exec tsx -e "import { supportedFormatForVersion, READABLE_FORMAT } from './packages/tbd/src/lib/tbd-format.ts'; console.log(supportedFormatForVersion('X.X.X'), READABLE_FORMAT);"
  # Both values must match.
  ```

- For optional activation, verify ordinary setup stays on the prior default, existing
  bead files survive byte for byte, an upgraded client can create a new-kind bead, and a
  released old client stops with upgrade advice after observing the marker.

- Publish the reader before activating the format in any shared repository.
  A repository can activate as soon as its people, agents and automation have a
  compatible binary. The package-age rule still applies to automatic installation.

If `CURRENT_FORMAT` changed:

- Confirm that `config.tbdFallbackVersion` names a published release past the 14-day
  cool-off that reads the new format, normally the release that first read it
  (`tests/tbd-format.test.ts` checks that it reads `CURRENT_FORMAT`).
- Lead the CHANGELOG section with an upgrade note: every machine working in a repository
  must upgrade, because older clients fail closed once a repository is stamped.
- **Do not commit a stamped `.tbd/config.yml` to this repository before the release is
  on npm.** An automatic migration can stamp it when a dev build runs setup.
  Check the diff for unintended stamps and generated changes before committing.
  Stamping early locks out every agent session that installs `get-tbd@latest` at
  startup, and the upgrade it tells them to run does not exist yet.
- After the release publishes, upgrade and run `tbd setup --auto` here, then commit that
  stamp as its own follow-up change.

See [tbd-format-versioning.md](tbd-format-versioning.md) for the full contract.

### Step 5: Write Release Notes

Write the `## X.X.X` CHANGELOG section following
`tbd guidelines release-notes-guidelines`.

Before accepting a Fixes entry, ask whether the defect existed in the previous published
release. A regression introduced and corrected within this candidate, including one
caused by a refactor, is not a shipped fix; omit it or fold it into its parent entry.

The `## X.X.X` section you write in `CHANGELOG.md` is the single source of truth: at tag
time `release.yml` extracts it (via `packages/tbd/scripts/extract-changelog.ts`) to
populate the GitHub Release body.
`release-notes.md` is a transient, git-ignored working file—regenerate it from the
committed CHANGELOG whenever you need a `--body-file` for a PR or `gh release edit`:

```bash
# Review changes since last release
git log $(git describe --tags --abbrev=0 2>/dev/null || echo "HEAD~20")..HEAD --oneline

# Generate the PR/release body from the CHANGELOG section you just wrote
pnpm exec tsx packages/tbd/scripts/extract-changelog.ts X.X.X > release-notes.md
```

### Step 6: Push and Tag

**Merging the release PR publishes nothing.
The release happens only when the `v*` tag is pushed**—`release.yml` triggers on the
tag, not on the merge.
A release left merged-but-untagged ships neither to npm nor to GitHub Releases; if a
session ends after the merge, the tag push is the next required action.
See “Release PR merged but tag never pushed” under Troubleshooting for recovery.

**The tag also fixes the release’s content: the published package is built from the
tagged commit’s tree, and the npm publish timestamp is only when the tag was pushed—not
a content cutoff.** Anything merged to `main` after the release PR’s merge commit is not
in the release, even when it merges before the tag push.
(This happened with v0.4.1: PR #194’s gh guidance merged 8 hours after the release-PR
merge and 16 hours before the tag push, and shipped in neither the tarball nor the
Release—see issue #195.) Before tagging, check
`git log $MERGE_SHA..origin/main --oneline`; if user-facing content has landed since the
release PR merged, decide deliberately: let it ship in the next release, or cut a fresh
release PR from current main.

**Before tagging: main CI MUST have reached `conclusion=success` on the exact commit you
are about to tag.** “Mostly green” is not green.
If a job hangs (e.g., the known `tests/lockfile.test.ts` flake on Windows), cancel and
rerun the failed job—do not tag past it.

`release.yml` is independent of `ci.yml` (it triggers on the tag push, runs on
`ubuntu-latest` only).
The release will still publish successfully even if main CI is in_progress or red—but
that is a process failure: it ships work that was not confirmed to pass tests on the
merge commit. Wait for green **on the merge commit itself**, not just “main is usually
green”—right after a push/merge, an unfiltered query can return the *previous* run.

The gate below is written once and reused by both options.
It always filters by `$MERGE_SHA` (the commit being tagged), verifies the run is
actually for that SHA, and watches it to completion:

```bash
# Gate: wait for main CI success on the commit being tagged. $MERGE_SHA must be set
# by the option below before running this.
RUN_ID=$(gh run list -R jlevy/tbd --branch main --workflow=ci.yml \
  --commit "$MERGE_SHA" --json databaseId,headSha --jq '.[0].databaseId')
# If RUN_ID is empty, the run for this SHA has not been created yet — wait and retry.
gh run watch "$RUN_ID" -R jlevy/tbd --exit-status   # nonzero exit if the run fails
# Confirm it is the right commit and green before tagging:
gh run view "$RUN_ID" -R jlevy/tbd --json headSha,conclusion \
  --jq 'select(.headSha=="'"$MERGE_SHA"'" and .conclusion=="success") | "OK"'
# Expect: "OK". Only tag if you see it.
```

**Option A: Direct git push (local development)**

```bash
git push
MERGE_SHA=$(git rev-parse HEAD)   # the commit you just pushed to main
# ... run the gate above (waits for main CI success on $MERGE_SHA) ...
git tag "vX.X.X" "$MERGE_SHA"
git push --tags
```

**Option B: Via PR and GitHub API (restricted environments)**

When direct push to main is restricted but your `gh` token can still write git refs:

```bash
# Push to feature branch
git push -u origin <branch-name>

# Create and merge PR (use release notes in body)
gh pr create -R jlevy/tbd --base main --head <branch-name> \
  --title "chore: release get-tbd vX.X.X" \
  --body-file release-notes.md
gh pr merge <pr-number> -R jlevy/tbd --merge

# Get the merge commit SHA, gate on its main CI, then tag
MERGE_SHA=$(gh pr view <pr-number> -R jlevy/tbd --json mergeCommit -q '.mergeCommit.oid')
# ... run the gate above (waits for main CI success on $MERGE_SHA) ...
gh api repos/jlevy/tbd/git/refs -X POST \
  -f ref="refs/tags/vX.X.X" \
  -f sha="$MERGE_SHA"
```

**Claude Code remote sessions cannot run Option B.** The session proxy blocks tag
pushes, `git/refs` API writes, release creation, and workflow dispatch—only pushes to
the session’s own `claude/*` branch go through.
From such a session, merge the release PR, then either hand the tag push to a human (one
command, see Troubleshooting) or use the branch-local workflow recovery described there.

### Step 7: Update GitHub Release

After the release workflow completes:

```bash
# Wait for release workflow
gh run list -R jlevy/tbd --limit 3

# Update release notes
gh release edit vX.X.X -R jlevy/tbd --notes-file release-notes.md
```

### Step 8: Verify

```bash
gh release view vX.X.X -R jlevy/tbd
npm view get-tbd
npm exec --yes --package=get-tbd@X.X.X -- tbd --version

# The GH Release body MUST be the "## X.Y.Z" CHANGELOG section, not the
# fallback "Release vX.Y.Z" string. v0.1.30 and v0.2.0 both shipped with the
# fallback because release.yml's awk extractor was broken. Confirm explicitly:
gh release view vX.X.X --json body --jq '.body' | head -5
# If you see just "Release vX.Y.Z", the workflow regressed — fix release.yml
# (see tbd-xk7c) and `gh release edit` the body in for the current release.
```

## Quick Reference

### Local Development (direct push)

```bash
git checkout main && git pull

# Supply-chain review (Step 3) — never skip
PREV=$(git describe --tags --abbrev=0)
git diff $PREV..HEAD -- '**/package.json' pnpm-lock.yaml | less
pnpm audit && pnpm check:package-age

# Bump packages/tbd/package.json to 0.2.0 and prepend a "## 0.2.0" CHANGELOG section
git add . && git commit -m "chore: release get-tbd v0.2.0"

# Write release notes (see release-notes-guidelines.md)
git push
# GATE: wait for main CI success on the pushed commit BEFORE tagging (see Step 6).
MERGE_SHA=$(git rev-parse HEAD)
RUN_ID=$(gh run list -R jlevy/tbd --branch main --workflow=ci.yml \
  --commit "$MERGE_SHA" --json databaseId --jq '.[0].databaseId')
gh run watch "$RUN_ID" -R jlevy/tbd --exit-status   # only proceed if this succeeds
git tag v0.2.0 "$MERGE_SHA" && git push --tags

# Update GitHub release after workflow completes
gh release edit v0.2.0 -R jlevy/tbd --notes-file release-notes.md
```

### Restricted Environments (via PR and API)

```bash
# Supply-chain review (Step 3) — never skip
PREV=$(git describe --tags --abbrev=0)
git diff $PREV..HEAD -- '**/package.json' pnpm-lock.yaml | less
pnpm audit && pnpm check:package-age

# Bump packages/tbd/package.json to 0.2.0 and prepend a "## 0.2.0" CHANGELOG section
git add . && git commit -m "chore: release get-tbd v0.2.0"

# Write release notes, push to branch
git push -u origin <branch-name>

# Create PR, merge, tag via API
gh pr create -R jlevy/tbd --base main --head <branch-name> \
  --title "chore: release get-tbd v0.2.0" --body-file release-notes.md
gh pr merge <pr-number> -R jlevy/tbd --merge
MERGE_SHA=$(gh pr view <pr-number> -R jlevy/tbd --json mergeCommit -q '.mergeCommit.oid')
# GATE: wait for main CI success on the merge commit BEFORE tagging (see Step 6).
RUN_ID=$(gh run list -R jlevy/tbd --branch main --workflow=ci.yml \
  --commit "$MERGE_SHA" --json databaseId --jq '.[0].databaseId')
gh run watch "$RUN_ID" -R jlevy/tbd --exit-status   # only proceed if this succeeds
gh api repos/jlevy/tbd/git/refs -X POST -f ref="refs/tags/v0.2.0" -f sha="$MERGE_SHA"

# Update GitHub release after workflow completes
gh release edit v0.2.0 -R jlevy/tbd --notes-file release-notes.md
```

## How Publishing Works

This project publishes via npm trusted publishing (OIDC) with provenance:

- **Trusted publisher**: npm is configured to trust GitHub Actions runs of `release.yml`
  in `jlevy/tbd` (see One-Time Setup).
  The workflow’s `id-token: write` permission lets the run mint an OIDC token that npm
  exchanges for publish access; there is no npm token secret.
- **Provenance attestation**: `NPM_CONFIG_PROVENANCE=true` adds signed build provenance
  (visible as `dist.attestations` on the published version).

The release workflow (`.github/workflows/release.yml`) triggers on `v*` tags and
publishes automatically.

It derives `TBD_VERSION_OVERRIDE` from the tag before any build so npm’s `prepack`
rebuild cannot turn an otherwise valid release into a git-derived development version.
Before publishing, it executes the compiled CLI and requires that version to match the
tag and package manifest, and it requires the source checkout to remain clean.
The packed web proof runs only in a disposable initialized repository; stateful package
QA must never target the release checkout itself.

## GitHub Releases

The release workflow automatically creates a GitHub Release when a tag is pushed:

- **Release name**: Matches the tag (e.g., `v0.2.0`)
- **Release notes**: Initially extracted from CHANGELOG; update with formatted notes
- **Pre-release flag**: Automatically set for versions containing `-` (e.g.,
  `1.0.0-beta.1`)

After pushing a tag:

1. Verify the release appears at: https://github.com/jlevy/tbd/releases
2. Update the release with formatted notes (Step 8 above)

## Troubleshooting

**Release workflow not running?**

- Ensure tag format is `v*` (e.g., `v0.2.0`)
- Check tag was pushed: `git ls-remote --tags origin`

**npm publish failing with auth errors (`need auth`, 401/403)?**

- Confirm the failing run is `release.yml`—trusted publishing rejects any other workflow
  filename with `npm error need auth`
- Check the trusted publisher config on npmjs.com still matches `jlevy/tbd` +
  `release.yml` with no environment set
- Confirm the workflow still declares `permissions: id-token: write`

**Release PR merged but tag never pushed (release stalled)?**

Symptoms: `packages/tbd/package.json` and the CHANGELOG on `main` show the new version,
but the tag, the GitHub Release, and the npm version don’t exist.
This is how v0.4.0 stalled: the session driving the release ended after the PR merge,
before the tag push that triggers `release.yml`.

Preferred fix—anyone with push access, from any machine:

```bash
git fetch origin main --tags
# MERGE_SHA = the release PR's merge commit; main CI must be green on it (Step 6 gate)
git tag vX.X.X "$MERGE_SHA"
git push origin vX.X.X
```

The tag push triggers `release.yml`, which publishes to npm and creates the GitHub
Release. Then finish Steps 7–8.

From a restricted Claude Code session (no tag/ref/release/dispatch access), run the
release from a branch-local copy of the workflow—this is how v0.4.0 was recovered:

1. On the session’s `claude/*` branch, temporarily replace
   `.github/workflows/release.yml` with a variant that (a) triggers on pushes to that
   branch, (b) creates or verifies the `vX.X.X` tag at the audited merge SHA via
   `gh api "repos/$GITHUB_REPOSITORY/git/refs" -X POST` using `GITHUB_TOKEN` (requires
   `permissions: contents: write`), then (c) checks out `refs/tags/vX.X.X` with
   `fetch-depth: 0` and runs the same build/publish/release steps as the real workflow
   (pass the version and tag name explicitly—`GITHUB_REF` is a branch here).
2. Keep the filename `release.yml`: trusted publishing is bound to it, and a
   differently-named copy fails with `npm error need auth`.
3. The branch workflow must run the publish steps itself: a tag created with
   `GITHUB_TOKEN` never triggers other workflows, so the real tag-triggered
   `release.yml` will not fire for it.
4. Revert the workflow to the `main` version in a follow-up commit immediately after the
   release verifies (Step 8), so nothing on the branch can publish again.

**First publish?**

- The package must already exist on npm before the workflow can publish
- Do a manual `npm publish --access public` first from `packages/tbd` directory

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
