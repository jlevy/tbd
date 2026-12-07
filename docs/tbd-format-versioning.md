---
title: tbd On-Disk Format Versioning
description: Internal guide for bumping tbd's on-disk format, handling old clients in new repos, and migrating new clients in old repos gracefully and idempotently
author: Joshua Levy (github.com/jlevy) with LLM assistance
---
# tbd On-Disk Format Versioning

An internal contributor guide for the `get-tbd` codebase, not a guideline shipped to tbd
users. It documents how to evolve tbd’s own on-disk format (`fNN` IDs in
`.tbd/config.yml` and `$GIT_COMMON_DIR/tbd/layout.yml`) without breaking older clients
or corrupting older repos.

tbd currently uses two synchronized format markers to gate compatibility between clients
of different versions and a repository’s on-disk state:

- `.tbd/config.yml` → `tbd_format` (the branch-visible format marker for the checkout
  config).
- `$GIT_COMMON_DIR/tbd/layout.yml` → `tbd_format` (the repo-scoped local layout marker
  for the shared common-dir sync machinery).

A third marker, the generated integration format stamped into managed agent surfaces, is
independent of these two and has its own section below.

[packages/tbd/src/lib/tbd-format.ts](../packages/tbd/src/lib/tbd-format.ts) is the
current single source of truth: `CURRENT_FORMAT`, `READABLE_FORMAT`, `FORMAT_HISTORY`,
the per-step migrations, and `formatUpgradeMessage` all live there.
`READABLE_FORMAT` is the maximum readable format (f09). `CURRENT_FORMAT` is the
automatic migration target and fresh-repository default (f08); see f09: Open-Valued Kind
for why the two differ.
The common-dir layout mirrors the active config marker.
When bumping `fNN` → `fNN+1`, follow the rules below and first decide whether the change
is universal or explicitly activated.

Generated session and closing launchers are content-managed artifacts, not additional
on-disk format markers.
They run the installed CLI after probing its ability to read the checkout and any newer
shared layout. If that probe fails, they read the single exact `tbd_fallback_version`
from `.tbd/config.yml` and validate it as SemVer.
A fallback must also be able to read a shared layout ahead of the checkout.
Bring that branch up to date or install a compatible CLI if its pinned release is too
old. As a result:

- compatible patch and minor releases update one central config pin without rewriting
  every launcher;
- launcher files change only when their actual behavior changes;
- a real format boundary still fails closed and uses the exact reviewed fallback.

Ordinary f08 setup uses the default fallback pin from `config.tbdFallbackVersion` in
`packages/tbd/package.json`. It identifies a compatible published release that has
passed the 14-day cool-off.
Setup records the running version separately in `tbd_version`. The format tests require
the default pin to read `CURRENT_FORMAT`. Update it when it no longer covers the runtime
contract.

Explicit f09 activation records the first compatible stable release or keeps a later
compatible stable pin already recorded in the checkout.
The package-age gate applies when the launcher needs to fetch the pin and fails if its
age cannot be verified.
An installed compatible CLI works immediately, even if the registry fallback has yet to
pass the cool-off. A fallback older than 0.12.0 supplies safe brief orientation, which
avoids its mutating docs refresh.
Existing custom `PRIME.md` content is preserved.
Full orientation and review operations need a review-aware CLI. Validate legacy session
and closing paths against tracked configuration and review state when changing the
fallback pin.

`tbd_fallback_version` is an additive f07 top-level key, so f07 clients preserve it and
its introduction does not itself require a format bump.
Do not bump `tbd_format` merely for a compatible implementation change to a
content-managed script.
Do bump when repository data becomes incompatible with older clients.

A format-stamped managed agent surface has its own marker, `AGENT_INTEGRATION_FORMAT`,
split from the repository format since the first release after 0.9.0 (see Generated
Integration Format below).
A repository-format bump no longer restamps generated surfaces, and an
integration-format bump migrates no repository.

## When a Config Schema Change Needs a Bump

Adding, removing, or changing the meaning of a config field is a format change.
Bump for it, and bump *unconditionally* in the release that ships the field, never
conditionally on whether a repository uses the feature: `tbd_format` is what tells an
older client whether it may rewrite this config at all, and a config can acquire the new
block by hand (or by a teammate’s commit) at any time.
A conditional stamp leaves exactly the window the gate exists to close.

