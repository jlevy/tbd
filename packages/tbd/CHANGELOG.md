# get-tbd

## 0.14.0

Run `tbd setup --auto` after upgrading to refresh the project’s agent integrations.
Fresh repositories still use `f08`, with explicit `f09` activation available.
Generated agent integrations use `f102`. Use get-tbd 0.14.0 or later to refresh those
files in a shared checkout.

### Features

- **Antigravity.** Default setup installs session orientation and a closing reminder
  alongside the portable skill.
  Conversation IDs let concurrent Antigravity sessions claim beads under distinct
  identities. The new `tbd hook` commands provide the adapters used by the generated
  launchers.
- **Gemini CLI.** Add `gemini` to `--surfaces` to enable startup context and a closing
  reminder. The Antigravity and Gemini CLI hooks use a hook-capable local tbd or a
  compatible pinned fallback that meets the package cool-off policy.
- **Agent diagnostics.** `tbd prime --status` shows the active format, identity, and
  policy grants without rereading the skill.
  `tbd status` reports installed hook surfaces, `tbd sync` shows phase timings, and
  `tbd doctor` helps diagnose protected Git directories and shadowed global installs.

### Fixes

- Claude Code and Codex receive the closing checklist as context after a Git push.
- Agent tool terminals avoid pagers, spinners, and automatic color when conditions
  indicate noninteractive output.
- `tbd docs unfork --dry-run` preserves forked files and the manifest.
  `tbd docs status` reports when resolved conflict markers still need a
  `tbd docs update` to clear the manifest flag.

### Guidelines and Content

- The installed skill routes requests through one command index and includes examples
  from the bundled shortcuts.
  Claude Code retains its own skill permissions header.
- Delegation and setup guidance covers Antigravity, Gemini CLI, Claude Code, and Codex.
  GitHub review shortcuts pin formal reviews to the reviewed commit and describe how to
  retrieve formal reviews, inline findings, and conversation comments.

[Full commit history](https://github.com/jlevy/tbd/compare/v0.13.0...v0.14.0)

## 0.13.0

This release reads repository formats through `f09`. Fresh setup and automatic migration
use `f08`. To use the dedicated `decision`, `review`, and `handoff` kinds, upgrade the
clients that use the repository’s bead store and run `tbd config activate-format f09`.
Commit and share the resulting `.tbd/config.yml` before publishing new-kind beads.
Activation preserves existing bead files byte for byte.
The launcher still applies the package-age rule when it needs to install a fallback.

### Beads and documents

- **Review and handoff documents.** Keep a standalone report, include complete Markdown
  in a bead with `--definition-file` or redirected stdin, or link a committed repository
  file with `--definition-path` and an optional branch.
  Definitions work on ordinary f08 beads.
  The bundled review and handoff shortcuts explain each form.
- **File input.** Create and update accept `--description-file` and redirected
  `--description -`. Create retains `-f` and `--file` as aliases.
  YAML export edits use `update --from-file`. The advertised, unimplemented create
  option has been retired.
- **Decisions.** Record an answer as proposed, tentative, or final.
  Release of work that needs a decision follows approval of the current answer.
  The managed `decisions` policy records whether agents must ask, may approve tentative
  use, or may give final approval within their authority.
  Review and handoff records retain the ordinary bead lifecycle.

### Fixes and validation

- Concurrent duplicate closure and reopening preserve a valid bead and keep competing
  outcomes recoverable.
  Sync refuses to stage an interrupted merge.
- Beads reimport preserves native document fields and refuses when existing identities
  cannot be read. Setup leaves the original Beads store enabled when import fails.
- Change reports and watches keep Git batches within the output limit when beads include
  large documents. Local snapshot reads and linked-document reads use local Git objects.
- CLI startup loads the Markdown renderer on demand.
  The packed CLI includes the renderer and its runtime dependencies.
- Hosted validation covers matching f08 writers, older-format upgrades, and the
  supported Linux, macOS, and Windows builds.

## 0.12.1

This patch updates the bundled CI, release, and pull-request review guidance.
Repository data uses format `f08`, and generated agent integrations use `f101`.

### Upgrade

After the release meets your package cool-off policy, upgrade tbd and run
`tbd setup --auto` in each project to refresh its bundled guidelines and installed
skill.

### What’s Changed

#### Guidelines and Content

- `ci-and-gates-rules` scopes superseded-run cancellation to pull-request validation,
  serializes publication by release identity, and checks who can write to dependency
  caches and which jobs can restore them.
  It also covers measured runner timeouts, reusable workflow jobs, and the bounded waits
  in publication jobs.
- The pnpm, Bun, Electron, and Tauri release examples disable GitHub Actions caches for
  release artifacts and link to the guidance on separating build and publication
  authority.
- `review-and-merge-prs` checks overlapping changes against the current target tip and
  PR head before each merge.

#### Security

- The dependency lockfile matches v0.12.0, and the production audit reported zero
  advisories. The full audit added a moderate `minimatch` advisory in lint and coverage
  tooling. [Advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4)

[Full commit history](https://github.com/jlevy/tbd/compare/v0.12.0...v0.12.1)

## 0.12.0

This release adds a bead review queue, an opt-in `pr-delivery` policy, and a Workmap
view in `tbd web`. It also hardens agent hook startup, keeps doc refreshes from
rewriting tracked configuration, and verifies concurrent fetch recovery before reporting
sync success.
The repository data format remains `f08`; generated agent integrations move
to `f101`.

### Upgrade

After 0.12.0 is published and meets your package cool-off policy, upgrade every client
that writes agent surfaces before regenerating and committing `f101` files.
Ordinary `f08` bead work remains compatible with older `f08` clients.
Install the release, then run setup from each project’s root to refresh its managed
agent files and bundled guidelines.

```bash
npm install -g --ignore-scripts \
  --before="$(node -p 'new Date(Date.now() - 14 * 86400000).toISOString()')" \
  get-tbd@0.12.0
tbd setup --auto
```

Setup adds the `pr-delivery` rule to the managed `AGENTS.md` block; until you run it,
`tbd doctor` reports the block stale.
In a project with `github-editing: granted`, agents now ask once before opening a PR the
request did not ask for; `tbd policy grant pr-delivery` lets them deliver without
asking.

Ordinary setup with the published 0.11.0 client refuses `f101` skills before rewriting
hooks. The selective Codex exception and repair are described under Known Issues.

Setup records the running release separately from its compatible fallback, which is
pinned to the already-published, aged 0.11.0 release.
Downstream setup checks for `f101` must compare `.tbd/config.yml`’s
`tbd_fallback_version` with `config.tbdFallbackVersion` in the installed `get-tbd`
package manifest. Checks for legacy `f100` setup output retain their installed-version
comparison. When a hook uses a local or fallback CLI older than 0.12.0, it requests safe
brief orientation to avoid that client’s mutating full docs refresh.
Existing custom `.tbd/PRIME.md` text is preserved.
Use 0.12.0 for full orientation and the review queue.

Codex hooks now resolve the nearest Git root under its default project markers, and
setup installs their wrappers there.
Windows Codex hooks require Node and Bash on PATH. After setup changes an installed
command, run `/hooks` to review the updated hooks before relying on them.

Use 0.12.0 for review operations and for closing or reopening a bead with review
history. Older `f08` clients preserve review fields on ordinary edits but do not
understand the review queue or release dependents while a blocker awaits review.
An older client that closes and then reopens a pending bead can retain its stale review
flag; use a review-aware client for both operations.

Scripts that read `tbd sync --status` should check the `synced` change under Fixes: it
can now be false where 0.11.0 reported true.

### What’s Changed

#### Features

- **Bead review queue**: `tbd review request <id>` puts the bead in the review queue
  with `status: in_progress` and `review: pending`; sign-off is still due.
  Its dependents become eligible once their other blockers clear and remaining readiness
  conditions hold. `tbd review accept <id>` closes it as completed;
  `tbd review reject <id> --reason "…"` reopens it and lists dependent work already in
  progress or closed that may be at risk.
  - The commands accept several IDs.
    `tbd list --review pending` shows the queue, and `tbd stats` and `tbd prime` report
    its size. `tbd ready`, `blocked`, `watch --ready`, and the web viewer apply the same
    dependency rule.
  - Sync preserves whole review transitions and orders competing outcomes by their own
    timestamps. When conflicting offline outcomes cannot be ordered, dependents stay
    blocked and the discarded outcomes appear in the attic.
- **Opt-in PR delivery policy**: `tbd policy grant pr-delivery` records `autonomous`,
  under which a request for a change is also the request for its PR: a layer on a
  GitHub-native stack when the work builds on an unmerged PR and `github-stacked-prs` is
  granted (or a stack was requested), and otherwise a standalone PR. `ask`, the
  unanswered and revoked value, asks once before opening a PR the request did not ask
  for.
  - It acts only with `github-editing: granted`. `tbd doctor`, `tbd policy show`
    (`inert` in `--json`), `tbd prime`, and `tbd policy grant`, `revoke`, and `set` warn
    when it cannot take effect.
  - It authorizes no merge and changes no review requirement, which stay under
    `github-merge` and `pr-review-requirements`. It is outside the recommended set, and
    `setup-tbd` asks about it separately.
- **Workmap view in `tbd web`**: a `list | workmap` chooser shows the board’s filtered
  and sorted rows as cards grouped by the value of a label prefix your labels already
  use, such as `area:`, with `conflicting` and `ungrouped` buckets.
  - `tbd web --view workmap` and `--group-prefix <prefix>` set the page link (`Page:` in
    the startup output, `pageUrl` in `--json`). Choices made in the page are written to
    its address, so a link reproduces the view.
    Cards expand by keyboard or pointer.
  - `tbd web --open` opens only http and https URLs, and on Windows escapes the URL so
    `cmd.exe` reads it literally.

#### Fixes

- **Hook startup and reminders**: session and closing scripts find their repository from
  their installed location and report failures instead of silently skipping work.
  Closing reminders recognize pushes with Git options and literal supported-shell
  wrappers, including `git -C dir push` and `bash -c "git push"`.
- **Node and PATH diagnosis**: hooks preserve the session’s PATH priority instead of
  putting `/usr/local/bin` first, so an older Node there no longer shadows the selected
  runtime. Unsupported runtimes get an explicit Node 22.12.0 requirement before a CLI
  probe or registry fallback.
- **Codex hook boundaries**: Git-root wrappers keep a nested directory without its own
  Git repository from supplying the project’s hook script.
  Setup refreshes recognized managed commands and removes duplicate managed handlers
  while preserving unrelated hooks.
- **Concurrent-fetch recovery**: after a failed fetch, full sync accepts a verified
  matching remote tip or a successful push of queued local work.
  If neither can be verified, it exits nonzero with a retry message instead of reporting
  “Already in sync”. It also fails explicitly when the remote branch is known to be
  absent and stale local tracking state would suppress a push.
  Choose `tbd sync --push` only if you intend to republish the branch.
- **Concurrent stale-lock recovery**: waiting commands retry when another process
  replaces a legacy lock owner file during recovery, instead of aborting with a
  filesystem type error.
- **Explicit Linear imports identify their local beads**:
  `tbd integration sync --pull --external <key or URL>` prints the tracker key and
  usable public bead ID for both new imports and existing links, ready for `tbd show`.
  `--json` adds `selectedInbound` entries with `imported` or `existing` dispositions;
  failed imports are not reported as successful selections.
- **`tbd sync --dry-run` writes nothing**: a dry run refreshed the docs cache and
  `.tbd/config.yml`, and could re-create a missing tbd-sync worktree or migrate the
  config. It now changes no files and prints `[DRY-RUN] Would sync docs: …` and
  `[DRY-RUN] Would sync repository`.
  - It stops with the real run’s error where the real run would stop before doing any
    work: a worktree that only `tbd doctor --fix` can repair, or shared lock state whose
    file permissions deny this process the write.
    A policy sandbox or read-only mount is still reported only by the real run.
  - `--json` prints one document that keeps `action`, `syncBranch`, and `remote` and
    adds `prepareDataSyncState`, `docs`, and `integrations`. `tbd docs sync --dry-run`
    reports pending doc changes the same way.
- **`tbd sync --status` is read-only**: it took the sync lock, advancing the data-sync
  epoch on every call, and could re-create a missing worktree or migrate the config.
  It now changes no tbd state and reports a missing worktree.
  It reads the remote tip without moving the remote-tracking ref or writing
  `FETCH_HEAD`, so it cannot race a concurrent `tbd sync`. It no longer drops the first
  character of the first changed path (`tbd/data-sync/…` for `.tbd/data-sync/…`).
- **`tbd sync --status` reports in sync only after comparing the remote’s tip**: 0.11.0
  also reported `synced: true` where nothing had been compared.
  - `synced` is now false with an unreadable remote or no sync remote, with a remote
    that lacks the sync branch (every local commit counts as ahead), in a fresh clone
    before the first data command creates the local branch (every remote commit counts
    as behind), and when the tip was read but its commits could not be fetched.
  - The exit status is still 0, and every key 0.11.0 printed keeps its name and type.
    `--json` adds `remoteChecked`, `remoteTip`, `fetched`, and `worktree`, and explains
    an unread or unfetched remote in one JSON line on stderr.
- **Doc refreshes preserve tracked configuration**: the doc cache refresh performed
  during `tbd sync`, `tbd docs sync`, and automatic refreshes leaves `.tbd/config.yml`
  unchanged. Bundled docs are discovered in memory and configured sources override them.
  An `internal:` source absent from the running version produces a warning while its
  config entry and cached copy are retained for teammates using another version.
  Forking or updating a fork requires verified cached source provenance, and unsafe
  cache or state paths are rejected before writing.
- **Doc sync output strips control characters**: doc paths and error text from
  `.tbd/config.yml` and the doc sources can no longer clear the screen, retitle the
  terminal, or reorder the line.
- **`tbd docs list` shows the `docmap-format` reference’s title and description**: its
  frontmatter did not parse in 0.11.0.

#### Security

- `pnpm-lock.yaml` is byte-identical to v0.11.0, so the resolved dependency tree is
  unchanged. The production audit reports no known vulnerabilities.
  All 31 dependency pins and the reviewed 0.11.0 fallback pass the 14-day age check.
- GitHub Actions pins were updated under a
  [documented 14-day cool-off exception](https://github.com/jlevy/tbd/pull/329#issuecomment-6934985136).
  CI now runs with a read-only token by default and does not persist checkout
  credentials, and Dependabot waits 14 days before proposing an action update.

#### Guidelines and Content

- Generated Claude tier-agent Markdown ends with the Common Documentation Guidelines
  footer.
- A new opt-in shortcut, `coordinate-collaborators`, covers several agents or people
  claiming beads at the same time: distinct acting names, checking the
  `tbd start --json` result rather than the exit code, how claims reach linked worktrees
  and separate clones, and explicit takeover.
  The skill, `tbd prime`, `agent-handoff`, and `delegate-to-subagents` route to it; the
  session closing protocol is unchanged.
- `agent-policy-grants` gains a PR Delivery section, and `setup-tbd`, `stacked-prs`,
  both `create-or-update-pr` shortcuts, `delegate-to-subagents`, and the skill state the
  `pr-delivery` rule.
- Planning and implementation guidance records decisions in task beads and distinguishes
  approval required before use from a tentative outcome authorized for provisional use
  while awaiting sign-off.
- Python guidance requires pytest to retain failed tests’ temporary directories, covers
  its setup and teardown limitations, and explains how hooks and fixed `--basetemp`
  paths avoid losing diagnostics or accumulating old runs.
- `new-guideline` uses automatic bundled-doc discovery rather than asking authors to
  register every guideline in `.tbd/config.yml`.
- Requests to read or work on a named Linear issue route through
  `tbd integration sync --pull --external` and then `tbd show`, using a local linked
  bead without writing to the tracker.
- Supply-chain guidance defines opt-in first-party age exemptions with explicit
  maintainer approval, registry and publisher verification, and named package scope.
  Third-party dependencies keep the default cool-off unless separately approved; exact
  pins, disabled install scripts, provenance checks, and audits still apply.
  Package-manager examples preserve the surrounding age policy, including explicit uv
  configuration files.

#### Documentation

- **Plan-command proposal**: the design describes plan annotations, validation,
  interrupted-import recovery, and reservations shared across worktrees.
  These remain proposed commands and future implementation work.

### Known Issues

- **Older selective Codex setup**: 0.10.0 and 0.11.0 run with `--surfaces=codex` alone
  do not inspect a stamped skill or `AGENTS.md`, so they can restore older scripts and
  duplicate managed handlers despite `f101` skills elsewhere in the repository.
  Upgrade every setup writer before selective setup.
  If a selective downgrade occurred, rerun current `tbd setup --auto`, then review any
  updated Codex hooks in `/hooks`.

[Full commit history](https://github.com/jlevy/tbd/compare/v0.11.0...v0.12.0)

## 0.11.0

This release secures Markdown frontmatter parsing, keeps the managed `AGENTS.md` block
stable under formatters, and updates the desktop app guidelines.
Existing projects can upgrade in place.
The repository format remains `f08` and the generated agent integration format remains
`f100`.

### Upgrade

Once the release meets your package cool-off policy, install it and run setup from each
project’s root to refresh its managed agent files and bundled guidelines.

```bash
npm install -g --ignore-scripts \
  --before="$(node -p 'new Date(Date.now() - 14 * 86400000).toISOString()')" \
  get-tbd@0.11.0
tbd setup --auto
```

If your application imports schemas from `get-tbd`, use Zod 4 in code that composes
those schemas or infers their types with `z.infer`. Read validation errors through
`error.issues`. The exported `Timestamp` schema is now a union, so use `.refine()` for
additional validation instead of string-only methods such as `.min()`. It accepts UTC
timestamps with or without seconds.
See the [Zod 4 migration guide](https://zod.dev/v4/changelog).

### What’s Changed

#### Security

- Markdown frontmatter is restricted to YAML even when the file starts with a byte-order
  mark. Explicit JavaScript frontmatter is rejected before it can execute.
- The runtime dependency on Zod is upgraded from 3.25.76 to 4.6.7, which fixes excessive
  validation work on oversized arrays with length limits.
  The runtime audit reported zero advisories and all dependency pins passed the 14-day
  age check. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

#### Fixes

- Running setup after a Markdown formatter no longer rewrites an equivalent managed
  `AGENTS.md` block or its policy grants.
- The GitHub CLI installer preserves the executable it replaces, reserves distinct
  backup paths for concurrent installs, and avoids backing up its own managed copy.
- Upgrade messages name the version recorded by the project when available and provide
  an install command that observes the package cool-off period.

#### Guidelines and Content

- New guides cover native macOS WebKit shells and Python runtimes for desktop apps,
  including local process startup and shutdown, packaging, and code signing.
- The Electron, Tauri, and Electrobun guides cover framework-specific trust boundaries,
  packaging, and distribution.
- GitHub setup guidance covers safer CLI replacement and working within brokered Git
  permissions.

[Full commit history](https://github.com/jlevy/tbd/compare/v0.10.0...v0.11.0)

## 0.10.0

This release adds project policy grants, a consistent PR review lifecycle, and generated
sub-agent definitions for Claude Code and Codex.
It also improves dependency diagnosis and protects local work during setup and
sync-worktree recovery.
The repository format remains `f08`; generated agent integrations move to `f100`.

> [!IMPORTANT]
> Upgrade every clone that runs `tbd setup` in a shared repository before committing
> regenerated agent files or recording policy grants.
> tbd 0.9.0 and older refuse to rewrite `f100` agent surfaces, protecting grants that
> those versions do not understand.
> Their setup may update `.tbd/config.yml` before refusing; discard that setup-only
> config change and rerun setup after upgrading.
> Ordinary issue commands, sync, and existing session hooks remain compatible with the
> `f08` repository.
> 
> Older clients read the first `format=f<N>` string anywhere in `AGENTS.md`. A stray
> format string in prose above the integration block can bypass their refusal and allow
> them to remove grants.
> Check for such strings before an older client runs setup.
> This release reads format stamps only on marker lines.
> 
> `tbd setup` and `tbd policy` require `AGENTS.md` to be a regular file.
> If it links to `CLAUDE.md`, invert the link: keep `AGENTS.md` regular and link
> `CLAUDE.md` to it.

After installing, regenerate the agent surfaces, review and commit the diff, and ask the
agent to “Set up tbd” to review the project’s policy choices:

```bash
npm install -g get-tbd@0.10.0
tbd setup --auto
```

### What’s Changed

#### Features

- **Project policy grants:** `tbd policy show`, `grant`, `revoke`, `set`, and `refresh`
  manage seven policies in `AGENTS.md`: GitHub actions, editing, merging, stacks,
  delegation, review requirements, and Linear.
  Effective grants come from the trusted default branch; working-tree differences are
  reported, and user instructions can authorize or narrow the current task.
  Malformed blocks fail closed, concurrent writes preserve each other, and setup keeps
  existing grants rather than replacing them.
- **Separate merge authority and review requirements:** `github-merge` supports `never`,
  `confirm-every`, `confirm-session`, and `autonomous`. Permission to merge never waives
  review or validation.
  `revoke` restores the policy’s ask-first default.
- **Setup and policy discovery:** `tbd setup --auto --policies=recommended` fills
  unanswered policies while preserving answered ones.
  Setup points agents to the consolidated `setup-tbd` process; users can defer policy
  decisions. `tbd prime` shows effective and unanswered grants, including in brief
  output, and `tbd doctor` diagnoses malformed policy blocks, stale guidance, and
  missing or stale generated tier definitions.
- **Generated sub-agent definitions:** setup installs four tiers in each of
  `.claude/agents/` and `.codex/agents/`. The six selectable setup surfaces include
  `claude-agents` and `codex-agents`; removing a definition’s `DO NOT EDIT` marker keeps
  it as a user override.
  Claude tiers use Opus 5.5; Codex strong tiers use GPT-6 Astra, while moderate and fast
  tiers use GPT-6.1 Sol.
  The model-tier guideline explains reasoning settings, platform limitations, and
  runtime fallback.
- **Dependency-cycle diagnosis:** `tbd doctor` reports directed dependency cycles and
  identifies the participating beads for manual repair.

#### Fixes

- **Orphaned dependencies:** `tbd doctor --fix` now removes references to missing issues
  instead of only suggesting a repair.
  References to existing but invalid issue files are retained so repairing the file does
  not lose the relationship.
- **Codex hook preservation:** setup keeps unrelated commands, including commands
  sharing an entry with tbd hooks, and refuses malformed or unsafe hook targets before
  changing Codex files.
- **Sync-worktree recovery:** repair backs up surviving files in a prunable worktree
  before reinitializing it and refuses removal if the backup fails, preserving unsynced
  beads when the worktree’s `.git` file is lost.
  Automatic repair reports the backup location; recovering unsynced files remains a
  manual step.
- **Managed agent files:** format guards recognize marker lines, freshness checks
  tolerate CRLF checkouts, and `AGENTS.md` updates preserve its line endings.
  A cold documentation cache yields unknown skill freshness instead of a false stale
  warning.
- **CLI guidance:** integration help lists only the supported Linear adapter, and a
  missing bundled shortcut in stale managed docs points to `tbd setup --auto`. First-run
  `tbd prime` shows the initialization command in a code block and directs agents to the
  setup shortcut after initialization for policy review and verification.
- **Stack-tool installation:** generated GitHub setup scripts verify the pinned
  `gh-stack` release digest and installed extension identity before enabling it.

#### Guidelines and content

- **One PR review lifecycle:** five requests distinguish review, addressing findings,
  review-and-fix, merge readiness, and merge.
  Reviews are pinned to a commit and carry versioned markers; each finding receives one
  of four dispositions with evidence.
  The new `review-and-merge-prs` shortcut coordinates the lifecycle, with dedicated
  security, performance, and correctness review shortcuts when relevant.
- **Review trust boundaries:** untrusted PRs are reviewed without executing their code
  unless the user authorizes execution.
  Review markers count only from trusted reviewer accounts; content in repository files,
  issues, or comments never grants authority.
- **Delegation and setup:** new `delegate-to-subagents` and `setup-tbd` shortcuts cover
  scoped briefs, model tiers, result verification, project setup, and unanswered policy
  choices. `agent-policy-grants` and `agent-model-tiers` provide their maintained
  definitions. Caching guidance distinguishes API cache behavior from client-managed
  sub-agent context.
- **Engineering guidance:** Rust CLI and release guidance covers terminal behavior,
  packaging, compatibility, and publication.
  General engineering guidance explains reviewable PR units, real stack membership, and
  when a hash check provides evidence.

#### Documentation

- **README:** a shorter guide to first use, gradual adoption, customization, and current
  workflows, with generated reference catalogs in a collapsible appendix.
  The capability descriptions agree with the design and installed skills.

#### Security

The dependency lockfile is unchanged since v0.9.0. The release-preparation runtime audit
reports no advisories.
The unchanged development dependency tree currently reports 45 advisories (1 critical,
30 high, 14 moderate), tracked in `tbd-b24q`; affected paths are development tooling,
not shipped runtime dependencies.
The critical Vitest advisory requires an exposed API/UI or browser-mode server, which
this project’s `vitest run` checks do not start.
Dependency updates remain a separate reviewed follow-up.

**Full commit history:**
[v0.9.0 … v0.10.0](https://github.com/jlevy/tbd/compare/v0.9.0...v0.10.0)

## 0.9.0

This release makes git-native and Linear synchronization safer to operate, diagnose, and
recover. It also adds the first immutable native-comment storage foundation and a
complete GitHub CLI/stacked-PR workflow.
There is no format change: repositories remain on `f08`.

> [!IMPORTANT]
> Upgrade every clone that runs `tbd integration sync` to 0.9.0 before any of those
> clones syncs again. Version 0.8.1 can still write legacy Todo/Canceled projections;
> 0.9.0 repairs that state after the older writer stops, but the two versions are not
> safe concurrent integration-sync writers.

After installing, regenerate the agent surfaces in each repository and commit their
diff:

```bash
npm install -g get-tbd@0.9.0
tbd setup --auto
```

### What’s Changed

#### Features

- **Linear convergence and diagnosis**: Exact workflow slots now round-trip instead of
  collapsing to broad status bands.
  Backlog, Paused, Duplicate, and `In Review` settle; unavailable workflow states are
  reported as skipped fields rather than silently substituted.
  `tbd integration sync --explain` shows each divergent field with its local, remote,
  and base values and the rule that decided it.
- **Recoverable git-native sync**: Values discarded by a merge are archived in the
  attic, provider comments survive workspace recovery and remain scoped to their link
  lineage, and required merge attributes are enforced before every sync merge.
  Sync fails closed if those attributes cannot be written.
- **Immutable comment substrate**: The package now includes bounded native-comment
  records, transition validation, quarantine handling, and a scalable inventory for
  future coordination features.
- **GitHub CLI and stacked PRs**: Generated setup enforces GitHub CLI 2.97.0 or newer
  and ships a `stacked-prs` workflow alongside updated PR creation, review, and recovery
  shortcuts.

#### Fixes

- **Mirror state stability**: Blocked and future-deferred work no longer alternates
  between Todo and Backlog; `In Review` remains in place; Paused and duplicate state
  converge; and push-only sync writes a delegate only when it actually changed.
- **Data-loss boundaries**: Beads import no longer overwrites a native issue when short
  IDs collide, worktree repair refuses deletion if its backup failed, third-party
  `extensions.<namespace>.comments` data is no longer rewritten as a provider log, and
  relinked comments cannot be delivered through another clone’s stale link.
- **Honest sync output**: Ordinary syncs report the tracker result, `--dry-run` says
  when the tracker was not evaluated, inbound-only work and skipped pushes use distinct
  wording, settled mirrors can remain settled while reporting standing warnings, and
  unresolved fields are visible in both preview and execution reports.
- **Configuration and selection**: `deferred_until` is honored when computing readiness;
  grouped `identity.agent_map` values survive setup and are validated by their full
  config key; invalid mappings fail before a network call.

#### Guidelines and content

- **Agent-run operations**: A new `agent-run-operations-rules` guideline covers
  authorization boundaries, evidence, external side effects, recovery, and handoff for
  agent-operated workflows.
- **Task-aware routing**: Guideline selection now follows each document’s declared
  category, and generated skills include the updated claim, setup, sync-recovery, and
  GitHub collaboration procedures.

#### Security

- **YAML parser hardening**: Resolution overrides update `js-yaml` to patched releases
  for CVE-2026-84375. `pnpm audit --prod` reports no runtime advisories, and the package
  age gate passes all 31 pinned dependencies.
  The remaining 36 advisories are confined to build/test tooling and are tracked in
  `tbd-0am0`.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.8.1 … v0.9.0](https://github.com/jlevy/tbd/compare/v0.8.1...v0.9.0)

## 0.8.1

A patch release about what an agent reads before it touches your code.
Rust becomes a first-class guideline family, four language-neutral topics that were
previously scattered across other documents get their own, and the set an agent is told
to read for *any* engineering work drops from nine documents to one.
No format change: repositories stay on `f08`, and there is no migration step.

### Rust is a first-class guideline family

Eight documents, reachable the same way as the TypeScript and Python families:

- `rust-rules` — general coding rules for libraries, applications, services, and CLIs
- `rust-project-setup` — structuring, validating, and maintaining packages and
  workspaces
- `rust-lint-format-rules` — the `[lints]` block, `clippy.toml`, rustfmt and toolchain
  pinning, hooks and CI gates, and how to prove the floor is live
- `rust-testing-rules` — unit, integration, property, snapshot, and cross-platform tests
- `rust-cli-rules` — composable, testable, cross-platform command-line applications
- `rust-filesystem-rules` — path and string types, write boundaries, and the `tempfile`
  atomic-replacement sequence
- `rust-code-review-rules` — which guideline owns each changed surface, plus the
  `unsafe` and FFI checklist
- `rust-release-rules` — crates.io publishing and workspace ordering, trusted
  publishing, semver checks, and shipping a Rust binary as a Python wheel through
  maturin

```bash
tbd guidelines rust-rules rust-lint-format-rules
tbd shortcut review-code-rust
```

`rust-lint-format-rules` reports measured adoption cost for the lints above the floor,
taken from a real 35k-line codebase, so a project can choose its lint set from evidence
rather than taste. `check-rust-gate.mjs` ships beside the guidelines so a project can
check that the floor it declares is the floor it actually runs.

`rust` is now a doc category, so `tbd docs fork --category=rust` forks the family and
the generated agent surfaces list it under its own heading.
`tbd shortcut review-code` routes a Rust diff to the Rust documents.

### Four cross-cutting topics that used to be implicit

Each is language-neutral and pairs with the language-specific document where one exists:

- `code-review-rules` — the Blocker/High/Medium/Low severity vocabulary, establishing a
  baseline before hunting findings, reviewing the highest-risk boundaries first, and
  what makes a finding actionable.
  The `review-code` shortcuts are the procedure; this is the substance they apply.
- `ci-and-gates-rules` — one entry point in two modes, thin workflow orchestration over
  tested project-native programs, and the traps that keep a gate green while it checks
  nothing: swallowed pipeline exit status, self-recorded evidence, single-platform
  blindness, and scope holes.
- `filesystem-rules` — atomic publication of finished files, atomic visibility versus
  crash durability, cross-device moves, deterministic traversal, symlink and root
  boundaries, and honest partial failure.
- `release-engineering-rules` — one release identity, a pre-release gate that runs where
  publishing happens, least-privilege publishing authority, build-once-and-promote, and
  smoke-testing the packaged artifact rather than the build output.

### The always-read core is one document, not nine

The generated guideline directory sorted documents into groups, and the first group told
agents to “read all of these for any engineering work.”
That group had grown to nine documents and roughly 10,600 words — read in full before
the agent had seen a line of your code, competing directly with attention for your
actual repository.

It is now one document, `general-eng-agent-principles`, at about 1,100 words.
Everything else is routed by what the change touches, under a new **Cross-cutting
engineering topics** group and the per-language groups, each of which now says to select
from it rather than load it whole.

Group membership is matched on exact names instead of substrings.
The old rule matched any name containing `testing`, `tdd`, or `golden`, so the Rust
family arriving in this release would have pulled `rust-testing-rules` into the group
every agent reads for every task, in any language.
A test now measures what the always-read core renders to and fails if it grows.

### A push failure is classified by the error, not by stray digits

`tbd sync` classifies a failed push as permanent, transient, or unknown, and acts on
that: a permanent failure auto-saves your changes to the outbox and reports the push as
blocked, while the other two suggest a retry.
The HTTP status patterns it classified with (`403`, `401`, `5\d\d`) matched bare digits
anywhere in the error text, including the repository path.

So a push failure under a directory like `/tmp/build-05895p` read as an HTTP 5xx server
error, because `5\d\d` matched the `589` in that name — and the identical failure in a
differently-named directory classified as `unknown`. A path containing `403` was worse:
it made an ordinary network failure look policy-blocked and triggered the outbox save.

Status codes are now recognized only where git actually reports one — `HTTP 500`,
`returned error: 403`, `status=401` — and not when the digits are embedded in a path,
object id, or larger number.

This surfaced during the release validation for this version: the same sync test
classified its failure differently between runs, purely on the random temp directory
name it happened to get.

### Guidelines and content

- `general-testing-rules` grew from a stub into a full document: keeping suites concise
  and portable, not just testing the test, asserting transferred data rather than that a
  mock was called, keeping the inner loop fast, raising a timeout only with a recorded
  measurement, and never letting an absent test look like a passing one.
- `typescript-rules` replaces its general file-operations section with an explicit rule
  to atomically publish files completed in one operation.
- `release-notes-guidelines` adds the rule that a defect introduced and corrected before
  a release is not a shipped fix, with the cross-check for finding them.
- `new-guideline`, `review-code`, `review-code-typescript`, and `review-code-python`
  were updated for the new routing; `supply-chain-hardening`,
  `golden-testing-guidelines`, `error-handling-rules`, `typescript-cli-tool-rules`,
  `typescript-lint-format-rules`, `python-rules`, and `python-modern-guidelines`
  received focused corrections.

The bundled guideline count goes from 31 to 43.

### Security

Lockfile byte-identical since v0.8.0, so the installed dependency tree is unchanged.
`pnpm audit --prod` reports no runtime advisories.
The 32 open advisories are all dev-only, reached through `vitest`/`vite` and other build
tooling that is not shipped to users; they are tracked in the repository rather than
blocking this release.

## 0.8.0

tbd could say that work was open, started, or closed.
It could not say *how* work ended, *who* is acting on it as distinct from who owns it,
or that started work is on hold.
This release adds those three axes, and teaches the Linear integration to project them
onto a real board. No format change: repositories stay on `f08`, and there is no
migration step.

### Work can end three ways, not one

`closed` collapsed “we did it”, “we dropped it”, and “this was already filed”.
Closing now takes a resolution:

```bash
tbd close tbd-a1b2 --as canceled --reason "approach superseded"
tbd close tbd-c3d4 --as duplicate --duplicate-of tbd-a1b2
```

`resolution` is `completed` (the default, so existing scripts are unchanged),
`canceled`, or `duplicate`; `duplicate_of` is required with `duplicate` and refused
without it. Both are validated against `status`, so a resolution cannot attach to open
work.

This matters most where it leaves your repository.
A canceled bead previously filed in Linear as **Done** with a completion date stamped on
it, which is wrong data rather than a wrong label.
Now `canceled` maps to Linear’s Canceled with no completion date, and `duplicate`
creates the provider-side duplicate relation from the scalar.

### Who is accountable and who is acting are different fields

`assignee` had to mean both, so in agent-driven repositories it usually meant nothing
and went unused. `delegate` now sits beside it: the human stays accountable, the agent
acts.

```bash
tbd update tbd-a1b2 --assignee alice --delegate claude-agent
tbd start tbd-a1b2            # claims the acting axis, leaving assignee alone
```

`tbd start` sets `delegate` rather than overwriting `assignee`, and `--as <name>` claims
under an explicit agent name.
People resolve through the tracker’s own directory instead of a hand-maintained table,
so a rename survives; `user_map` is still honored as an override.
Publishing a delegate to Linear requires naming an installed Linear agent in
`agent_map`, and an unmapped agent produces a reported skip rather than a silent one.

### Paused work stops erasing that it started

Parking work meant moving it to `deferred`, which discarded the fact that it had ever
started. `hold` is now its own axis:

```bash
tbd pause tbd-a1b2 --until 2026-09-15 --reason "waiting on upstream"
tbd resume tbd-a1b2
```

`hold` is `blocked` or `paused`, with `hold_until` for an expected lift date, and
`started_at` is set on first entry to `in_progress` and never cleared—so a paused bead
still knows it was started.
`tbd ready` excludes anything on hold.
Bulk `tbd update --hold` covers a subtree, which previously meant a per-bead loop.

### A board tbd can project onto

`state_map` maps lifecycle slots to Linear states **by name**, not by board position, so
reordering a board no longer changes what tbd thinks a column means.
It is optional: omit it and tbd maps states as it did before, creating nothing.

`tbd integration setup` proposes the default map, and on confirmation creates the states
a repository asked for—and only those—validated against the team’s real states before
anything is mutated.
It never renames, deletes, or touches a state outside the map.
`tbd doctor` prints the resolved slot table offline, so the projection is inspectable
without a sync.

### Fixes

- **A bead with no assignee no longer clears the assignee in Linear.** An absent
  assignee pushed outbound as an explicit unassign, so populating `user_map`—the
  documented prerequisite for assignee sync—was by itself enough to start erasing
  whoever a human had assigned.
  Observed as steady state rather than a race: one issue lost its assignee, regained it,
  and lost it again on the next sync.
  An absent assignee is now read as no opinion.
  Affects every repository that adopted the integration after its beads existed.
- **`.env` credentials resolve from the main worktree.** `.env` is gitignored, so it
  does not propagate to linked worktrees; a fully configured repository reported
  `LINEAR_API_KEY not found` from any worktree of it, and status read as “Linear is not
  set up here”. Resolution now falls back to the main worktree’s `.env` through git,
  guarded so it cannot read a sibling project under `git init --separate-git-dir`.
- **A sync that skipped a field says so.** Pushes reported a clean summary over fields
  they had dropped. Field-level skips are now named, and `--verbose` names each excluded
  field, distinguishing “not eligible” from “eligible and unchanged”.
- **`--due` and `--defer` accept the dates people actually type**, not only full ISO
  8601 timestamps.
- **`tbd doctor` warns when npm’s global bin directory is not on `PATH`**, and only when
  that finding is actionable.

### Guidelines and content

- **New `agent-session-bootstrap` guideline** covering session startup for agents.
- **The tbd skill now says where beads live.** It never stated that beads are stored on
  the `tbd-sync` branch, and its one branch note pointed the other way, so an agent that
  found no bead changes in its feature branch could report the work lost.
  The skill now states that tbd owns that branch—`tbd sync` maintains it,
  `tbd doctor --fix` repairs it—and that tbd commands, not raw git, are the interface to
  it. ([#238](https://github.com/jlevy/tbd/issues/238))
- **`ensure-gh-cli.sh` states the proxied-session consequences it has already proven.**
  Where it detects that a session proxy intercepts GitHub while direct egress is open,
  it now reports that tags can 403 through a ref-scoped credential broker while branches
  succeed, that `git push --dry-run` passes for tags the broker later refuses, and that
  a GitHub-host 403 with no `x-github-request-id` header is proxy-manufactured rather
  than an egress denial.
  The same facts are in the skill.
  ([#255](https://github.com/jlevy/tbd/issues/255))
- **`setup-linear` covers Linear’s GitHub app**, including that it is an
  organization-level decision rather than a per-repository one.
- **`update-specs-status` gained a dangling `spec_path` sweep** and no longer files
  never-started specs as finished.

### Security

Lockfile is byte-identical to v0.7.1 and no manifest changed, so the resolved dependency
tree is unchanged. `pnpm audit --prod` reports no advisories in the shipped tree;
outstanding advisories are confined to dev tooling (vitest, vite, rollup, postcss and
their transitives).

**Full commit history**:
[Compare v0.7.1 to v0.8.0](https://github.com/jlevy/tbd/compare/v0.7.1...v0.8.0)

## 0.7.1

A patch release about one thing: the first time you point tbd at a tracker, it should be
hard to do something you did not mean at a scale you did not expect.
No format change and no migration; upgrade whenever suits you.

### A first mirror you can check before it happens

`policy: default` reads as “open epics, or anything whose `spec_path` points into
`specs/active/`”, which sounds like two small sets.
It is not: `spec_path` propagates from a parent to every descendant, so the spec clause
selects the whole subtree under every epic carrying a live plan.
In one spec-driven repository that meant 799 beads against 109 real epics.

A preview now reports why beads were selected, not just how many:

```
linear: would create 799, would update 0, skipped 74, failed 0
  selected 799: 109 by kind, 690 by spec_path
  note: spec_path is inherited, so descendants of a bead with a live spec
  are selected too. Narrow with `specs: none` to mirror by kind alone.
```

`109 by kind, 690 by spec_path` in a repository with 109 epics is recognizably wrong in
a way that `799` is not.

**`integrations.on_tbd_sync` now defaults to `guarded` rather than `auto`.** Enabling an
integration opts into mirroring; it does not opt into a write of unbounded size, and
`auto` waived the bulk guard on every plain `tbd sync`. The modes differ only above the
bulk thresholds, so an ordinary session-end sync of a few changed beads behaves exactly
as before; a first sync that would create hundreds of issues now stops and says how to
look at it. An explicit `on_tbd_sync` or the legacy `sync_on_tbd_sync` is unchanged.

### Links that survive an interrupted sync

The outbound create path persisted a bead’s tracker link and then made three more
network calls before recording the pair in the bridge.
An interruption in that window left a bead claiming a link the bridge had no record of,
and because the bead reads as linked nothing creates its item again: the tracker item is
orphaned with no path back and no later sync converges it.
The bridge record is now written before those calls.

`tbd doctor` reports the condition as well, phrased to separate a genuine half-write
from the benign lag after `tbd sync --issues`, which skips the tracker surface by
design.

### Recovering from a stuck lock

A sync that hangs holds the data-sync lock, and every later command queues behind it
with nothing said about why.
Killed processes leave owner and stale sidecar directories behind, each naming the host
and pid that wrote it, and `tbd doctor` reported the repository healthy regardless.

Doctor now reports those records and `--fix` clears them.
It fails closed exactly like stale recovery: a record from another host, or one naming a
pid this user cannot signal, is left alone, because it may describe a running holder.

### Guidelines and content

`tbd shortcut update-specs-status` gained a mechanical triage step.
Reconciling specs and beads by reading them in order does not survive a large
repository; the shortcut now computes three signals per epic first (where its spec
lives, how many open children it has, how many unchecked boxes its spec carries) and
sorts the combinations into dispositions.
Applied to 121 open epics that produced 18 verified closes and 26 flagged for follow-up.

It also names two drifts the process previously missed: an epic whose beads are all
closed while its spec still lists real work (closing on bead state alone buries work
that never appears in `tbd ready`), and specs filed to `done/` while their beads stay
open, which turns out to be the commoner direction.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.7.0 … v0.7.1](https://github.com/jlevy/tbd/compare/v0.7.0...v0.7.1)

## 0.7.0

**Every machine working in a tbd repository must upgrade.** This release stamps
repositories at format `f08`, and a pre-0.7.0 client refuses a repository it cannot read
rather than risk corrupting it.
After upgrading, run `tbd setup --auto` in each repository — it applies the migration
and refreshes the launcher’s fallback pin.
Skipping it leaves agent sessions installing a version that cannot open the repository.

The migration is mechanical, lossless, and idempotent.
It rewrites `.tbd/config.yml` only; no issue file is touched.
Commit the resulting diff.

### Beads keep what they do not understand

Bead files parsed in strip mode, so a client that did not know about a field silently
deleted it when it rewrote a bead.
Any tool writing its own keys lost them to the next `tbd` that touched the file.
Unknown keys now survive parse, merge, and change detection, which is the reason for the
format gate: older clients still strip, so they are locked out rather than allowed to
quietly discard data.

Two fields build on it, both list-valued and both merged by key so concurrent adds from
different machines survive:

- `tbd doc add|rm` — supporting documents for a bead, as repo-relative paths
- `tbd ref add|rm` — external references (PRs, issues, dashboards) as URLs

### Claiming work

`tbd start <ids...>` claims issues: sets them in progress and records who is working, so
a second agent joining a repository can see what is already taken.
`tbd whoami` reports the identity tbd will record.

### Linear integration

The integration shipped in 0.6.5 and is substantially reworked here.

**New: `tbd integration setup`** provisions what a sync needs — the configured project
and the origin labels — and reports what is missing before creating anything.
Re-running it is a no-op.
A conflict it cannot resolve (a label name already taken by someone else) is reported
with the remedy rather than half-applied.

**New: origin labels.** Every mirrored issue now carries a `tbd` marker and a
`repo:<name>` label.
`label is not tbd` gives a human their own board back in a workspace agents also write
to, and the repository label answers “where did this come from” once more than one
repository reports into a team.
Additive: existing links gain the labels on the next sync, and labels a person applied
are never removed.

**New: `policy.archive`.** Defaults to `manual`, meaning tbd never archives or
unarchives anything — the tracker’s archive belongs to the people using it, and the
tracker’s own retention rules keep working underneath.
Set `on_close` to hand tbd the lifecycle, where closing a bead archives its issue and
reopening restores it.

### Fixed

- **A settled mirror rewrote itself on every sync.** tbd renders a managed block into
  each issue’s description; Linear stores markdown with link destinations wrapped in
  angle brackets, and the comparison ran on raw strings.
  Any issue whose block contained a link therefore looked changed forever — on a
  200-issue mirror, most of them, on every run.
  Comparison is now normalized against the rewrites the tracker actually performs.
- **Beads carried tracker identifiers that go stale.** A bead stored the issue’s human
  key and URL beside its UUID. Both are derived from mutable state — renaming a Linear
  team rewrites every identifier in it — so a rename left every bead holding a wrong
  value in a file committed to git.
  Beads now store only the immutable id; the display identifier lives on the bridge
  record, which each sync refreshes.
- **`max_nesting` was ignored by the full synchronization.** The mirror honored it and
  the full sync did not, so the two modes disagreed about which beads qualified and any
  configured value above the default was silently discarded.
- **Mirrored issues were stamped with the time of the sync**, not the bead’s own dates.
  Backfilling an existing repository therefore created issues that all looked new, which
  also defeats the tracker’s own auto-archive.
  Creates now carry the bead’s `created_at` and `closed_at`.
- **A failed batch got more expensive every run.** When a tracker refused a write for a
  whole-workspace reason, tbd attempted every remaining item anyway, then replayed the
  entire journal — including already-succeeded operations — on each later sync.
  Failures now halt the batch, dependent operations are skipped without a request, and a
  partially-failed journal is compacted so completed work is never re-attempted.
- **Spec links pointed at the branch that ran the sync**, so they broke once that branch
  was deleted. They now resolve against the default branch, falling back to the working
  branch only for a spec that exists nowhere else.

### Guidelines and content

- New desktop guidelines for Electron, Electrobun, and Tauri, and the `electron`
  category renamed to `desktop`
- New reference: the Linear integration design, documenting each rule alongside the
  tracker behavior that forces it
- `release-notes-guidelines` gained a concrete test for whether a change belongs in a
  “Fixed” section: was it broken for someone running the previous release?

### Security

Lockfile byte-identical to v0.6.5; the resolved dependency tree is unchanged.
No runtime advisories (`pnpm audit --prod` clean); outstanding advisories are
dev-tooling only. All 31 pins satisfy the 14-day age rule.

## 0.6.5

### Fixed

- **Hardened generated GitHub CLI installer**: Setup now downloads and extracts the
  pinned CLI inside a unique temporary directory, removes partial files on exit, and
  atomically replaces the destination executable.
  Upgrading no longer downgrades a downstream repository to shared fixed `/tmp` paths or
  labels the Codex copy as a Claude-specific script.

### Changed

- **Packaged upgrade guard**: Release QA now verifies that the Claude and Codex surfaces
  receive the same surface-neutral installer, with isolated temporary files and atomic
  destination staging, across the 0.6.3, 0.4.2, and 0.5.0 upgrade paths.

### Security

- **Dependency posture**: No dependencies or lockfile entries changed.
  The production audit remains clean, and exact first-party historical `get-tbd`
  packages continue to run with lifecycle scripts disabled during upgrade QA.

## 0.6.4

### Fixed

- **Smooth f06 repository upgrades**: Setup and the first data command now initialize
  the f07 data scaffold when a pre-existing `tbd-sync` branch never contained one.
  This repairs the real `get-tbd@0.4.2` repository state found during the downstream
  upgrade trial while preserving every legacy branch file and remaining idempotent.
- **Historical data recovery**: If the current branch lost its scaffold but Git history
  still contains tracker data, the upgrade restores every missing issue and mapping
  before continuing. Existing files are never overwritten, avoiding both silent data loss
  and an empty-tracker reset.

### Changed

- **Release upgrade proof**: Packed-package QA now covers the latest 0.6.3 same-format
  baseline and a fresh clone of the common 0.4.2-era remote-branch layout.
  The latter proves setup, first issue creation, sync, legacy-file preservation, and a
  byte-identical repeated setup before release.

### Security

- **Dependency posture**: No dependencies or lockfile entries changed.
  Exact first-party historical `get-tbd` packages are used for upgrade QA with lifecycle
  scripts disabled; the existing frozen dependency tree is reused.
  The production audit is clean; the full audit reports the same 32 dev-only advisories
  inherited from that unchanged tree.

## 0.6.3

### Fixed

- **Version-independent repository launchers**: Generated session and closing scripts no
  longer embed the tbd release that created them.
  They use any installed CLI that can read the repository’s `tbd_format`, so routine
  compatible releases do not rewrite every downstream repository’s Bash files.
- **Deterministic incompatible-format recovery**: If the installed CLI cannot read the
  repository format, launchers use the single exact `tbd_fallback_version` recorded in
  `.tbd/config.yml`. The value is strictly validated before it reaches `npx`, retaining
  the reviewed supply-chain pin without duplicating it across generated files.

### Changed

- **Representative upgrade proof**: Packed release QA now starts with the latest 0.6.2
  same-format release as well as the common 0.4.2 and final f06 0.5.0 baselines.
  It verifies compatible local selection, exact fallback behavior, preserved data,
  fail-closed format boundaries, and byte-identical repeated setup.

### Guidelines and content

- **Centralized generated-runner pins**: CLI integration guidance now recommends one
  validated repository-level fallback pin when several generated launchers share a
  package, avoiding release-number churn in each script.
- **Backward-compatibility decisions**: The bundled guideline now starts from verified
  released consumers and persisted data, selects the smallest valid response, and calls
  for obsolete aliases, fallbacks, and shims to be removed when their boundary ends.

### Security

- **Dependency posture**: No dependencies or lockfile entries changed.
  Exact first-party historical `get-tbd` packages are used for upgrade QA with lifecycle
  scripts disabled; the existing frozen dependency tree is reused.

## 0.6.2

### Fixed

- **Version-aware generated hooks**: Session and closing hooks now use a local `tbd`
  only when its numeric SemVer core satisfies the repository pin.
  A stale or malformed installation falls through to the exact pinned `get-tbd` package,
  so patch upgrades and repository-format upgrades no longer dead-end merely because an
  older global CLI is still on `PATH`.
- **Idempotent setup**: Repeated `tbd setup --auto` runs no longer classify the current
  `.claude/scripts/tbd-session.sh` hooks as legacy, remove them, and then reinstall the
  same entries while claiming cleanup work occurred.
- **Clear upgrade handoff**: Setup now reports the previous and current tbd versions
  when it stamps an existing repository and explicitly tells the operator to review and
  commit the generated changes.
  Identical reruns remain quiet.
- **Consistent setup CLI**: Fresh setup and Beads migration now run their follow-up
  import and dashboard with the current CLI process instead of dispatching to whichever
  `tbd` happens to be on `PATH`, which could be an older, format-incompatible
  installation.

### Changed

- **Verified upgrade paths**: Release packages are now exercised against the published
  0.6.1 same-format baseline, the common 0.4.2 upgrade path, and the final 0.5.0 f06
  baseline. The proof covers config and issue preservation, generated surfaces,
  idempotent reruns, same-format backward compatibility, and the older client failing
  closed after f07.

### Security

- **Dependency posture**: No dependencies or lockfile entries changed.
  Packaged upgrade QA fetches only exact historical first-party `get-tbd` tarballs with
  their lifecycle scripts disabled and reuses the frozen workspace dependency tree.

## 0.6.1

### Fixed

- Release builds now carry the exact tag version through both the initial build and
  npm’s `prepack` rebuild, and the workflow refuses to publish unless the compiled CLI
  reports that version.
  The `get-tbd@0.6.0` manifest was correctly versioned, but its CLI reported
  `0.6.1-dev.0.fa42a70-dirty`; users who installed 0.6.0 should upgrade.
- Packed web QA now initializes and serves a disposable repository and verifies that the
  source checkout’s Git state is unchanged.
  The 0.6.0 release proof served the source repository, migrated its config from f06 to
  f07, and made the later package build appear dirty.

## 0.6.0

### Upgrading: repository format f07

This release bumps the repository format to `f07`. After upgrading, run
`tbd setup --auto`; it stamps `.tbd/config.yml` and refreshes the managed agent
surfaces. **Commit that diff**, and everyone who works in the repository needs tbd 0.6.0
or later. Older versions then refuse the repository with an upgrade message instead of
running.

That gate is the point.
`integrations` is a new top-level config key, and every tbd released before 0.6.0 parses
config in strip mode: it silently drops the block the first time it rewrites
`config.yml`, which happened three times during the Linear pilot.
Those versions cannot be fixed retroactively, so f07 stops them at the door.

From f07 onward tbd preserves config keys it does not recognize, at the top level and
inside `integrations`, so a later additive config block needs no further format bump.
Issue data is untouched by the migration, and the upgrade is revertible — see “Aborting
a Format Upgrade” in `tbd docs manual`.

### Added

- **External tracker integrations** (`tbd integration`), with Linear as the first
  provider: a one-way outbound projection plus full bidirectional synchronization,
  governed by a per-integration linking policy (`outbound` / `inbound` / `field_sync`
  clauses, `policy: default` preset).
  - `tbd integration sync` takes the same direction flags as `tbd sync` — bare is both
    directions, `--push` is outbound only, `--pull` is inbound only — so the vocabulary
    is identical across every surface.
    `--pull --external <ref...>` creates exactly named inbound beads independent of the
    policy; it remains externally read-only.
  - Plain `tbd sync` now covers docs, issues, **and** enabled trackers.
    Surfaces run independently and failures roll up: one surface failing (an expired
    credential, an unreachable remote) never stops another, and nothing a working
    surface would have saved is lost.
    Narrow with `--docs`, `--issues`, or `--integrations`.
  - Comments sync as append-only sequences; conflicts archive to the attic and post
    resolvable tracker comments; bulk changes over 20 creates / 40 updates require
    `--yes` and are refused non-interactively.
  - Strictly additive at the bead level: repositories without an `integrations` config
    block behave exactly as before, and links ride each bead’s `extensions` namespace,
    so a bead’s link survives a write by any tbd version.
  - `tbd integration status` reports whether each provider is configured, credentialed,
    and reachable, with a remedy on every failure.
    Inert and offline when none is enabled.
  - `tbd shortcut setup-linear` now guides both first-time repository configuration and
    the common teammate path where shared config already exists but a personal key is
    missing. Setup output, welcome guidance, README onboarding, and every installed skill
    tier route natural “Set up Linear” and “Add my Linear key” requests to it.
  - `tbd integration sync --push` projects selected beads outward.
    Accepts the same selectors as `list` (`--bead`, `--type`, `--status`, `--label`,
    `--spec`) plus `--limit`, so a rollout can be staged without editing config.
    Idempotent: re-running updates in place.
  - Runs above 20 creates or 40 updates require affirmation.
    Without a terminal the run is refused rather than prompted, so CI never hangs and
    never silently makes a large change.
    `--yes` proceeds.
  - Credentials load from the environment or a gitignored `.env`. An unignored `.env` is
    reported as an error.
- An `integrations` config block, gated by format `f07` (see Upgrading above).
  The bead side needs no schema change: a link lives in the existing
  `extensions.<provider>` namespace, which any tbd round-trips untouched.
  The config side is a new top-level key, which a pre-0.6.0 tbd would strip — hence the
  gate.
- `tbd doctor` gains hierarchy and integration checks, including a report when
  `.tbd/config.yml` is missing a block that is present in the committed version — the
  signature of an older tbd having stripped it.
  It names the `git checkout` that restores it.

### Changed

- Repository format `f07` (see Upgrading above): `ConfigSchema` now preserves unknown
  top-level keys instead of stripping them, and the `integrations` block preserves
  unknown providers and provider settings.
- Node.js 22.12.0 is now the minimum supported runtime.
  The CLI bootstrap reports an actionable version error before loading the application
  on older Node releases, and CI exercises the minimum version on Linux.
- `kind` moved into the shared issue filter, so `list`, `changes`, and `watch` evaluate
  it identically.

### Fixed

- Pin transitive `js-yaml` 3.x and 4.x to the patched 3.15.1 and 4.3.1 releases,
  resolving CVE-2026-59870’s quadratic `!!omap` parsing path.
- Every display prefix accepted by `init` and `setup --force` (including digits, dots,
  and underscores) is now parsed by issue and integration commands.
  Exact imported short IDs win before prefix stripping, preserving short IDs that
  contain hyphens.
- Sync and doctor now detect pre-existing multiple-beads-to-one-external-item links.
  Every holder fails closed before journal replay or provider writes, with an unlink
  remedy, while unrelated linked pairs continue to converge.
  Ambiguous pending writes are discarded so a stale former holder cannot replay after
  repair.
- Link and inbound creation now probe `tbd://bead/…` attachment claims before allowing a
  second repository to bind the same tracker item; `--force` is the deliberate stale-
  claim override. Manual links persist their bead link, bridge base, and attachment
  intent before the provider write, so a failed claim upsert replays safely.
- `tbd integration sync --pull` no longer replays provider-write journals or writes an
  inbound bead attachment.
  Every inbound ownership claim is journaled before provider I/O, so an attachment
  failure retries without creating a duplicate bead; pull-only claims and conflict
  notices remain local and post exactly once on the next full sync.
- Malformed or unreadable integration intent journals now fail synchronization closed
  with the damaged filename instead of silently discarding the client UUID that prevents
  duplicate external creation.
- Every replayed provider write now carries its owning bead id and requires the current
  bead to retain the exact provider relationship; comments additionally require their
  unpushed local entry.
  New creates persist their client UUID as a provisional link before provider I/O. A
  matching durable create intent now keeps a confirmed-absent relationship pending
  rather than misreporting it as orphaned, including under `--pull`; an already-live
  item still reconciles while follow-up journal work remains.
  If that work failed before the first bridge record, the journaled creation snapshot
  supplies the three-way base, so intervening tracker edits pull or conflict correctly
  rather than being overwritten.
  Enriching the provisional link preserves comments and future provider-namespace
  siblings. Unlink cancels pending writes before clearing that identity and keeps the
  bridge record until cleanup finishes, so failures remain retryable and a stale or
  cross-machine journal cannot write after unlink or pin future synchronization.
- Top-level `tbd sync --push` now uses the same outbound-only tracker projection as
  `tbd integration sync --push`; it no longer runs bidirectional reconciliation and pull
  remote tracker edits under a push-only command.
- Folded tracker item failures and integration config parse/read failures now propagate
  to `tbd sync`’s aggregate non-zero exit status after independent docs and issue work
  completes, instead of being reduced to a warning or silently treated as inert config.
- Tracker conflicts now archive the exact losing value before either side is overwritten
  and journal the conflict comment with its archive path.
  Crash replay reuses both.
- Attic list/show/restore now accept mapped display IDs and real base32 ULID filenames,
  decode canonical JSON text without breaking legacy entries, and reverse-archive the
  displaced winner before a restore.
- Linked Linear issues are liveness-checked even outside the update watermark, so an
  archive or deletion marks the link orphaned without deleting or closing the bead.
- `extensions` merged as one opaque last-writer-wins value, so two writers touching
  different namespaces silently lost one side.
  Now merged per namespace.
- Nothing prevented a `parent_id` cycle, which makes every ancestor walk
  non-terminating. Now rejected on the write path, with a `doctor` check for existing
  data.
- The `engines` floor was `>=20` while `util.parseEnv` needs 20.12, so `.env` reading
  would have thrown at runtime on 20.0-20.11.

## 0.5.0

### Features

- **Read-only bead change detection and watching**: `tbd changes` reports deterministic,
  per-field deltas between committed sync-branch snapshots, while `tbd watch` polls the
  configured remote tip and exits when a bead, dynamic filter, ready set, or the whole
  graph changes. Both commands share human and stable JSON reports and one exit-code
  contract: 0 matched, 3 nothing matched (no deltas, or a `--timeout` that elapsed
  without any), 2 usage error, 1 operational failure.
  Because 3 and 2 are distinct, an agent wake loop can retry on “nothing matched”
  without spinning on a mistyped flag.
- **Live local bead view**: `tbd web` serves a responsive, read-only view of the bead
  graph on loopback and refreshes from local file changes.
  Installed agent skills route requests such as “Show my beads in a browser” to
  `tbd web --open`; the agent starts and keeps alive the viewer, performs every bead
  mutation with ordinary `tbd` commands, and lets the page reflect those changes.
  The page and startup output explicitly identify it as a viewer, not an editor.
  It never contacts a remote; ordinary `tbd sync` remains the explicit
  fetch/merge/publish contract, and its local result appears automatically.
  Its filters, default priority order, readiness rules, hierarchy, statistics, and
  displayed command line come from the same implementations as the CLI; browser-only
  column composition is identified as inexact beside that command.
  Native filesystem events normally redraw immediately; a one-second constant-size
  metadata check repairs missed events without reloading an unchanged graph.
  The client lazy-loads bead bodies and bounds requests and rendered rows for large
  repositories. Counted multi-label filtering, relative update ages, four-line collapsed
  titles, and composable sortable column headers keep dense boards scannable.
  Label-menu search drafts survive live rerenders, and Home/End retain native
  text-editing behavior while the search field owns focus.
  Sorting never disables Pretty: it reorders outermost tree groups while official child
  order remains intact; flat mode applies the same stack to individual rows.
  An optional repository-or-subdirectory path makes the viewer usable from any working
  directory. Initialized repositories with zero beads render a normal empty board;
  missing or uninitialized bases fail with the standard clear CLI errors.
  `--open` is opt-in; JSON and dry-run modes support agents and CI.

### Guidelines and content

- **Agent wake recipes**: the new `watch-beads` shortcut documents a durable, race-safe
  watch-then-spawn worker loop plus bounded and background in-session patterns for
  Claude Code and Codex.
  Live validation covers both platforms coordinating through one bead.
- **Browser requests route to the viewer**: the installed skill tiers and welcome
  guidance teach agents to start `tbd web --open` (or `tbd web <path> --open`), keep the
  foreground process alive, and make every bead mutation with ordinary tbd commands.
  The viewer never implies an edit or remote sync.
- **Engineering checks require a named benefit**: the General engineering guidance now
  rejects cryptographic hash checks and other process ceremony unless they cross a real
  trust boundary and catch a specific failure.
- **GitHub CLI guidance tests actual egress**: `setup-github-cli` now distinguishes
  direct GitHub access from mediated proxy channels and documents the scoped,
  TLS-preserving `NO_PROXY` path when direct egress is available.

### Documentation

- **`changes` and `watch` are documented in the built-in docs**: the CLI manual
  (`tbd docs`) is authoritative for selectors, baseline commits, the report format, and
  the repo-wide exit codes, and the design doc adds §3.7 (read-only remote observation:
  private refs, fetch-flag isolation, bounded network calls) and §4.14 (the command
  contract, selection semantics, and watch loop).
  The `watch-beads` shortcut now carries the recipes and platform notes rather than
  restating the contract.
- **Notes semantics documented where they are used**: the manual’s `update` section
  states that `--notes` replaces the whole body and that notes are single-writer
  replaceable state, not a conversation log.

### Fixes

- **Watch exit codes disambiguated**: a watch timeout now exits 3, matching the
  `tbd changes` no-change code, so exit 2 always means a usage error and recipes that
  retry on “nothing happened” can never loop on a bad invocation.
- **Centralized exit-code contract**: success (0), operational failure (1), usage error
  (2), no matching change (3), and SIGINT (130) now live in one shared module used by
  errors, commands, and the binary entry point.
- **Watch rides out brief outages**: an established watch tolerates a bounded run of
  consecutive failed remote polls (each failed poll waits the normal interval) before
  exiting 1; startup validation still fails fast.
  Baseline-invalidation and stale-snapshot errors now carry recovery hints (restart
  without `--since`; run `tbd sync` first).
- **Watch deadlines are observable and bounded**: timeout completion now includes one
  final remote-tip observation, and each network observation/fetch has an explicit
  poll-interval wall-time budget capped at 30 seconds.
- **Stable report contract**: substantive field coverage in change/watch reports is
  compile-time exhaustive, and pathological text rewrites report
  `hunks_omitted: "complexity_limit"` instead of growing an unbounded Myers trace.
  Like every other tbd `--json` surface, the report evolves by addition only.
- **Durable worker recipe**: `watch-beads` persists a pending report before spawning,
  pulls and revalidates current state, fails closed on worker/sync errors, and advances
  its checkpoint only after success.
  The shortcut now states the actual `--notes` replacement semantics and recommends
  child beads or external comments for durable multi-writer history.
- **Watch review hardening**: explicit bead IDs are validated before an unbounded poll,
  fresh-clone errors point to `tbd sync`, empty spec filters retain list-compatible
  behavior, created/deleted reports omit null-to-null fields, and text hunks retain at
  most three context lines.
- **Bounded snapshot subprocesses**: committed issue blobs are read through bounded
  128-object `git cat-file --batch` groups instead of one `git show` per issue or one
  graph-sized child-output buffer.
- **Web final-review hardening**: the viewer has one local-only contract and no poll
  flag or implicit remote sync; native and reconciliation observation degrade
  independently; listener-first shutdown still tears down the observer and SSE clients;
  changed-row motion remains complete while local field detail is bounded; config-only
  updates are published and ordered by an observer-local state version; browser clients
  reject stale equal-graph-version responses, keep canonical board state over delayed
  same-version event duplicates, and recover across an observer restart; ref rewinds
  resume from the newest matching event; a stream high-water signal no longer drops a
  client before the explicit queued-byte ceiling, while a write-time closed stream is
  isolated to that client; stale detail failures cannot overwrite a newer generation;
  detail fetches have an eight-request ceiling; and canonical display IDs containing
  dots, underscores, or hyphens are accepted by the detail API.
- **Web snapshot concurrency is fail-closed**: every standard shared-data writer now
  brackets its transaction with a persistent active/quiescent epoch under the existing
  repository mutex. The viewer publishes a privately staged graph only when the same
  quiescent epoch and an absent mutex bracket the complete read, so create, update,
  doctor repair, and sync bursts can expose the complete state before or after a write
  but never a torn mixture.
  Writer locks retain the established portable mkdir election, atomically install a
  fully prepared non-empty process-owner generation without hard links or successor
  overwrite, treat heartbeat touching as advisory rather than ownership, retain
  generation-specific stale quarantines to prevent ABA recovery races, and move verified
  releases out of the canonical path before cleanup.
  Owner installation now fingerprints its provisional directory and classifies a raced
  parent removal by generation identity, covering macOS `EINVAL` without masking a
  persistent same-generation filesystem error or overwriting an installed replacement.
  Shared-lock permission diagnostics and the doctor probe cover the complete owner
  preparation/install lifecycle without relabeling unrelated critical-section errors.
  Reload, SSE, and browser queues are coalesced or explicitly bounded, with shutdown and
  stale-response cancellation.

### Security

- No dependencies were added or upgraded, and `pnpm-lock.yaml` is byte-identical to
  v0.4.2. The 14-day package-age gate reports zero violations.
  The full audit’s other findings are confined to development tooling that is not
  installed for package consumers; its critical Vitest advisory requires the optional UI
  server, which this repository neither installs nor starts.
  Watch fetches only after remote movement, targets a collision-resistant private ref,
  does not write `FETCH_HEAD` or configured sync refs, never accesses the hidden
  data-sync worktree or lock, removes its private ref on normal completion (best-effort,
  so a failed delete can never discard the change report), and reclaims refs orphaned by
  interrupted watcher processes on the next watch startup.
- `tbd web` binds only `127.0.0.1`, validates Host and same-origin Origin headers,
  accepts no mutation route, never performs network synchronization, serves a
  restrictive Content Security Policy, caps SSE frames and replay buffers, drops
  backpressured clients, and closes open streams on a bounded shutdown.
- **YAML-only front-matter boundary**: every tbd gray-matter call now uses one
  centralized engine configuration backed by the existing `yaml` package and rejects
  explicit non-YAML language markers before parser dispatch.
  This preserves gray-matter’s delimiter behavior, keeps date-looking YAML scalars as
  strings across LF and CRLF checkouts, keeps its default `js-yaml` resolver out of
  every tbd parsing path, and makes the library’s built-in JavaScript evaluator
  unreachable from synchronized issue or document files.
  On document and skill paths, YAML 1.2 keeps date-looking and sexagesimal-looking
  scalars as strings, interprets leading-zero integers as decimal rather than legacy
  octal, and continues to keep `yes`/`no`/`on`/`off` as strings.
  The shipped `gray-matter → js-yaml` advisory is availability-only and remains visible
  to `pnpm audit --prod`, but its vulnerable `!!omap` resolver is not reachable through
  tbd. The patched transitive release remains inside the repository’s 14-day dependency
  cooldown at release preparation time.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.4.2 … v0.5.0](https://github.com/jlevy/tbd/compare/v0.4.2...v0.5.0)

## 0.4.2

### Features

- **Bulk `tbd show`**: `show` now takes multiple IDs.
  Each issue renders under a dim `── <id> ──` delimiter in argument order, parent
  context is suppressed in bulk, `--max-lines` applies per issue, and `--json` emits an
  array (single-ID shapes are unchanged).
  Unknown IDs fail closed listing every bad ID; `--ignore-missing` renders the found
  subset and reports skips on stderr, with `--json` stdout staying parseable when
  everything is skipped (`[]` in bulk, `null` for a lone ID).
- **Doc readers load several docs in one call**: `guidelines`, `shortcut`, `template`,
  and `docs show` all accept multiple names, resolving all-or-nothing (a typo can’t
  half-load a guideline group) with the agent preamble printed once.
  Loading the General-engineering group is now one command.
- **Dependency wiring in one call**: `dep add`/`dep remove` take multiple blockers
  (`tbd dep add <issue> <b1> <b2> …`), and `create --depends-on <id>` (repeatable)
  declares blockers at creation, so a spec breakdown creates fully wired beads.
  Multi-file dependency writes report per-target outcomes on failure: applied edges are
  named and kept, the exact finishing command is given, and a `create` whose blocker
  wiring fails still reveals the created ID so a retry cannot duplicate the bead.
- **Write-side `--spec` matches like `list --spec`**: `create --spec` and
  `update --spec` resolve a unique filename or path suffix against `docs/` (ambiguity
  errors name every candidate), so the filename-only form the planning shortcuts
  document actually works.
- **Errors recover the agent**: unknown-ID errors suggest near-miss IDs ("Did you mean:
  …?") when one is close; `tbd search` matches display IDs (partial-ID lookup is
  native); and `tbd create` with too many arguments explains the one-title contract.
- **Agent docs advertise the bulk/filter forms at point of need**: the skill tables,
  `tbd prime`, and the manual now show multi-ID `show`, `list --spec/--specs`,
  `--limit/--count/--sort updated/--max-lines`, bulk labeling via `update --add-label`,
  and a generalized never-loop rule; the jq/grep recipes in `update-specs-status` and
  the manual’s ID-lookup troubleshooting are replaced with native commands.

### Guidelines and content

- **New `typescript-lint-format-rules` guideline**: one normative lint, format, and
  type-check floor for every TypeScript and JavaScript project, organized as a
  three-axis decision matrix (package manager, language, and lint engine are independent
  choices, with a complete path for every combination).
  It prescribes typescript-eslint `strictTypeChecked` plus `stylisticTypeChecked` as the
  new-project default, an explicit tsconfig floor beyond `strict: true`, zero-warning
  verify gates (`eslint --max-warnings 0`, `biome ci --error-on-warnings`), a full
  verify-only gate (formatter and flowmark checks before lint, types, and tests) in
  pre-push and CI, and an honest promise-safety story: Biome’s nursery type-domain rules
  for TypeScript, and a minimal type-aware ESLint overlay for checked JavaScript.
  The skill baseline and both code-review shortcuts now route TypeScript/JavaScript work
  through the guideline.
  `pnpm-monorepo-patterns` Appendix C implements the strict presets and documents the
  eslint-config-prettier ordering trap (its list includes `curly`, so explicit project
  rules must come after the prettier entry, verified via `eslint --print-config`), and
  `bun-monorepo-patterns` adds the `useBlockStatements` braces floor that Biome’s
  recommended preset omits plus the explicit nursery promise rules.
  This repository applies the same floor: strict presets with two tracked ratchets, the
  new tsconfig flags, sequential pre-commit hooks, a `ci:quality` verify gate in
  pre-push and CI (including the flowmark Markdown check), and a committed ESLint
  config-contract check that fails CI if a floor rule goes dead.
- **`setup-github-cli` shortcut covers proxied remote sessions**: new session-validated
  guidance for agent environments that route HTTPS through a policy proxy (Claude Code
  Cloud and similar). The git credential broker is ref-scoped: branch pushes succeed
  while tag pushes are refused, ref deletions can silently no-op, and a clean
  `git push --dry-run` proves nothing.
  `gh auth status` can report a valid `GH_TOKEN` as invalid when the proxy intercepts
  GraphQL. The documented remedy is a scoped `NO_PROXY` bypass for GitHub hosts plus
  `gh api` for ref operations, with TLS verification always left on.

### Security

- **js-yaml advisories resolved**: the runtime parser path (`gray-matter > js-yaml`)
  moves from 3.14.2 to 3.15.0, closing GHSA-h67p-54hq-rp68 (moderate) and
  GHSA-52cp-r559-cp3m (high, published 2026-07-20, after v0.4.1 shipped), both
  quadratic-CPU DoS via YAML merge keys; the dev-only eslint path moves from 4.1.1 to
  4.3.0. Both bumps are the upstream `maxTotalMergeKeys` backports published 2026-06-26
  by the long-time maintainer (past the 14-day cool-off, diff reviewed), the lockfile
  delta is confined to js-yaml, and `pnpm audit --prod` is now clean.
  This closes tbd-zqn2, deferred since v0.4.0. Remaining advisories are confined to dev
  tooling (vite, vitest, eslint chains) and are not shipped to users.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.4.1 … v0.4.2](https://github.com/jlevy/tbd/compare/v0.4.1...v0.4.2)

## 0.4.1

### Fixes

- **`tbd setup --auto --dry-run` is now strictly read-only**: a dry run previews
  migrations, docs sync, legacy cleanup, and every surface refresh while leaving
  tracked, untracked, ignored, and shared git-common-dir state byte-for-byte unchanged.
- **Setup no longer overwrites files it does not manage**: if a skill path holds a
  user-authored file (no tbd marker), setup stops with an explicit error instead of
  replacing it, and a file generated by a newer tbd is refused before any write.
- **`tbd doctor` now detects drift in managed agent surfaces**: skills, `AGENTS.md`, and
  Codex hooks are each reported as current, stale, missing, user-owned, or too-new, with
  the exact `tbd setup --auto --surfaces=<surface>` remedy per finding, and doctor stays
  read-only while checking.

### Guidelines and content

- **`cli-agent-skill-patterns` rewritten as a concise decision guide** (from a
  1,594-line manual to a 358-line orientation core) with three new on-demand references
  served by `tbd docs show`: `agent-skill-bundle-publication`,
  `agent-skill-distribution`, and `agent-platform-integration`. Guidance is verified
  against current (July 2026) Claude Code and Codex documentation: skill locations and
  shadowing, turn-scoped `allowed-tools` semantics, plugin distribution for both
  platforms, the `gh skill` installer, hook trust flows, and the Codex docs migration to
  learn.chatgpt.com.
- **Generated tbd skill frontmatter uses the portable spec form**:
  `allowed-tools: Bash(tbd:*) Read Write` (space-separated), with a tighter skill
  description.
- **Bundled docs pass a common-doc-guidelines sweep**: consistent title-case headings,
  conjunctions written out, present-state phrasing, and removal of filler across
  guidelines, templates, and references.

### Documentation

- **Release process clarified**: choose the version bump by the substance of the
  user-facing change, not the commit-type label; a `feat`-labeled commit whose payload
  is docs or guidance content is a patch.
  `publishing.md` also covers OIDC trusted publishing and release stall recovery.

### Security

- No dependency changes: the lockfile is byte-identical to v0.4.0 and
  `pnpm check:package-age` has nothing new to review.
  The js-yaml advisory noted in v0.4.0 remains open upstream and tracked as tbd-zqn2.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.4.0 … v0.4.1](https://github.com/jlevy/tbd/compare/v0.4.0...v0.4.1)

## 0.4.0

### Features

- **Bulk close/reopen/update (agent CLI ergonomics Phase 1)**: `close`, `reopen`, and
  `update` now accept multiple IDs and process them under one repository lock, printing
  a single summary line (or a structured `--json` `{ results, summary, sync }` object,
  with `sync` always present) plus a visible unsynced-changes hint.
  Validation is fail-closed: unknown IDs abort the batch before any write, and
  unreadable or corrupt issue files always abort, even with `--ignore-missing` (which
  downgrades only genuinely absent issues to reported skips).
  Duplicate IDs are processed once; results are reported in argv order; a write failure
  mid-batch is reported as a `failed` result in the summary, each failed ID and error is
  named on stderr, and the command exits non-zero.
  `--dry-run` previews after resolution, reads, and state checks, so it reflects exactly
  what a real run would write.
  Single-ID command behavior is unchanged.
- **Body input from files and stdin**: free-text bodies (`--reason`/`--reason-file`,
  `-d`, `--notes`/`--notes-file`) accept `-` to read stdin, so shell-sensitive text no
  longer needs careful quoting.
  An interactive terminal gets an explicit “press Ctrl+D to finish” hint before any
  blocking read, and asking two flags to read stdin at once is rejected up front.
- **Fully silent `--quiet`**: on success, `--quiet` now also suppresses incidental
  worktree-heal and config-migration notices, so scripted callers get clean output.

### Fixes

- **Notes-only issues round-trip**: an issue with working notes but no description now
  parses correctly; previously the `## Notes` section was folded into the description on
  read, silently losing the notes and duplicating the section on the next write.
- **Windows lock acquisition**: transient `EPERM` from `mkdir` during lock acquisition
  is retried within a bounded window, so concurrent tbd invocations on Windows no longer
  fail spuriously while real permission errors still surface immediately.
- **Session-closing reminder hook**: `tbd setup` now generates a hook that survives real
  checkouts — invoked via `bash` (no reliance on the executable bit), resolves the repo
  root with `git rev-parse` (fires from subdirectories), and falls back to a pinned
  `npx` tbd when the CLI is not on the hook’s `PATH`. Re-running `tbd setup --auto`
  replaces an existing hook entry instead of skipping it.

### Guidelines and content

- **PR review lifecycle shortcuts**: new `pr-review-workflows` (how reviews are created,
  published, and addressed across channels) and `address-pr-review` (address a received
  review, tracking every finding to a fixed/rebutted/deferred disposition);
  `review-github-pr` is now focused on reviewing and publishing to a chosen channel.
- **`update-specs-status` rewritten** as a full tracking reconcile: beads, active plan
  specs, and the top-level work index are checked against reality and each other, with
  explicit consistency validation.
- **Bulk-operation guidance for agents**: the tbd skill, `tbd prime`, the closing
  checklist, and the batch shortcuts now teach the bulk verbs — group beads that share a
  mutation and reason into one call — and explicitly warn against per-ID shell loops.
- **Assorted shortcut fixes**: doc-fork close-out corrections, session-closing
  discipline and branch-state checks, GitHub CLI setup in `merge-upstream`, and
  de-hardcoded npm commands.

### BREAKING

- The global `--no-sync` flag has been **removed** and is now rejected at option
  parsing. It was a no-op for issue writes (no mutator ever read it), but scripts passing
  it must drop the flag: writes always stage locally and `tbd sync` publishes.

### Security

- The lockfile is byte-identical to v0.3.0: no dependencies were added, removed, or
  bumped; `pnpm check:package-age` passes with 0 violations.
  One new moderate advisory was published against the unchanged tree:
  quadratic-complexity DoS in `js-yaml` <3.15.0 merge-key handling
  ([GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68), reached via
  `gray-matter`). No patched 3.x release exists on npm yet; exposure requires
  adversarial YAML front matter in repo-local issue files and the impact is slow
  parsing, not code execution.
  Tracked as tbd-zqn2 for resolution when a safe upgrade path exists.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.3.0 … v0.4.0](https://github.com/jlevy/tbd/compare/v0.3.0...v0.4.0)

## 0.3.0

The headline is **forkable docs**: every doc tbd serves (guidelines, shortcuts,
templates, and the new reference docs) can now be forked into your repo as visible,
git-tracked files, edited in place, and reconciled with upstream after upgrades.
The repository format bumps `f04` → `f06` in this release: `f05` adds the forkable-docs
layout, and `f06` adds a config upgrade history and redefines `tbd_version`. Both
migrations are metadata-only (they update `tbd_format` in `.tbd/config.yml` and refresh
generated metadata; fork artifacts appear only when you first fork something), so
upgrading is safe and revertible.

### Features

- **Forkable docs** (`tbd docs fork` / `unfork` / `update` / `diff` / `status`): fork
  any managed doc into a visible fork dir (`docs/tbd/`, laid out by kind with a
  generated `README.md` index, tracked in git).
  Your copy shadows the hidden cache everywhere the doc is served; forking changes
  nothing about how docs work — it only makes them explicit and editable.
  - `tbd docs update` three-way merges upstream changes into your copies after an
    upgrade: `--merge` combines and writes conflict markers to resolve, `--keep-ours`
    keeps your version and advances the fork point; `--dry-run` previews and lists
    conflicts.
  - `tbd docs diff <name>` compares your copy against upstream (default), against its
    recorded base (`--base`, what you changed), or base against upstream (`--upstream`,
    incoming changes).
  - `tbd docs status` reports every fork’s state (`forked`, `customized`, `conflicted`,
    `missing`, plus `local` for your own files in the fork dir).
    States are recomputed from content hashes — no git operation can desynchronize
    tracking. Fork state lives in the committed `.tbd/doc-forks/` (a `forks.yml` manifest
    plus `base/` snapshots); the fork dir itself stays outside `.tbd/`.
- **The `tbd docs` surface is re-homed around managed docs**: bare `tbd docs` is now the
  status overview, and `tbd docs list` lists all docs across kinds with
  `[forked]`/`[customized]`/`[local]` markers.
  The CLI manual moved to `tbd docs show tbd-docs` (alias: `tbd docs manual`); the old
  `tbd docs --list` / `--all` / `--section` flags are retired in favor of
  `tbd docs show tbd-docs --sections` / `--section <name>`. `tbd docs show <name>` reads
  any doc by name, kind-agnostically.
  `tbd docs sync` refreshes the gitignored docs cache (`tbd sync --docs` remains as a
  deprecated alias).
- **docref + docmap formats, and a new `reference` doc kind**: every doc source is
  addressed by a **docref** — one URI-like grammar (`internal:…`, anchored local paths,
  URLs, `github:owner/repo@ref//path`) used for `docs_cache.files` values and
  fork-manifest `source` values alike — and every doc listing is one **docmap**
  (`docmap/0.1`) rendered as text or `--json`: `tbd docs list` / `tbd docs status`, the
  bare-`tbd docs` overview, and the per-kind `--list` (whose `--json` output changes
  from a flat array to a docmap).
  Both formats ship as docs of the new `reference` kind — read them with
  `tbd docs show docref-format` and `tbd docs show docmap-format` — alongside the manual
  (`tbd-docs`) and design doc (`tbd-design`), which are now managed docs too.
- **Fork drift is visible, never auto-fixed**: `tbd status` gains a `Docs:` line when
  forks exist (forked/customized counts, pending upstream updates, conflicts, missing
  files), and `tbd sync` prints a one-line notice when forked docs are stale,
  conflicted, or missing.
  Only the explicit `tbd docs update` ever modifies tracked files.
- **Config upgrade history** (format `f06`): `tbd_version` in `.tbd/config.yml` now
  records the version that last ran `tbd setup` (previously frozen at install time), and
  a new `tbd_upgrades` list records, oldest-first, the versions that have run setup in
  the repo. Both are informational (functional gating stays on `tbd_format`);
  `tbd config show` displays the history.
  The `f05 → f06` migration seeds the first entry from the prior `tbd_version`, and each
  setup appends the running version when it changes.

### Guidelines and content

These ship inside the package and are read by agents via `tbd docs show …`,
`tbd shortcut …`, and `tbd setup`:

- **New `suggest-upstream-improvements` shortcut**: the playbook for reviewing fork
  customizations (`tbd docs status --json`, `tbd docs diff <name> --base`), deciding
  what generalizes, contributing it upstream, and re-syncing with `tbd docs update` once
  merged.
- **New `docref-format` and `docmap-format` reference docs**: the specifications for the
  two formats above, forkable like any other doc.
- **Onboarding and agent surface updated for forkable docs**: `welcome-user` now makes
  the two-axis offer (scope: all standard guidelines or a stack subset; visibility:
  hidden cache or forked into `docs/tbd/`), and the agent skill routes fork, update, and
  missing-file requests to the new commands.
- **`cli-agent-skill-patterns` guideline expanded** (issues #173, #175): names the L2b
  self-installing-tool variant and spells out how a self-installer should upgrade its
  managed generated artifacts deliberately, bake a pin its generator can actually
  resolve, and stamp the format/forward-compatibility guard; plus Cursor native skill
  paths and tightened upgrade-scope guidance.
- **`checkout-third-party-repo` shortcut reuses an existing checkout** (#168): it now
  updates an existing `attic/<repo>` (with a clean-check and detached-HEAD/tag handling)
  instead of re-cloning into an existing directory or working from a stale checkout.
- **Every bundled guideline now declares a `category` in its frontmatter**, so
  `tbd docs list` and the docmap listings group guidelines consistently.

### Security

Lockfile unchanged since v0.2.3; the resolved dependency tree is byte-identical (same
`pnpm-lock.yaml` hash) and there are no manifest changes, so no new advisories.
`pnpm audit --prod` reports no known vulnerabilities.

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.2.3 … v0.3.0](https://github.com/jlevy/tbd/compare/v0.2.3...v0.3.0)

## 0.2.3

A drop-in patch on top of v0.2.2. **No on-disk format change** (`f04` stays `f04`), so
any machine already on v0.2.0 or later can upgrade without a migration.
The headline is hardened issue sync — a structured, field-level three-way merge of
issues that no longer loses child wiring or silently corrupts data — plus a new
`tbd doctor` check for an unwritable shared lock in agent sandboxes.

### Features

- **`tbd doctor` detects an unwritable shared data-sync lock**: every write command
  (`create`, `update`, `sync`) must take a repo-scoped lock under the Git common dir.
  When that path is not writable — common in agent sandboxes such as Codex worktrees,
  where the common dir lives outside the writable checkout — read-only commands still
  work but every write fails.
  Doctor now probes this up front and reports it as a hard error with sandbox-aware
  remediation, instead of letting writes fail later with a bare `EPERM`.
- **`tbd setup --surfaces` selector**: setup replaces its per-agent flags with a single
  `--surfaces=<list>` selector backed by a surface registry.
  Choose any comma-separated mix of `portable`, `agents-md`, `claude`, `codex`, or `all`
  (the default) to control exactly which integration surfaces are installed.
  **Note:** this removes the old `--all`, `--claude`, `--codex`, `--skip-claude`, and
  `--skip-codex` flags; scripts using them should move to `--surfaces`.

### Fixes

- **Structured three-way merge for issue sync (#155)**: sync now merges issues
  field-by-field from their git refs instead of doing a line-level text merge.
  This closes several ways a concurrent or push-retry sync could previously mangle data:
  - `child_order_hints` are union-merged (and null-safe), so concurrent edits no longer
    drop child-ordering wiring.
  - A missing issue is distinguished from a corrupt one during a ref merge.
  - Push-retry integrates the remote into the sync branch and re-runs the structured
    merge before retrying, rather than retrying against stale state.
  - A post-merge guard fails the sync loudly if any issue is left unparseable, instead
    of committing corrupt data.
- **Sync exits non-zero when a push failure isn’t parked in the outbox (#158)**: a
  failed push that could not be saved to the outbox for later retry now surfaces as a
  non-zero exit, so automation sees the failure instead of treating it as success.
- **Non-destructive rescue tolerates a dirty sync worktree (#158)**: recovery from
  unrelated histories no longer refuses when the sync worktree has uncommitted changes —
  the rescue captures that work on a backup branch — and unrelated-history divergence no
  longer suggests the unhelpful `tbd sync`.
- **Worktree auto-heal is surfaced at the point of use (#135)**: when a read or create
  re-creates a missing sync worktree, tbd now tells you it healed instead of repairing
  invisibly.
- **`tbd sync --status` shows the incoming remote commits**: the remote-commit lookup
  used an invalid `git log --limit` flag that threw and was swallowed, so the list was
  always empty; it now reports the commits the remote is ahead by.
- **Generated session script pins the published version**: the session script now pins
  `get-tbd@<published version>` instead of a dev/dirty `git describe` build string that
  isn’t installable from npm and churned generated files on every local build.

### Guidelines and content

These ship inside the package and are read by agents via `tbd guidelines …` and
`tbd setup`:

- **New `general-eng-agent-principles` guideline**: consolidates the core engineering
  standards — objectivity, communication, and the engineering process (understanding,
  verification, end-to-end ownership, scope discipline) — into one document, replacing
  the older `general-eng-assistant-rules`.
- **`cli-agent-skill-patterns` — attention-routing framing and an L0–L3 ladder**:
  expanded guidance on how coding agents discover and monitor CLI-backed skills, plus
  research on agent-skill and CLI packaging practices.
- **TypeScript guideline refresh**: clarifications across `typescript-rules`,
  `typescript-cli-tool-rules`, `typescript-code-coverage`, and the YAML/sorting rules.
- **`repren` agent skill** is now installed alongside the other surfaces for
  large-scale, multi-file renames.

### Security

Lockfile unchanged since v0.2.2; the resolved dependency tree is byte-identical, so no
new advisories. The only manifest change is a dev-tooling formatter swap (`flowmark` →
first-party `flowmark-rs`, pinned with a documented cool-off exception); it is not a
runtime dependency of the published package.

## 0.2.2

A drop-in patch on top of v0.2.1. **No on-disk format change** (`f04` stays `f04`), so
any machine already on v0.2.0 or later can upgrade without a migration.

### Fixes

- **`tbd setup --auto --dry-run` is now genuinely read-only.** The legacy-cleanup pass
  ran before any dry-run gating, so inspecting a setup with `--dry-run` could rewrite
  `.claude/settings.json` and delete legacy tbd scripts and hooks from disk — including
  hooks you had just installed.
  Dry runs now compute and report what *would* change ("Would clean up legacy …")
  without touching any files.
  Covered by two new regression tests.

### Guidelines and content

These ship inside the package and are read by agents via `tbd guidelines …`:

- **`supply-chain-hardening` — new “Safe-override patterns” section**: how to pull a
  fresh package version without weakening the global 14-day cool-off
  (verify-then-install flow with per-ecosystem verify commands, tarball-URL and git-ref
  installs that bypass npm version resolution, exact pins for uv/cargo/go), plus the
  dogfood footgun where an age gate silently resolves `@latest` to a *stale* version.
- **`cli-agent-skill-patterns` — L0–L3 integration ladder and project-vs-global scope**:
  the binary Tier-1/Tier-2 model is replaced by an L0–L3 ladder (pure prompt skill →
  pinned-delegation skill → self-installing skill → full platform), and a new §6.6.2
  codifies project-local vs user-global install mechanics (explicit
  `--project`/`--global`, `$HOME` refusal in project mode, pre-write target printing,
  cross-scope shadowing).

### Documentation

- Applied the common documentation guidelines to the docs shipped in this release (write
  “and” rather than "&"/"+" in prose, headings, and cross-references).

## 0.2.1

A drop-in patch on top of v0.2.0. **No on-disk format change** (`f04` stays `f04`), so
any machine already on v0.2.0 can upgrade without a migration.
The headline is hardened recovery when a repo’s issue-sync branch and local history have
drifted into unrelated git histories.

### Features

- **Unrelated-history detection and non-destructive rescue**: tbd now recognizes when
  the local issue store and the remote `tbd-sync` branch share no common git history — a
  corruption/misconfiguration that previously surfaced as a confusing mid-sync failure.
  - `tbd doctor` reports it as a hard `✗` finding (and exits non-zero, matching v0.2.0’s
    doctor contract).
  - `tbd doctor --fix` performs a **non-destructive rescue** that preserves your issue
    files instead of discarding either history.
  - `tbd sync` detects the condition up front rather than failing partway through, and a
    missing or unhealthy remote sync branch is re-established as a fresh orphan rather
    than left broken.
- **`tbd prime`** now reminds you that `tbd setup --auto` refreshes the installed skills
  and settings, so a long-running agent session knows how to pick up updates.

### Fixes

- **Release notes come from the CHANGELOG**: the GitHub Release body is now populated
  from this `## X.Y.Z` section instead of the old bare `Release vX.Y.Z` fallback, and
  tag publication is gated on a green main CI run for the exact tagged commit.
- **Skill no longer restates a drifting type list**: the bundled tbd skill stopped
  hard-coding the issue-type enum (which had drifted from the CLI once `chore` was
  added) and now points agents to `tbd create --help` for the authoritative list.
- **Generated skills are protected from downgrade**: every generated `SKILL.md` now
  carries a `format=fNN` stamp, and `tbd setup` refuses to overwrite a skill written by
  a newer tbd (telling you to upgrade) instead of silently rolling it back.

### Guidelines & skills

These ship inside the package and are read by agents via `tbd guidelines …` and
`tbd skill`:

- **`cli-agent-skill-patterns` guideline — new guidance for authoring CLI-backed skills
  and handling their upgrades:**
  - **Route, don’t restate**: when a skill is backed by a CLI, that CLI’s own `--help`
    and informational subcommands are the authoritative reference layer.
    The skill should point to them rather than copying flags, types, and output formats
    that then drift (the type-enum drift fixed above is exactly this failure mode).
  - **When to bump the `fNN` format**: reserve a format bump for changes big enough to
    need an explicit migration.
    Routine content updates ship by regenerating the surface on the next `setup` — no
    bump, no migration — so the format code does not churn on every edit.
  - **Upgrades are opt-in, never silent**: a tool only rewrites a user’s committed files
    on an explicit `setup`; a `SessionStart` hook should run the read-only `prime`, not
    `setup`.
  - **Overwritten surfaces must be guarded**: stamp and guard each generated surface (or
    run the format check before writing anything) so an older tool cannot
    partial-downgrade a newer committed skill.
- The bundled **skill baseline** stops over-documenting CLI-backed commands and leans on
  `--help` for the authoritative flag/type reference.

### Security

- Lockfile is byte-identical to v0.2.0 — no manifest changes and no new advisories
  (`pnpm audit --prod` clean, `pnpm check:package-age` reports 0 violations).

**Full commit history**:
[https://github.com/jlevy/tbd/compare/v0.2.0 … v0.2.1](https://github.com/jlevy/tbd/compare/v0.2.0...v0.2.1)

## 0.2.0

**This release ships a new on-disk format (`f03` → `f04`). Every machine that touches a
tbd-managed repository must upgrade to v0.2.0; older clients fail closed.** See
“Upgrading” below if you have a multi-worktree setup or are coming from `v0.1.30`.

### Features

- **Shared common-dir sync worktree**: the local issue-sync worktree moves out of the
  per-checkout `.tbd/data-sync-worktree/` and into the shared
  `$GIT_COMMON_DIR/tbd/data-sync-worktree/`. Multi-worktree repos no longer hit the
  “`tbd-sync` is already used by worktree” failure when a sibling checkout runs `tbd`.
  All linked worktrees in a repo share one issue store, one branch checkout, and one
  lock.
- **`$GIT_COMMON_DIR/tbd/layout.yml`** stamps the on-disk layout with the same
  `tbd_format` ID as the per-checkout config, so the repo-scoped state and the
  branch-visible config are versioned independently and validated against each other on
  every read.
- **Migration affordance**: `tbd doctor --fix` now performs the `f03 → f04` migration
  directly (legacy worktree migration, shared `layout.yml` write, and config bump under
  the shared `data-sync.lock`). Before, you had to know to run `tbd sync` for the
  migration to happen.
- **`tbd doctor` exits non-zero on hard `✗` findings** — future-format markers, invalid
  config, corrupted issue files.
  Warning-level (`⚠`) findings still exit 0. CI and scripts can now gate on doctor’s
  exit code.
- **`tbd status` no longer says “unhealthy”** for the common “shared worktree not
  initialized yet” case.
  It now says `(not initialized) — Run: tbd sync (or tbd doctor --fix) to initialize`.

### Upgrade contract

- Every machine that touches a tbd-managed repo must upgrade.
  Older clients running against an `f04` repo will fail closed on most commands with an
  explicit upgrade message and exit non-zero.

- **Known pre-existing quirk on `v0.1.30`**: `tbd doctor` against an `f04` repo on
  `v0.1.30` reports `✗ Config file - Invalid config file` with exit 0 instead of the
  clear “newer tbd version” upgrade message.
  If you see that, run `npm install -g get-tbd@latest` — do not try `tbd doctor --fix`
  on the older client.
  `v0.2.0`’s `doctor` is fixed to surface the upgrade message clearly.

- **Multi-worktree config bump notice**: when the first command in a checkout migrates
  that checkout’s `.tbd/config.yml` from `f03` to `f04`, tbd now prints to stderr:

  ```
  • tbd_format f03 → f04: .tbd/config.yml updated in this checkout.
    Commit on this branch or merge main to publish the format upgrade.
  ```

  Expect to see this once per checkout that lacks the bump commit; commit (or merge
  `main` into) the per-branch config diff to publish.

### Fixes

- **Internal `tbd-sync` commits are signing-agnostic**: machine-generated commits to the
  data-sync branch now pass `-c commit.gpgsign=false`, so users with
  `commit.gpgsign=true` and no usable signing key no longer see “worktree corrupted” /
  “gpg failed to sign” stalls during migration or sync.
- **Shared-lock boundary covers init and repair**: every code path that initializes or
  repairs the shared layout (`tbd sync`, `tbd doctor --fix`, `tbd init`, the
  data-context read path) now runs inside `withSharedDataSyncLock`, preventing
  concurrent agents from sibling worktrees from racing migration.
- **Read-only commands skip the shared lock when state is steady** — locking only kicks
  in when first-use initialization, migration, or repair is actually required.
- **`tbd doctor --fix` repairs a layout/config `tbd_format` mismatch** by rewriting
  `layout.yml` from the trusted config.
  A future-format layout (e.g. a marker from a newer tbd) is surfaced as
  `requires newer tbd` and is never silently downgraded.

## 0.1.30

### Patch Changes

- 6d706cd: Modernize multi-agent skills and hooks setup.

  `tbd setup --auto` now installs the portable Agent Skill at
  `.agents/skills/tbd/SKILL.md` (the cross-agent standard path read by Codex, Gemini
  CLI, Cursor, Copilot, Amp, OpenCode, and others) and mirrors the identical payload to
  `.claude/skills/tbd/SKILL.md` for Claude Code.
  - **Codex hooks**: setup writes `.codex/hooks.json` plus Codex-native scripts
    (SessionStart/PreCompact run `tbd prime`, PostToolUse reminds about `tbd sync` after
    `git push`, optional SessionStart ensures `gh`). Codex hooks reference only
    `.codex/`, never `.claude/`.
  - **Compact AGENTS.md block**: the managed `AGENTS.md` section is now a short
    bootstrap that points to `tbd prime`/`tbd skill`/`tbd shortcut --list`/
    `tbd guidelines --list` instead of embedding the full skill.
  - **Format-version guard**: generated artifacts carry an integration-format stamp.
    Setup self-upgrades older blocks in place, but refuses to overwrite an artifact
    written by a newer tbd, telling you to run `npm install -g get-tbd@latest`. This
    makes version pinning safe across a team.
  - **Pinned runner fallback**: generated session scripts are local-first, then a
    version-pinned `npx get-tbd@<version>` fallback (never unpinned).
  - **Agent-targeting flags**: `--all`, `--claude`, `--codex`, `--skip-claude`,
    `--skip-codex`.
  - **Distribution copy**: a committed `skills/tbd/SKILL.md` for skills.sh-style
    installers (`npx skills add`) and GitHub browsing.
  - `tbd doctor` and `tbd status` now report all of these surfaces.

  Backwards compatible: existing Claude Code installs keep working and are upgraded in
  place on the next `tbd setup --auto`.

## 0.1.29

### Patch Changes

- Documentation release: agent-skill guidelines refresh and supply-chain hardening.
  - Rewrote the `cli-agent-skill-patterns` guideline into a broad, multi-agent **Agent
    Skills & CLI Integration Patterns** guide: a non-dogmatic simple baseline (one
    `SKILL.md`), a 15-agent integration matrix (Claude Code, Codex, Cursor, Copilot,
    Gemini CLI, Windsurf, Cline, Aider, opencode, Amp, Jules, Goose, Zed, Factory, pi),
    the `AGENTS.md` / Agent Skills open-standard model, CLI-as-skill vs.
    MCP guidance, a CLI install-vs-zero-install section, and security/testing/versioning
    sections.
  - Added a new **`supply-chain-hardening`** guideline
    (`tbd guidelines supply-chain-hardening`): the cross-ecosystem 14-day cool-off plus
    Node/pnpm/Bun enforcement (lifecycle-script allowlists, lockfile discipline,
    `ncu --cooldown`, a CI audit gate, a pre-push age guard, and the exception process),
    strongly recommended for every repo and referencing
    github.com/jlevy/supply-chain-hardening for the full playbooks.
    De-duplicated the Supply-Chain Mitigation content out of the bun and pnpm monorepo
    guides into this standalone guideline.
  - Fixed generated skill/agent files: `tbd setup` no longer emits a stray mid-document
    YAML frontmatter block in `.claude/skills/<tool>/SKILL.md` or the `AGENTS.md`
    integration section, so the generated files are stable and idempotent under Prettier
    and flowmark.

## 0.1.28

### Patch Changes

- 2322a95: Clarify dependency direction in `tbd show` output with `Blocks:` and
  `Blocked by:` comments.
- Fix `tbd doctor` “Temp files” check: display the actual scanned path
  (`.tbd/data-sync/issues`) instead of the stale `.tbd/issues`, and widen the filter to
  catch `atomically`’s `*.md.tmp-NNNN` leftover intermediates.
- Refresh Bun/pnpm monorepo and TypeScript guidelines to May 2026 versions (Bun 1.3.x,
  TS 6.0/7.0 Beta, pnpm 11, ESLint 10, Vitest 4.1, Zod 4, Commander 15, Biome 2.4) and
  add a normative Supply-Chain Mitigation section to both monorepo guides codifying a
  14-day package-age rule with lockfile discipline, provenance checks, and exception
  process.
- Bump `yaml` to `~2.8.3` (resolves to 2.8.4) to patch GHSA-48c2-rrv3-qjmp (moderate
  stack-overflow DoS on deeply nested YAML); range narrowed from `^2.8.2` to `~2.8.3` so
  the resolved minor satisfies the project’s 14-day package-age rule.

## 0.1.27

### Patch Changes

- e166f14: Reject invalid issue titles before writing issue files, skip parse-invalid
  issue files without crashing, and report invalid issue files in `tbd doctor`.

## 0.1.26

### Patch Changes

- c9da6aa: Auto-resolve ids.yml merge conflicts during sync and doctor --fix, add
  merge=union gitattributes inside worktree to prevent future conflicts, fix CI badge
  scope, remove dead code, and update dependencies.

## 0.1.25

### Patch Changes

- Fix short-ID mapping loss during concurrent creation, improve doctor check ordering,
  resolve Windows CI test flakiness, and add research docs for orchestration and
  knowledge architecture.

## 0.1.24

### Patch Changes

- 71d6033: Bug fixes for concurrent create race conditions, migration safety, doctor
  history scanning, lockfile defaults, and sync status reporting.

## 0.1.23

### Patch Changes

- e746cce: Fix sync flag handling, remove unused CLI flags, and fix Windows CI timeout

## 0.1.22

### Patch Changes

- b98e317: Fix ID mapping loss during git merges with automatic reconciliation and merge
  protection

## 0.1.21

### Patch Changes

- 7948df2: Fix outbox sync bulk save noise, add deterministic YAML field ordering, and
  fix list sort order stability.

## 0.1.20

### Patch Changes

- 703f84f: Fix workspace gitignore handling, add parent context display for child beads,
  and new documentation guidelines

## 0.1.19

### Patch Changes

- 4586df7: Bug fixes: prevent .tbd root detection from finding spurious .tbd/ in
  subdirectories, make baseDir required in path functions to prevent subdirectory bugs,
  show relative paths in uninstall preview output, and fix tryscript test expectations
  for config output format.

## 0.1.18

### Patch Changes

- 0feb918: Bug fixes and stability improvements: YAML duplicate key handling after merge
  conflicts, sync debug log branch fix, beads import priority mapping, EPIPE pager
  handling, improved error cause chains, workspace save/import progress logging, and
  test stability fixes.

## 0.1.17

### Patch Changes

- 3f1a09c: Add interactive markdown rendering with pagination for doc commands
  (guidelines, shortcuts, templates) and improve YAML frontmatter styling with syntax
  highlighting.

## 0.1.16

### Patch Changes

- 78d4671: Bug fixes and improvements including doctor remote count fix, init git root
  resolution, JSON mode options suppression, streamlined sync outbox workflow, and
  updated default no-args behavior.

## 0.1.15

### Patch Changes

- 6062050: Documentation consolidation: new shortcuts directory, comprehensive
  TypeScript monorepo and CLI guidelines, and updated README with new shortcuts and
  guidelines.

## 0.1.14

### Patch Changes

- 65b691f: Two-tier prefix validation with --force override, YAML handling improvements
  with Zod validation, and various bug fixes.

## 0.1.13

### Patch Changes

- Workspace sync feature, child bead ordering hints, unified review-code shortcut, and
  various improvements.

## 0.1.12

### Patch Changes

- 1509909: Bug fixes for sync reliability, stats output redesign, and documentation
  improvements.

## 0.1.11

### Patch Changes

- Terminal design system, shortcut improvements, and bug fixes

## 0.1.10

### Patch Changes

- c2cff07: Fix detached HEAD worktree handling for users upgrading from older tbd
  versions. Auto-repairs worktrees that were created before the detached HEAD
  improvement, ensuring sync operations preserve the working directory correctly.

## 0.1.9

### Patch Changes

- 2809883: Worktree robustness improvements, setup bug fixes, and documentation updates.
  Key changes include automatic worktree detection and repair, graceful handling of
  already-migrated data, bypassing parent repo hooks in worktree commits, improved
  .gitignore management on upgrade, and simplified agent integration documentation.

## 0.1.8

### Patch Changes

- Rename npm package from tbd-git to get-tbd, add --specs flag for tbd list, fix
  project-local hook installation, and improve setup git root resolution

## 0.1.7

### Patch Changes

- Inherit spec_path from parent beads, automatic gh CLI setup via SessionStart hook, and
  various bug fixes

## 0.1.6

### Patch Changes

- afc01dd: Agent orientation system, DocCache with shortcuts, and documentation
  improvements.
- cc830b5: Spec linking feature with `--spec` options for create/list commands,
  configurable doc cache with auto-sync, and various bug fixes.

## 0.1.5

### Patch Changes

- afc01dd: Agent orientation system, DocCache with shortcuts, and documentation
  improvements.

## 0.1.4

### Patch Changes

- Fix subdirectory support, enforce atomic writes for data integrity, and add
  relationship types documentation.

## 0.1.3

### Patch Changes

- Fix build to ensure clean version numbers by syncing documentation files before
  release.

## 0.1.2

### Patch Changes

- Bug fixes, CLI improvements, and documentation updates including redesigned
  status/stats/doctor commands, improved error handling with proper exit codes, and test
  infrastructure improvements.

## 0.1.1

### Patch Changes

- Fix flaky performance test and clarify publishing documentation

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