As of `f07` `ConfigSchema` preserves unknown top-level keys, so a *purely additive* key
introduced after f07 survives a round trip through any f07-or-later client and does not
need its own bump. That does not apply to clients released before the key existed and
before f07: they parse in strip mode and drop what they do not know.
The `integrations` block was lost that way three times during the Linear pilot, which is
what f07 exists to stop.

Bump when: existing field meaning changes, a field is removed or renamed, or losing the
new field to a pre-f07 client would be damaging.
Do not bump for: additive keys once every client in use is f07 or later.

**Release sequencing.** Never commit a new format stamp to a repository before the
client that supports it is published.
The stamp locks out every unpublished-from client immediately, including agent sessions
that install `get-tbd@latest` at startup, and the upgrade message it prints cannot be
satisfied until the release is on npm.
Land the bump, publish, then let repositories stamp.

## Generated Integration Format

Generated agent surfaces carry a marker that is independent of the two `tbd_format`
markers: the `format=` field of the `AGENTS.md` managed block’s begin marker
(`<!-- BEGIN TBD INTEGRATION format=f101 surface=agents-md -->`) and of the
`DO NOT EDIT` marker in every generated `SKILL.md`. Its value is
`AGENT_INTEGRATION_FORMAT` in
[packages/tbd/src/lib/integration-paths.ts](../packages/tbd/src/lib/integration-paths.ts).
`tbd setup` and `tbd doctor` compare the stamp they find against that constant, and a
stamp above it is a hard stop with the upgrade message: setup refuses to rewrite the
surface, and doctor reports it as `too-new`. Generated hook scripts are not stamped;
they are content-managed and probe the repository format (`tbd_format`) at runtime.

Through tbd 0.9.0 the constant aliased `CURRENT_FORMAT`, so the two series share the
values f01 through f08 and every repository-format bump also restamped the generated
surfaces. The first release after 0.9.0 splits them.
The reason is the policy grants block inside the `AGENTS.md` block: a release without
grant support regenerates the block and deletes the grants, so the block must be stamped
with a value older releases refuse, and that must neither migrate every repository nor
spend the next repository format.

**The integration series continues at f100.** Its values are three digits (f100, f101,
and so on), counting up by one, while repository formats stay two digits (f01 through
f99). The value follows from these constraints:

- Every release that reads the stamp, old and new, parses it as `format=f(\d+)` and
  compares the number, so a pre-split release refuses any three-digit value.
  tbd 0.9.0 compares against its own f08; a value that does not parse as `fNN` above f08
  would be rewritten, and a grants block with it.
  This rules out a second field (`integration=…`), a suffix (`f08.1`, `f8a`), and any
  prefix other than `f`.
- The repository series continues past f08 (f09 for open-valued kind, f10 for the
  native-comments candidate), so a two-digit integration value would collide with a
  repository format and could be read as one.
- Width is the remaining degree of freedom.
  A three-digit stamp is unambiguous to a reader, outranks every possible pre-split
  ceiling (a pre-split release aliases a two-digit repository format), and can never be
  accepted as a repository format, because `FORMAT_HISTORY` membership, not numeric
  order, decides repository compatibility.

Bump `AGENT_INTEGRATION_FORMAT`, not `CURRENT_FORMAT`, when a generated surface changes
so that an older release rewriting it would lose data or break the surface.
Do not bump it for a wording change: those are refreshed by content comparison and
reported as `stale`. Bump `CURRENT_FORMAT` alone for repository changes; the generated
surfaces do not depend on the repository format.
A change that needs both bumps both.
The unit tests in `tests/tbd-format.test.ts` pin the current value, prove it outranks
every pre-split ceiling, and prove the pre-split stamps are upgraded in place;
`tests/setup-flows.test.ts` and `tests/doctor-managed-surfaces.test.ts` exercise the
refusal and the in-place upgrade through the CLI.

For f101, ordinary `setup --auto` stops at the first stamped skill before rewriting
hooks. Released f100 clients that are explicitly limited to `--surfaces=codex` never
inspect a stamped skill or `AGENTS.md`. They can still restore old scripts and duplicate
Codex handlers. Upgrade every client that writes agent surfaces before using selective
setup. If an old selective setup ran, a current `tbd setup --auto` restores the managed
commands and removes duplicate managed handlers while preserving unrelated hooks.
Repository data remains f08 and compatible clients can continue ordinary bead work.

Publish the compatible package before committing f101 or f102 stamps in this repository.
Keep the source checkout’s generated skill and `AGENTS.md` stamps at the published
ceiling during release preparation.
After publication, run the published `tbd setup --auto`, review all generated changes,
and commit the resulting stamps and managed files together.
Tests generate f102 surfaces in isolated repositories during preparation.

`f102` marks the addition of the default Antigravity hooks surface (`.agents/hooks.json`
and `.agents/scripts/tbd-*.sh`), the opt-in Gemini CLI surface (`.gemini/settings.json`
and `.gemini/scripts/tbd-*.sh`), split portable vs.
Claude `SKILL.md` frontmatter (omitting Claude-only `allowed-tools` from
`.agents/skills/tbd/SKILL.md`), and capability-checked `tbd hook` JSON launchers.
An f101 client would re-add `allowed-tools` to `.agents/skills/tbd/SKILL.md` and lacks
`tbd hook`, so `f102` stops f101 clients at the stamped skill and `AGENTS.md` surfaces
while JSON hook launchers emit a safe `{}` no-op when invoked under an older local CLI.

## f09: Open-Valued Kind

f09 changes a bead’s `kind` from a closed enum to any nonempty string, so a new kind
label can be added without another bump
([decision beads plan](project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md)).
tbd v0.13.0 reads f09 and lets an initialized repository activate it explicitly.
Fresh setup and automatic migration target f08. Activation stamps repository metadata
and preserves existing bead files byte for byte.
Clients that support f09 read and merge any nonempty kind.
Writing a kind outside the f08 set requires f09, and typed CLI input uses `KNOWN_KINDS`.

It is required because an f08 client reads `kind` as a closed enum and silently skips a
bead whose kind it does not know: one warning, exit status zero, and the bead disappears
from `tbd list` and `tbd ready` together with its `blocks` edges, so the work it gates
looks ready. The stamp turns that into a refusal, within the limits below.

**What the stamp fences, and what it does not.** The format is stamped in two places:
the `.tbd/config.yml` of each branch, and the `layout.yml` of each clone (in Git’s
common directory). Beads live on the shared `tbd-sync` branch and carry no format marker
that released clients check.
An f08 client refuses a clone whose layout is f09, and a checkout whose config is f09.
It is not fenced on a clone whose layout was never stamped, while that clone has a
branch checked out whose config predates the stamp: on another machine, or in a fresh
clone of an old branch.
There it reads `tbd-sync` and can skip beads of kinds it does not know.
So upgrade every machine that writes beads to a release that reads f09 before
`decision`, `review`, or `handoff` beads are created, and treat the stamp as a guard for
each clone, not a lock over the repository.

### Activate f09

Before publishing a new-kind bead, upgrade every client that uses the repository’s bead
store, including agents, CI and other worktrees or clones.
Use a published f09-capable tbd, starting with v0.13.0. An installed compatible binary
works immediately. The launcher’s registry fallback uses the package-age rule, so each
client needs an eligible version or a user-approved exception if it must install a newly
published release.

```sh
tbd --dry-run config activate-format f09
tbd config activate-format f09
git add .tbd/config.yml
git commit -m "Activate f09 bead kinds"
```

Publish the config commit through the repository’s normal Git workflow before sharing
new-kind data on `tbd-sync`. Update other active branches with the commit.
`tbd config get tbd_format --effective` checks the checkout and the clone’s shared
layout. An older client that sees the f09 marker stops with an upgrade error.
A client in a separate, unstamped clone still needs the coordinated upgrade described
above.

Activation writes the shared local layout first, then the checkout config with a
compatible fallback pin.
Running it again completes an interrupted activation.
A shared layout can also be ahead of the config when a different branch still says f08.
In that state, the clone retains its guard against older clients, and the older checkout
still uses the f08 authoring rules.
Activate that checkout explicitly or bring its branch up to date.
Once any f09-only data exists, safely convert or remove it from all copies before
removing the format stamps for a downgrade.

### Add Future Kinds Without a Format Bump

Treat `kind` as an open label on disk.
A new kind can use f09 when the ordinary lifecycle and default traits are safe for
clients that do not recognize the label.
Keep CLI authoring on the known-kind registry so typos are reported.
The merge and read paths should keep unrecognized values intact.
Keep new descriptive fields optional and verify that the oldest supported writer
round-trips them through an ordinary edit, merge, workspace import, and sync.

Specify consequential behavior separately from presentation.
If ignoring a new field or behavior can release a blocker, discard data, or bypass an
approval, require a compatibility guard that already-released clients enforce.
An unknown field that an older client preserves can still be ignored by its logic.
Use an explicit format boundary when a safe guard is unavailable.
Add a mixed-version test showing that an older client either operates safely or stops
with upgrade advice.

## Explicit Activation for Additive Data Collections

Some future collections are additive on disk but unsafe for an older writer to ignore.
Native comments are the first such case: an f08 client can transfer an unknown
`comments/` path, yet its broad stage, recovery, and source-clearing operations do not
validate immutability or guarantee preservation.
Treating the collection as “just files” would make an old client appear compatible while
it could delete or rewrite durable records.

The candidate f10 native-comment format is therefore a narrow exception to the normal
automatic migration rule.
(It was planned as f09 until open-valued kind took that number on 2026-12-02.) Changing
`CURRENT_FORMAT` alone would make every existing repository migrate and every fresh
repository start on f10 before users had inventoried their writers or elected to enable
comments.
Before f10 is implemented, split these roles in code even if the final constant
names differ:

- **Readable ceiling:** newest repository format the binary can parse and preserve
  (split for f09: `READABLE_FORMAT`)
- **Automatic migration target:** format reached by ordinary setup or first write
  (`CURRENT_FORMAT`, which is also the fresh-repository default today)
- **Fresh-repository default:** format stamped by a new initialization
- **Active repository format:** committed `tbd_format` selected for one repository
- **Common-dir layout format:** local marker that must agree with the active repository
- **Generated integration format:** compatibility marker for managed agent surfaces
  (already split: `AGENT_INTEGRATION_FORMAT`, see Generated Integration Format)

Supporting f10 and activating f10 are separate events.
The required sequence is:

1. Ship an f08-compatible preservation release that guards every comments and quarantine
   path during sync, workspace/outbox handling, import, repair, and history recovery.
2. Establish that release as the minimum binary for every known writer and complete the
   format-evidence gate.
3. Release a binary whose readable ceiling includes f10 while its automatic migration
   target and fresh default remain f08.
4. Run an explicit enable command that verifies writer inventory, writes the complete
   candidate layout, and commits the f10 config stamp only after local state is valid.
5. Distribute that commit before any native record is created; every writer rechecks the
   active format while holding the shared lock.

Git cannot fence a pre-preservation binary working from a stale clone that has not seen
the activation commit.
The enable command must report this limit and require bounded writer-inventory evidence;
the format marker is a compatibility gate, not a distributed lock.

The exact candidate contract and open gates are maintained in the
[native comment architecture](project/architecture/current/arch-native-comments.md).
Until those gates close, no released binary reads f10. Because compatibility is decided
by position in `FORMAT_HISTORY`, an opt-in f10 sits after the universal f09: an f10
repository is also an f09 repository.

## Old Client in a Newer Repo: Fail Closed, Never Silently Downgrade

An older `tbd` (built with a smaller `READABLE_FORMAT`) that encounters either marker
with a future `tbd_format` MUST:

- Throw `IncompatibleFormatError` (`packages/tbd/src/file/config.ts`) or
  `CommonDirLayoutError` with
  `formatUpgradeMessage('<location>', foundFormat, supportedFormat)` and exit non-zero.
- Tell the user the supported format, the found format, and the upgrade command
  (`npm install -g get-tbd@latest`).
- Never silently strip new config fields, never fall back to a legacy code path, never
  overwrite the new marker with an older format.

This is enforced at two read points: `checkFormatCompatibility` in
`readConfigWithMigration` (config) and `isCompatibleFormat` in `validateCommonDirLayout`
(layout). Both are exercised by `tests/cli-format-compatibility.tryscript.md` and
`tests/cli-shared-common-dir-worktree.tryscript.md`.

`tbd doctor` and `tbd doctor --fix` must SURFACE the upgrade message clearly, not hide
it behind a generic “invalid config” or “worktree corrupted” error.
`checkConfig` and `checkCommonDirLayout` in `packages/tbd/src/cli/commands/doctor.ts`
distinguish these errors and report the actionable upgrade text.

## New Client in an Older Repo: Migrate Gracefully and Idempotently

When a new client loads an older repo migration runs automatically.
It MUST:

1. **Be idempotent.** Re-running migration after success is a no-op.
   Re-running after a partial failure picks up where it left off and reaches the same
   final state.

2. **Hold the shared lock for the duration** via `withSharedDataSyncLock`
   (`$GIT_COMMON_DIR/tbd/locks/data-sync.lock`). Concurrent agents from sibling
   worktrees must not race migration.
   Reads probe first and acquire the lock only when migration is actually needed;
   writers always hold the lock.

3. **Order writes so each intermediate state is recoverable**:

   1. Migrate local on-disk state first (worktree layout, data files, branch ownership).
   2. Write `$GIT_COMMON_DIR/tbd/layout.yml` with the new format.
   3. Write `.tbd/config.yml` with the new format LAST.

   The config write is the “publish” step that locks out older clients, so it MUST be
   the final action of a successful migration.

4. **Be safe to interrupt at every step.** If migration crashes before the config bump,
   the repo is still usable by the old client (it sees the old format).
   If migration reaches the config bump, the shared layout MUST already be valid and
   self-consistent so old clients see the closed door and new clients see a complete
   layout.

5. **Use signing-agnostic commits** for every internal `tbd-sync` write.
   All internal commits go through `gitCommit()` (`packages/tbd/src/file/git.ts`) which
   sets `-c commit.gpgsign=false`. Machine-generated data commits must not depend on the
   user’s ambient `commit.gpgsign` config: in signed-by-default environments without a
   usable key a failed sign leaves migration unfinished and surfaces as a “worktree
   corrupted” failure on the next command.

## Mismatch Recovery: Route Through `tbd doctor --fix`

A valid shared layout ahead of a checkout can be normal.
The clone retains the higher compatibility floor and the checkout keeps its authoring
rules. If explicit f09 activation was interrupted after writing the layout, rerun
`tbd config activate-format f09`.

Use `tbd doctor --fix` when layout metadata is invalid or inconsistent.
Doctor rereads the config and layout under the shared lock.
A recoverable, recognized format marker sets a minimum for the repair, even if other
layout fields are damaged.
For an unsupported marker, use a compatible client.
For an unreadable marker, restore the stamp from a trusted source before repairing.
Deleting it from an older checkout can expose newer data to an incompatible reader.

## Required Pieces When Adding a New Format

For a universal migration from `fNN` to `fNN+1`:

1. Add the new format to `FORMAT_HISTORY` in `packages/tbd/src/lib/tbd-format.ts`.
2. Add a `migrate_fNN_to_fNN+1()` migration function, gated in `migrateToLatest` on the
   target reaching the new ID.
3. Bump `READABLE_FORMAT` to the new ID; in a later release, at least 14 days after the
   first is published, bump `CURRENT_FORMAT` and re-pin `tbdFallbackVersion`.
4. Add unit tests proving (a) `fNN` migrates to `fNN+1` idempotently and (b) older
   format-compatibility checks reject `fNN+1`.
5. Add a golden tryscript scenario for the future-format rejection case (an `fNN`-era
   stand-in client against the migrated repo).
6. Update `checkConfig` and `checkCommonDirLayout` in `doctor.ts` if the new format
   requires new diagnostics.
7. Document the user-visible upgrade in the next `CHANGELOG.md` entry (assembled at
   release time from commits): “every machine that touches this repo must upgrade tbd to
   the new version, older clients will fail closed.”

For an explicitly activated format, complete the same history, compatibility,
diagnostic, and release-note work, but do not point ordinary migration or fresh setup at
the new format. Instead, add tests that prove:

1. A supporting binary reads both the prior default and the activated format.
2. Ordinary setup, first write, and fresh initialization remain on the prior default.
3. The explicit activation path publishes local layout state before the config stamp.
4. A writer rechecks the active format under the shared lock.
5. A prior client fails closed after it observes the activation commit.
6. Existing records survive activation byte for byte.
   For a new collection, also test the preservation-floor client through broad Git and
   recovery paths.

### Bumping the Generated Integration Format

For a change to a generated agent surface that older releases must not rewrite:

1. Bump `AGENT_INTEGRATION_FORMAT` in `packages/tbd/src/lib/integration-paths.ts` by one
   and extend the history comment there.
2. Update the pinned value in `tests/tbd-format.test.ts`, and keep the too-new fixtures
   in the setup and doctor tests stamped above the new value.
3. Regenerate the committed `AGENTS.md` and skill copies in this repository with
   `tbd setup --auto`, since doctor reports them as stale until then.
4. Note in the changelog that older tbd releases refuse to rewrite the generated
   surfaces until upgraded; the repository format and its migrations are unaffected.

## Reference Design

Implementation reference: the `f03` → `f04` migration that introduced the shared
common-dir sync worktree
([docs/project/specs/done/plan-2026-05-17-shared-common-dir-sync-worktree.md](project/specs/done/plan-2026-05-17-shared-common-dir-sync-worktree.md),
§Format And Layout Versioning, §Migration And Compatibility, §Post-Review Hardening).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
