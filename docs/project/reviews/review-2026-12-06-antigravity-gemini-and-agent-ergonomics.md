---
title: 'Review: tbd v0.13.0 Suitability for Antigravity, Gemini, and Agent Ergonomics'
description: Comprehensive review of tbd v0.13.0 across Antigravity (Gemini 4 Neon) and Gemini CLI harnesses, sub-agent guidance, CLI self-documentation, and real-world upgrade and sync friction
author: Review session operated by Joshua Levy with LLM assistance
---
# Review: tbd v0.13.0 Suitability for Antigravity, Gemini, and Agent Ergonomics

**Date:** 2026-12-06\
**Baseline:** `main` at `521fc3b7` (`v0.13.0`)\
**Reviewer:** Antigravity session (Gemini 4 Neon, High)\
**Scope:** Holistic review of `tbd` v0.13.0 for use in Antigravity and Gemini CLI
harnesses, including live CLI behavior, Antigravity vs.
Gemini CLI harness differences, multi-agent and model-tier guidance, self-documentation
for new coding agents, and verification of six field-report ergonomics issues from a
separate Antigravity upgrade and sync session on a 13.5k-bead repository with Linear
enabled.

## Verdict

**Needs targeted fixes before recommending `tbd` as a first-class workflow in
Antigravity or Gemini CLI.**

`tbd`’s core architecture transfers well across harnesses: Git-native beads on
`tbd-sync`, bulk CLI ergonomics, default-branch policy grants that separate data from
consent, supply-chain cool-off discipline, and portable `.agents/skills/tbd/SKILL.md`
plus `AGENTS.md` discovery (both of which Antigravity loads natively).
In live use, however, `tbd` v0.13.0 exhibits Claude Code and Codex assumptions that
break core commands immediately in Antigravity (`tbd prime` and `tbd guidelines` crash
with `Error: spawn EPERM`, every bead write hits `.git/` sandbox `EPERM`, and
`tbd whoami` attributes Antigravity sessions to `claude-code`), lacks Antigravity and
Gemini CLI hook adapters and sub-agent guidance, and leaves several sharp edges during
forked-doc merges, upgrades, and large syncs that force agents to inspect `.tbd/`
internals under the hood.

## Findings

### Blocker

#### A1. PTY Terminal Detection Crashes `paginateOutput()` with `spawn EPERM` and Floods Logs with Spinner Frames

- **Locations:** `packages/tbd/src/cli/lib/output.ts:310-350`,
  `packages/tbd/src/cli/lib/output.ts:575-607`,
  `packages/tbd/src/cli/lib/context.ts:76-100`,
  `packages/tbd/src/cli/commands/shortcut.ts:394-396`
- **Violated behavior:** Non-interactive and agent-driven CLI invocations must output
  clean plain text without spawning interactive pagers or emitting carriage-return
  spinner animation frames.
- **Concrete failure path:** Antigravity’s `run_command` allocates a PTY
  (`process.stdout.isTTY === true` and `process.stderr.isTTY === true`) while exporting
  `TERM=dumb`, `PAGER=cat`, and `ANTIGRAVITY_AGENT`. Neither `shouldColorize()` nor
  `shouldUseInteractiveOutput()` checks `TERM=dumb` or agent harness environment
  variables. Two failures follow from this single root cause:
  1. **Immediate crash on documentation commands (reproduced live):** `tbd prime` and
     `tbd guidelines agent-model-tiers` call `paginateOutput()`, which ignores
     `PAGER=cat` and `TERM=dumb` and calls `child_process.spawn('cat', ...)` without a
     `try/catch`. Under Node 24 in Antigravity’s macOS Seatbelt sandbox, `spawn()`
     throws `Error: spawn EPERM` synchronously before `child.on('error', ...)` attaches,
     aborting `prime`, `guidelines`, `template`, `skill`, `docs show`, and `readme`.
     (`tbd shortcut` avoids the crash only because `shortcut.ts:394-396` bypasses
     `paginateOutput()` inconsistently.)
  2. **Log flooding during long `tbd sync` runs (field report, confirmed in code):**
     `OutputManager.spinner()` checks only `!process.stderr.isTTY` (`output.ts:577`) and
     writes `\r<frame> <msg>` every 80 ms (`output.ts:593`). In a PTY-backed agent
     terminal or captured PTY log during a 14-minute sync on a 13.5k-bead repo, this
     emits thousands of ANSI carriage-return spinner frames (tens to hundreds of KB of
     noise).
- **Fix:** Add one shared `isInteractiveTerminal(stream)` helper in `context.ts` that
  returns `false` when `!stream.isTTY`, `TERM === 'dumb'`, `CI` is set, or a known agent
  harness variable (`ANTIGRAVITY_AGENT`, `CLAUDECODE`, `CODEX_SESSION_ID`, `GEMINI_CLI`)
  is set. Use it in `shouldColorize()`, `shouldUseInteractiveOutput()`, `spinner()`, and
  `paginateOutput()`. In `paginateOutput()`, also skip paging when `PAGER` is empty or
  `cat`, wrap `spawn()` in `try/catch` with direct `console.log(content)` fallback, and
  route `shortcut.ts` through the same unified output path.

### High

#### A2. Sandbox-Protected `.git/` Breaks All Bead Writes, and `tbd docs update --dry-run` Acquires a Lock Unnecessarily

- **Locations:** `packages/tbd/src/cli/commands/docs-fork.ts:510`,
  `packages/tbd/src/file/fork-manifest.ts:171-175`,
  `packages/tbd/src/cli/commands/doctor.ts` (shared lock writability check),
  `packages/tbd/docs/shortcuts/system/skill-baseline.md:283-284`,
  `packages/tbd/docs/guidelines/tbd-sync-troubleshooting.md`
- **Violated invariant:** Dry-run commands must never mutate shared `$GIT_COMMON_DIR`
  state (`packages/tbd/docs/references/agent-platform-integration.md:87-89`), and
  sandboxed failures must surface an accurate, actionable remedy.
- **Concrete failure path:** Antigravity’s default Seatbelt sandbox permits writes
  inside the workspace but blocks writes under `.git/` (`Operation not permitted`) and
  blocks network egress.
  1. **Broken `--dry-run` (field report, verified in code):** `DocsUpdateHandler.run()`
     wraps its entire execution in `withForkManifestLock(tbdRoot, ...)` at
     `docs-fork.ts:510` before checking `options.dryRun`. Running
     `tbd docs update --dry-run` attempts `mkdir` on `.git/tbd/locks/doc-forks.lock` and
     fails with `EPERM`, even though `DocsForkHandler` (`docs-fork.ts:140-158`) already
     returns before locking on `--dry-run`.
  2. **Every bead write blocked in default sandbox (reproduced live):** `tbd doctor`
     reports `✗ Shared lock writability - lock path not writable (EPERM)` on
     `.git/tbd/locks/data-sync.lock` and advises only to *“check filesystem
     permissions.”* Even offline local mutations (`tbd create`, `tbd start`,
     `tbd close`) require unsandboxed execution because both locks and the sync worktree
     live inside `.git/tbd/`. Meanwhile `skill-baseline.md:283-284` tells agents that
     *`tbd sync` needs no grant, ever, and no permission to ask for*, which conflates
     policy grants with harness sandbox boundaries.
- **Fix:**
  1. Skip `withForkManifestLock()` when `options.dryRun` is set in `DocsUpdateHandler`
     (matching `DocsForkHandler`), and add a dry-run test verifying
     `$GIT_COMMON_DIR/tbd` is untouched.
  2. When `$GIT_COMMON_DIR/tbd` returns `EPERM` while the workspace root is writable
     (especially under `ANTIGRAVITY_AGENT`), emit a sandbox-specific diagnosis in
     `tbd doctor` and lock errors explaining that the harness sandbox protects `.git/`
     and requires elevated execution or a sandbox allowlist for `.git/tbd/`.
  3. Document concisely in `SKILL.md` and `tbd-sync-troubleshooting.md` which commands
     are read-only vs. require `.git/tbd/` write access (and network access for sync).

#### A3. Harness Detection and Session Identity Misattribute Antigravity and Misclassify `GEMINI_API_KEY`

- **Locations:** `packages/tbd/src/lib/agent-identity.ts:69-94`,
  `packages/tbd/src/lib/agent-identity.ts:158-194`,
  `packages/tbd/src/cli/lib/acting-identity.ts:10-16`
- **Violated behavior:** `tbd whoami`, `tbd start`, and decision approvals must record
  the acting harness accurately and never silently impersonate another harness.
- **Concrete failure path:**
  1. **Live impersonation (reproduced live):** In this Antigravity session, `tbd whoami`
     reported `claude-code@spud10.local (agid-01m06g8wpn4mhy3y6jdytkd31r)`. Because
     `.tbd/state.yml` stores a single repository-wide `agent_name` written by a prior
     Claude Code `SessionStart` hook, and `resolveAgentIdentity()` prefers `session`
     over `derived` (`agent-identity.ts:176-185`), switching from Claude Code or Codex
     to Antigravity silently attributes every bead claim to `claude-code`.
  2. **Missing Antigravity detection:** `detectHarness()` checks none of Antigravity’s
     standard subprocess variables (`ANTIGRAVITY_AGENT`, `ANTIGRAVITY_CONVERSATION_ID`,
     `ANTIGRAVITY_PROJECT_ID`).
  3. **False positive for Gemini CLI:** Line 79 checks
     `if (env.GEMINI_CLI || env.GEMINI_API_KEY) return 'gemini-cli'`. Any developer
     shell, CI job, or Antigravity session that exports `GEMINI_API_KEY` for SDK/API
     calls is misclassified as `gemini-cli`.
  4. **Missing model detection:** `detectModel()` checks only `TBD_AGENT_MODEL`,
     `ANTHROPIC_MODEL`, and `CODEX_MODEL`, omitting `GEMINI_MODEL`.
- **Fix:** Detect `ANTIGRAVITY_AGENT` (or `ANTIGRAVITY_CONVERSATION_ID`) as
  `antigravity`; remove `GEMINI_API_KEY` from the `gemini-cli` branch; add
  `GEMINI_MODEL` to `detectModel()`. In `resolveAgentIdentity()`, ignore a cached
  `.tbd/state.yml` `session` name whose harness prefix disagrees with a non-`unknown`
  live `detectHarness()`, and consider keying per-session identity by
  `ANTIGRAVITY_CONVERSATION_ID` when present so concurrent Antigravity subagents get
  distinct identities automatically.

#### A4. `tbd docs update --merge` Leaves Stale `conflicted: true` in `forks.yml` Silently

- **Locations:** `packages/tbd/src/file/fork-manifest.ts:241`,
  `packages/tbd/src/file/fork-update.ts:316`,
  `packages/tbd/src/cli/commands/docs-fork.ts:546-565`,
  `packages/tbd/src/cli/commands/docs-fork.ts:609-611`
- **Violated behavior:** After resolving merge conflicts in a forked doc, the CLI’s
  reported state and the committed `.tbd/doc-forks/forks.yml` manifest must agree, and
  the CLI must tell the user or agent every required step without requiring manual
  inspection of `.tbd/doc-forks/forks.yml`.
- **Concrete failure path (field report, verified in code):**
  1. `tbd docs update <name> --merge` sets `conflicted: true` in `forks.yml` and prints
     `wrote merged content with conflict markers; resolve them, then it returns to 'customized'`
     (`fork-update.ts:316`).
  2. Once the user or agent deletes the conflict markers from the Markdown file,
     `computeForkStatus()` evaluates
     `Boolean(input.conflictedFlag && input.markersPresent)` (`fork-manifest.ts:241`),
     so `tbd docs status` immediately reports `customized` with zero warning—even though
     `conflicted: true` remains on disk in tracked `.tbd/doc-forks/forks.yml`.
  3. If an agent inspects `git diff .tbd/doc-forks/forks.yml` and re-runs
     `tbd docs update`, lines `548-557` clear `conflicted` from `forks.yml` without
     recording the doc in `applied`, so lines `609-611` print
     `All forked docs are up to date.` while silently mutating `forks.yml`.
- **Fix:**
  1. Change `fork-update.ts:316` to instruct explicitly:
     `resolve conflict markers, then run 'tbd docs update' to clear conflict state`.
  2. Have `tbd docs status` expose an additive `conflictFlagPending` boolean (only when
     the forked file exists and is readable while `conflicted: true` remains set with no
     conflict markers), preserve the computed state (`forked`, `customized`, `orphaned`,
     etc.) and `stale` modifier untouched in JSON `state` (`docs-fork.ts:423-432`), and
     decorate text output separately (for example,
     `<state> (conflict flag pending; run 'tbd docs update')`).
  3. When `DocsUpdateHandler` clears `conflicted: true` on disk, report it explicitly in
     text and `--json` output (for example, `Cleared conflict state for <name>`) instead
     of printing `All forked docs are up to date.`

#### A5. No Antigravity or Gemini CLI Setup Surfaces or Hook Adapters; Current Hooks Break on Both Harnesses

- **Locations:** `packages/tbd/src/cli/commands/setup.ts:3884-3927`,
  `packages/tbd/src/lib/integration-paths.ts:58-176`,
  `.claude/hooks/tbd-closing-reminder.sh:17-24,187`,
  `.claude/scripts/tbd-session.sh:31-38`,
  `packages/tbd/src/cli/commands/prime.ts:538-546`,
  `packages/tbd/docs/install/claude-header.md:22`
- **Violated behavior:** `tbd` positions itself as working across coding agents, yet its
  setup surfaces, hook scripts, skill header, and hook health checks hardcode Claude
  Code and Codex contracts.
- **Concrete failure path:**
  1. **Incompatible hook contracts:** `.claude/hooks/tbd-closing-reminder.sh:187` reads
     `input?.tool_input?.command` and prints plain Markdown to stdout;
     `tbd-session.sh:31-38` aborts outside `*/.claude/scripts` or `*/.codex` and prints
     plain text. Antigravity (`.agents/hooks.json`) uses hook-named top-level keys, tool
     matcher `run_command`, **camelCase** stdin (`toolCall.args.CommandLine` on tool
     events—not on `Stop`), and requires JSON stdout (`injectSteps` on `SessionStart`,
     `{}` on a passive `PostToolUse` observer, and `Stop` `decision: "continue"`).
     Gemini CLI (`.gemini/settings.json`) uses `SessionStart` and `AfterTool` on
     `run_shell_command` (note that `PreCompress` is asynchronous and advisory, so it
     cannot inject model context) and requires pure JSON stdout
     (`hookSpecificOutput.additionalContext`, rejecting any stray stdout text).
  2. **Gemini CLI misses `AGENTS.md` by default:** Unlike Antigravity (which reads
     `AGENTS.md` and `GEMINI.md` natively), stock Gemini CLI reads only `GEMINI.md`
     unless `.gemini/settings.json` sets `context.fileName: ["AGENTS.md", "GEMINI.md"]`.
     Without a Gemini surface, stock Gemini CLI users miss the `AGENTS.md` block and
     policy grants entirely.
  3. **Claude-only `allowed-tools` leaked into portable skill:** `claude-header.md:22`
     writes `allowed-tools: Bash(tbd:*) Read Write` into `.agents/skills/tbd/SKILL.md`.
     Those are Claude Code tool names (Antigravity uses `run_command`/`read_file`/
     `write_file`; Gemini CLI uses `run_shell_command`).
  4. **Claude-only hook check in `prime`:** `prime.ts:538-546` checks only
     `.claude/settings.json`, falsely printing `✗ Hooks not installed` on Codex-only or
     future Antigravity/Gemini setups.
- **Fix:**
  1. Add CLI-native hook subcommands (for example,
     `tbd hook session-start --format=...`, `tbd hook post-tool --format=...`, and
     `tbd hook closing-check --format=...`) behind capability/minimum-version checks so
     each harness gets thin launchers and exact JSON envelopes instead of duplicating
     400-line bash scripts.
  2. Add `--surfaces` targets for `antigravity` (`.agents/hooks.json` with
     `SessionStart`, a passive `PostToolUse` observer on `run_command` returning `{}`,
     and `Stop` checking `continuationActive` and pending push state) and opt-in
     `gemini` (`.gemini/settings.json` `SessionStart` and `AfterTool` hooks plus
     `context.fileName` including `AGENTS.md`). Consider publishing a native Antigravity
     plugin (`plugin.json`, root `hooks.json`, `skills/`, and `rules/`).
  3. Strip `allowed-tools` from `.agents/skills/tbd/SKILL.md` (keep it only in the
     `.claude/skills/tbd/SKILL.md` mirror), and update `prime.ts`, `status.ts`, and
     `doctor.ts` to inspect all installed hook surfaces.

#### A6. Sub-Agent and Model-Tier Guidance Mismatches Antigravity, Gemini 4 Neon, and Gemini CLI

- **Locations:**
  `packages/tbd/docs/shortcuts/standard/delegate-to-subagents.md:140-214`,
  `packages/tbd/docs/shortcuts/standard/delegate-to-subagents.md:264-280`,
  `packages/tbd/docs/guidelines/agent-model-tiers.md:65-162`,
  `packages/tbd/src/cli/commands/setup.ts:1424-1544`
- **Violated behavior:** `delegate-to-subagents` and `agent-model-tiers` claim to be
  provider-neutral, yet their spawn rules, model controls, workspace assumptions, and
  waiting patterns actively conflict with Antigravity’s multi-agent stack.
- **Concrete failure path:**
  1. **Wrong model/effort control assumptions:** `delegate-to-subagents.md:210` requires
     naming an explicit model on every spawn, and `agent-model-tiers.md:139-143` lists
     only Anthropic (`claude-opus-5-5`) and OpenAI (`gpt-6-astra`, `gpt-6.1-sol`)
     examples. In Antigravity on Gemini 4 Neon, `invoke_subagent` and `run_workflow`
     accept **only abstract tiers** (`inherit`, `pro`, `flash`, `flash_lite`) with **no
     arbitrary model ID and no separate reasoning-effort parameter**; only `/swarm` (and
     `.agents/agents/<name>.md` frontmatter) accepts explicit catalog model pins.
  2. **Workspace isolation bead-visibility ambiguity:**
     `delegate-to-subagents.md:127-129` assumes isolated subagents share
     `$GIT_COMMON_DIR/tbd/` via git worktrees.
     Antigravity exposes three `Workspace` modes (`inherit`, `share`, `branch`).
     Workspace labels alone do not establish whether bead storage is shared (Antigravity
     docs describe `branch` as a Git worktree while tool descriptions say “branched or
     cloned”), and `manage_subagents(kill)` / `swarm(kill)` delete `share` and `branch`
     workspaces immediately.
     Guidance should instruct agents to compare canonical
     `git rev-parse --path-format=absolute --git-common-dir` across parent and subagent,
     follow `coordinate-collaborators.md:17-31` for the observed topology (shared
     common-dir vs. separate clone), and always integrate work before `kill`.
  3. **Polling anti-pattern:** `delegate-to-subagents.md:268` instructs coordinators to
     *“wait in short intervals and check the state between them.”* Antigravity uses
     **reactive wakeup** and explicitly tells agents not to poll in loops.
  4. **Missing 3-layer stack routing:** Antigravity distinguishes direct subagents
     (`invoke_subagent` / `define_subagent` / `send_message`), scripted Python workflows
     (`run_workflow` with `parallel`/`pipeline`/JSON `schema`), and user-only `/swarm`
     (never started unprompted even when `subagents: granted`).
- **Fix:** Add dedicated **Antigravity** and **Gemini CLI** subsections to
  `delegate-to-subagents.md` and a Google/Gemini/Neon column plus tier-mapping note to
  `agent-model-tiers.md` (detailed in the Design Assessment below).

#### A11. `tbd docs unfork` Drops Global `--dry-run` and Can Delete Customized Local Edits

- **Locations:** `packages/tbd/src/cli/commands/docs-fork.ts:305-340`,
  `packages/tbd/src/cli/commands/docs-fork.ts:833-841`,
  `packages/tbd/src/file/doc-fork.ts:201-215`
- **Violated behavior:** Dry-run preview must never delete tracked files, base
  snapshots, or manifest state, especially when combined with `--force` or `--all`.
- **Concrete failure path:** `registerForkSubcommands` drops `m.dryRun` when invoking
  `DocsUnforkHandler` (`docs-fork.ts:833-841`), and `DocsUnforkHandler` has no dry-run
  guard. Running `tbd --dry-run docs unfork <name> --force` (or `--all --force`) proceeds
  directly into `unforkDoc()` (`doc-fork.ts:201-215`), permanently removing both the
  customized fork file and its `.tbd/doc-forks/base/` snapshot and mutating `forks.yml`
  and `docs/tbd/README.md`.
- **Fix:** Wire both global and subcommand `--dry-run` placements into
  `DocsUnforkHandler`, return before locking or mutating any files, and add tests
  covering both placements, `--force`, and `--all` against disposable customized forks
  (verifying fork file, base snapshot, manifest, README, and lock lifecycle remain
  unchanged).

### Medium

#### A7. `tbd sync` Lacks Per-Phase Progress and Elapsed Timing

- **Locations:** `packages/tbd/src/cli/commands/sync.ts:611-618`,
  `packages/tbd/src/cli/commands/sync.ts:852-1020`,
  `packages/tbd/src/cli/commands/sync.ts:1424-1622`
- **Violated behavior:** Long-running multi-surface syncs must give observable progress
  so agents and humans can distinguish slow work from a hang.
- **Concrete failure path (field report, verified in code):** On a 13.5k-bead repository
  with Linear enabled, `tbd sync` took ~14 minutes with no phase boundaries printed
  between docs sync, Git fetch/merge/push, and Linear reconciliation.
  Once spinners are disabled in non-interactive/agent terminals (A1), the command
  produces complete silence for the entire duration.
- **Fix:** Emit concise one-line phase start/completion messages with elapsed durations
  to stderr (or stdout in text mode, suppressed under `--quiet` and `--json`) for each
  major surface: `docs`, `issues (fetch/merge/push)`, and `integrations (linear)`.

#### A8. Shadowed Global npm Installs and `.npmrc` Cool-Off Exemptions Are Unhandled in Upgrade Guidance

- **Locations:** `packages/tbd/src/lib/npm-global-bin.ts:1-126`,
  `packages/tbd/docs/shortcuts/standard/setup-tbd.md:36-58`,
  `packages/tbd/docs/shortcuts/system/skill-baseline.md:36-44`
- **Violated behavior:** Following `tbd`’s documented upgrade command must actually
  upgrade the `tbd` binary on `PATH` and provide a working command when the user
  explicitly approves a cool-off exception.
- **Concrete failure path (field report, reproduced locally):**
  1. **Shadowed global binaries:** On this machine, `which tbd` resolves to
     `/Users/levy/.local/bin/tbd`, while `tbd doctor` reports
     `npm global bin - not on PATH (/Users/levy/.local/share/fnm/node-versions/v24.19.0/installation/bin)`.
     Running `npm install -g ... get-tbd` installs a second copy under fnm’s prefix
     while leaving the older `~/.local/bin/tbd` shadowing it on `PATH`.
     `npm-global-bin.ts` checks whether npm’s global bin is on `PATH`, not whether an
     earlier `tbd` binary shadows it.
  2. **Global npm age-gate overrides during approved cool-off exceptions:** Running an
     explicitly approved cool-off exception (`npm install -g get-tbd@0.13.0`) can still
     be blocked by user (`~/.npmrc`), global `npmrc`, or environment settings
     (`NPM_CONFIG_MIN_RELEASE_AGE`, `NPM_CONFIG_BEFORE`; note that npm ignores a project
     `.npmrc` in global `-g` mode, and the env var is `NPM_CONFIG_MIN_RELEASE_AGE`).
     Conversely, blindly clearing the age gate across the entire install (for example
     `--min-release-age=0`) waives the gate for every transitive dependency too, not
     only `get-tbd`.
- **Fix:**
  1. Extend `tbd doctor`’s npm-bin check to compare the active `tbd` executable path
     against `npm prefix -g` and warn when another `tbd` shadows it on `PATH`.
  2. Add a two-line pre-upgrade check to `setup-tbd.md` and `SKILL.md` (`which -a tbd`
     vs. `npm prefix -g`, passing `--prefix` or removing shadowed copies so
     `tbd --version` reflects the upgrade).
  3. In `setup-tbd.md`’s user-approved cool-off exception instructions, inspect
     effective user, global, and environment settings, preserve `--ignore-scripts` and
     the age cutoff, use an exact approved version with
     `--min-release-age-exclude=get-tbd` on npm 11.17+, and follow
     `supply-chain-hardening.md:229-246` on older npm (requiring explicit user approval
     for broader scope if clearing the gate globally).

#### A9. Self-Documentation Gaps Force New Agents to Peek Under the Hood and Duplicate Context

- **Locations:** `.agents/skills/tbd/SKILL.md` (698 lines),
  `packages/tbd/docs/shortcuts/system/skill-baseline.md`, `AGENTS.md:36-67`,
  `packages/tbd/docs/shortcuts/standard/setup-tbd.md:94-155`,
  `packages/tbd/src/cli/commands/status.ts`, `packages/tbd/src/cli/commands/prime.ts`
- **Violated behavior:** `tbd`’s own `cli-agent-skill-patterns.md:17-45` specifies
  *“Front-Load Orientation; Retrieve Procedures on Demand … Avoid context dilution.”* A
  new coding agent should be able to operate `tbd` cleanly through the CLI without
  loading 10K tokens upfront or reading `.tbd/` files directly.
- **Concrete gaps:**
  1. **698-line `SKILL.md` with context dilution:** `.agents/skills/tbd/SKILL.md` embeds
     ~50 lines of Linear internals (`identity.user_map`, `agent_map`, `state_map`,
     `max_nesting`, `⟦tbd⟧` delimiters), ~30 lines of f08/f09 decision minutiae, ~20
     lines of proxy-403 debugging, and a 175-line catalog of all 92 shortcuts and
     guidelines—even in repositories that use neither Linear nor f09.
  2. **Double-loading between `AGENTS.md`, `SKILL.md`, and `tbd prime`:** `AGENTS.md`
     tells agents to run `tbd prime` and `tbd skill`. An Antigravity agent that
     activates `.agents/skills/tbd/SKILL.md` and runs `tbd prime` loads the same 600+
     lines twice.
  3. **Missing CLI self-orientation triggers under-the-hood file reads:** `SKILL.md`
     branches repeatedly on `f08` vs.
     `f09` without showing how to check the effective format
     (`tbd config get tbd_format --effective`, which reconciles both the checkout config
     and the shared layout stamp per `config.ts:245-253`), and `tbd status` omits
     effective repository format, active `tbd whoami` identity, and a one-line policy
     summary. Neither `AGENTS.md` nor `SKILL.md` states upfront which paths are internal
     storage/state to operate strictly through the `tbd` CLI (`.git/tbd/`,
     `.tbd/state.yml`, `.tbd/docs/`, `.tbd/doc-forks/base/`) versus documented tracked
     configuration (such as `.tbd/config.yml` when `setup-linear` directs editing it).
  4. **Missing upgrade-PR deferral guidance (field report, verified in
     `setup-tbd.md`):** When upgrading `tbd` introduces a new policy (such as
     `decisions`) or an opt-in format (`f09`), neither `setup-tbd.md` nor `SKILL.md`
     confirms that a standalone upgrade PR may cleanly leave newly added policies
     unanswered and defer `f09` activation to a separate coordinated PR rather than
     blocking the CLI/hooks/fork upgrade.
- **Fix:**
  1. Slim `.agents/skills/tbd/SKILL.md` to a ~150–200 line orientation map and move
     Linear internals, f09 decision details, and proxy troubleshooting behind
     `tbd docs manual <topic>` / `tbd shortcut <name>`.
  2. Add `tbd prime --status` (or recommend `tbd prime --brief` when the skill is
     already loaded) and include effective `Format` (labeling checkout config separately
     if it differs), `Identity`, and a one-line `Policies` summary in `tbd status`.
  3. Add an upfront storage-boundary rule to `AGENTS.md` and `SKILL.md` distinguishing
     internal storage/state (CLI-only) from documented tracked config and recovery
     paths, and add one explicit sentence to `setup-tbd.md` and `SKILL.md` confirming
     that upgrade PRs may defer new policies and opt-in `f09` activation to separate
     coordinated steps.

### Low

#### A10. Minor CLI Help Drift and Conflicting Repo `AGENTS.md`

- **Locations:** `packages/tbd/src/cli/commands/setup.ts:3911`,
  `packages/tbd/src/cli/commands/shortcut.ts:494-496`, `AGENTS.md:8-35`
- **Details:**
  1. `tbd setup --help` prints legacy copy (`Installs .tbd/ and .claude/`) and lists
     `--surfaces` names without mapping which harness consumes each surface.
  2. Every subcommand `--help` (`docs`, `setup`, `policy`) repeats the 10-line root
     `IMPORTANT: Agents unfamiliar with tbd... Getting Started: npm install...` footer.
  3. `tbd shortcut --help` lists `--category` choices omitting `testing`, `workflow`,
     and `research`, which exist in the shipped shortcut catalog.
  4. In this repository’s own `AGENTS.md:8-35`, the hand-written *“Landing the Plane”*
     section declares `git push` unconditionally mandatory above the generated `tbd`
     policy block, creating contradictory signals on read-only or policy-gated sessions.
- **Fix:** Update the stale help strings, limit the Getting Started footer to root
  `tbd --help`, and align `tbd`’s own `AGENTS.md` with its policy-grants block.

## Design Assessment

### 1. Antigravity vs. Gemini CLI: Why `tbd` Must Treat Them as Distinct Surfaces

Conflating “Gemini” into a single integration target will produce broken hooks and
missed rules. The two harnesses share Google’s model family and the open Agent Skills
format, but diverge across every lifecycle boundary:

| Surface | Antigravity (`agy` / App / IDE) | Gemini CLI (`gemini`) | Claude Code / Codex (Current `tbd`) |
| --- | --- | --- | --- |
| **Always-on rules** | Reads `AGENTS.md` and `GEMINI.md` natively (24 KB/file cap, 20k-token aggregate budget) plus `.agents/rules/*.md` | Reads `GEMINI.md` by default; reads `AGENTS.md` only when `.gemini/settings.json` sets `context.fileName: ["AGENTS.md", "GEMINI.md"]` | Claude reads `CLAUDE.md`; Codex reads `AGENTS.md` |
| **Skills** | `.agents/skills/<name>/SKILL.md` (plus `.agent/`, `~/.gemini/config/skills/`, plugins) | `.agents/skills/` and `.gemini/skills/` (`activate_skill`) | `.agents/skills/` and `.claude/skills/` mirror |
| **Hooks file and schema** | `.agents/hooks.json` (or `<plugin>/hooks.json`); top-level keys are hook names (no `"hooks"` wrapper); CWD is the directory containing `hooks.json` | `.gemini/settings.json` under `"hooks": {}` | `.claude/settings.json` or `.codex/hooks.json` under `"hooks": {}` |
| **Hook events** | `SessionStart`, `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, `Stop` (no `PreCompact`) | `SessionStart`, `PreCompress` (async/advisory only; cannot inject model context), `BeforeTool`, `AfterTool`, `BeforeAgent`, `AfterAgent`, `SessionEnd` | `SessionStart`, `PreCompact`, `PostToolUse` |
| **Shell matcher and stdin** | Matcher `run_command`; **camelCase** stdin (`toolCall.name`, `toolCall.args.CommandLine` on tool events; `terminationReason` and `continuationActive` on `Stop`) | Matcher `run_shell_command`; **snake_case** stdin (`tool_name`, `tool_input.command`, `session_id`) | Matcher `Bash`; stdin `tool_input.command` |
| **Hook stdout contract** | Must be JSON: `SessionStart` emits `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}`; passive `PostToolUse` returns `{}` and records pending push state; `Stop` checks `continuationActive` and pending state and emits `{"decision":"continue","reason":"..."}` once | Must be pure JSON (`{"hookSpecificOutput":{"additionalContext":"..."}}`); any stray text on stdout fails parsing; exit `2` blocks | Plain-text stdout injected directly |
| **Custom agents** | `.agents/agents/<name>.md` (`subagent: true`, `mainAgent`, `model`, `hooks`), `~/.gemini/config/agents/`, plugins | `.gemini/agents/<name>.md`, `~/.gemini/agents/`, and `settings.json` `agents.overrides` | `.claude/agents/tbd-*.md` and `.codex/agents/tbd-*.toml` |
| **Packaging** | Native plugins (`plugin.json`, root `hooks.json`, `skills/`, `rules/`, and `agents/`) and Marketplace | Extensions (`gemini-extension.json`, `gemini extensions install`) | Claude and Codex plugins |
| **Process and sandbox** | PTY (`isTTY=true`, `TERM=dumb`, `PAGER=cat`); Seatbelt sandbox blocks `.git/` writes and network; `run_command` supports `IsDaemon: true`, `NotificationTimeoutSeconds`, `manage_task`, `schedule` | `run_shell_command` plus Policy Engine and optional Docker/Podman/Seatbelt sandbox | Subprocess pipes; platform-specific sandboxes |

**Architectural recommendation for hooks:** Rather than cloning the 400-line bash
scripts (`tbd-session.sh` and `tbd-closing-reminder.sh`) a third and fourth time for
Antigravity and Gemini CLI, move the stdin parser, git-push detector, and JSON envelope
formatter into the `tbd` CLI itself (`tbd hook session-start --format=...`,
`tbd hook closing-check --format=...`). Generated hook configs then become thin,
readable launchers with one tested implementation across all four harnesses.
Note that Antigravity runs hooks with CWD set to the folder containing `hooks.json`, so
`.agents/hooks.json` does not need Codex’s inline `bash -c` git-root walker.

### 2. Multi-Agent Architecture and Model Tiers on Antigravity (Gemini 4 Neon)

Antigravity’s multi-agent stack has three distinct coordination layers (plus app-level
Orchestrator pairing and the Python SDK), and `tbd`’s delegation docs should map each
cleanly:

1. **Direct subagents (`invoke_subagent`, `define_subagent`, `manage_subagents`,
   `send_message`):** Default for focused background tasks under `subagents: granted`.
   Built-in types include `self` (full toolset), `research` (read-only exploration and
   web search—well-suited to read-only investigation without risking tree mutations),
   and `image-generator`. `define_subagent` exposes `EnableWriteTools`,
   `EnableMCPTools`, and `EnableSubagentTools` (aligning directly with `tbd`’s rule that
   subagents must not nest unless explicitly permitted).
2. **Scripted workflows (`run_workflow`):** Python orchestration (`agent`, `parallel`,
   `pipeline`, `phase`, `call_tool`, structured JSON `schema`) for deterministic
   fan-out/fan-in across many beads, files, or review angles.
   Unlike Claude Code’s Workflow tool opt-in caveat, `run_workflow` is appropriate under
   `subagents: granted` whenever orchestration logic belongs in code.
3. **Swarms (`/swarm` or `/teamwork`, `swarm` tool):** **Strictly user-initiated**—never
   started unprompted even when `subagents: granted`. When active, supports peer
   `@mentions`, homogeneous worker pools (`n`), sharded `tasks`, `fork`, worker helpers,
   and per-worker catalog model pinning plus mid-run model switching
   (`action: "model"`).

**Recommended tier mapping for `agent-model-tiers.md`:**

| `tbd` Tier | Antigravity (`invoke_subagent` / `run_workflow`) | Antigravity (`/swarm` or `.agents/agents/*.md`) | Gemini CLI (`.gemini/agents/*.md` or `agents.overrides`) |
| --- | --- | --- | --- |
| `strong` | `inherit` (when coordinator runs Gemini 4 Neon or strongest model) or `pro` | Default `inherit` (Neon) or explicit strongest catalog model | Strongest available Gemini Pro / Neon model |
| `moderate` | `inherit` or `pro` | Explicit next-tier or active session model | Pro / next-tier model |
| `fast` | `flash` (or `pro` for multi-step bookkeeping; `flash_lite` only for trivial high-volume passes) | Faster catalog model (for example Hydrogen) | Flash model |

Additional Antigravity delegation rules to document:

- **Honest review headers:** Because `invoke_subagent` has no reasoning-effort
  parameter, record the actual tier and session model—for example,
  `Reviewer: strong tier, requested inherit (Gemini 4 Neon, session reasoning level)`—
  instead of fabricating an effort value.
- **Workspace modes:** Use `inherit` for read-only reviewers, and check the actual
  isolation topology with `git rev-parse --path-format=absolute --git-common-dir` across
  parent and subagent (following `coordinate-collaborators.md:17-31` for shared
  common-dir vs. separate clone) rather than relying on the `share`/`branch` label alone.
  Always integrate edits before calling `manage_subagents(kill)` or `swarm(kill)`.
- **Reactive wakeup:** Never poll subagents or background tasks in loops; end the turn
  to receive reactive wakeup notifications, and continue subagents via
  `send_message(Recipient=<conversationId>, ...)`.
- **Daemon processes:** Start `tbd web --open` using `run_command` with `IsDaemon: true`
  so it stays alive cleanly without blocking the turn.
- **Custom tier agents (`.agents/agents/tbd-*.md`):** If `tbd` adds an
  `antigravity-agents` surface, avoid hardcoding static model names that quickly go
  stale or silently downgrade Neon sessions; prefer `subagent: true`,
  `mainAgent: false`, and inherited or config-driven models.

### 3. Self-Documentation and CLI Ergonomics

The six field-report issues and our live session trace to the same ergonomic pattern:
**an agent only opens `.tbd/` internals when the CLI hides state or prints misleading
output.** Fixing A1 (`paginateOutput` and `spinner`), A2 (`--dry-run` lock-free and
sandbox diagnostics), A4 (`forks.yml` conflict-flag transparency), A7 (`sync` phase
timing), A8 (`which -a tbd` and `.npmrc` exception), and A9 (slim `SKILL.md`, richer
`tbd status`, CLI-only rule, and upgrade-PR deferral note) eliminates every observed
reason an agent had to read `.tbd/config.yml`, `.tbd/state.yml`, or
`.tbd/doc-forks/forks.yml`.

## Documentation Updates Needed

- `packages/tbd/docs/shortcuts/standard/delegate-to-subagents.md`: Add **Antigravity**
  and **Gemini CLI** sections (3-layer stack, `Workspace` bead-visibility and kill
  rules, reactive wakeup vs.
  polling, `send_message`, user-only `/swarm`).
- `packages/tbd/docs/guidelines/agent-model-tiers.md`: Add Google/Gemini/Neon tier
  mapping and explain abstract tier selectors (`inherit`/`pro`/`flash`/`flash_lite`) vs.
  `/swarm` catalog pinning and lack of per-spawn reasoning controls.
- `packages/tbd/docs/references/agent-platform-integration.md`: Add **Antigravity
  Guidance** and **Gemini CLI Guidance** alongside Claude Code and Codex.
- `packages/tbd/docs/shortcuts/system/skill-baseline.md` (and generated
  `.agents/skills/tbd/SKILL.md`): Slim to a concise orientation map, add upfront
  CLI-only rule, document read-only vs.
  `.git/tbd/` write commands, add `which -a tbd` and upgrade-PR deferral note, and
  remove Claude-only `allowed-tools` from the portable header
  (`packages/tbd/docs/install/claude-header.md`).
- `packages/tbd/docs/shortcuts/standard/setup-tbd.md`: Add shadowed-install check
  (`which -a tbd` vs. `npm prefix -g`), package-scoped `--min-release-age-exclude` /
  `supply-chain-hardening.md:229-246` cool-off exception guidance, and explicit
  upgrade-PR deferral guidance for new policies and opt-in `f09`.
- `packages/tbd/docs/guidelines/tbd-sync-troubleshooting.md`: Add sandbox-protected
  `.git/` troubleshooting and Antigravity `branch` vs.
  `share` workspace behavior.
- `README.md` and `AGENTS.md`: Update harness positioning beyond Claude Code and Codex,
  clarify `AGENTS.md` vs.
  `SKILL.md` vs. `tbd prime --brief` to prevent double-loading, and reconcile `tbd`’s own
  `AGENTS.md` *“Landing the Plane”* section with policy grants.

## Confirmed Benign and Nuances Checked

- **`DocsForkHandler` (`tbd docs fork --dry-run`) is already lock-free:**
  `docs-fork.ts:140-158` returns before `withForkManifestLock()`; only
  `DocsUpdateHandler` (`docs-fork.ts:510`) has the `--dry-run` lock bug.
- **`agent-policy-grants.md` already separates grants from sandboxes:** Line 323
  correctly states that a grant never bypasses a tool permission or sandbox; only the
  `tbd sync` phrasing in `skill-baseline.md:283-284` overstates this.
- **Portable discovery already works in Antigravity:** Antigravity natively discovers
  both `AGENTS.md` and `.agents/skills/tbd/SKILL.md` without extra configuration.
- **Global `--dry-run` plumbing on `docs update` works:** `docs-fork.ts:868-874` reads
  `optsWithGlobals().dryRun`, so both `tbd --dry-run docs update` and
  `tbd docs update --dry-run` reach `options.dryRun` (confirming the lock bug is
  strictly lock placement at line 510).

## Prioritized Remediation Roadmap

1. **Priority 1—Unblock Antigravity and Eliminate Upgrade Friction (Next Patch):** Fix
   A1 (`isInteractiveTerminal`, `paginateOutput` `try/catch` and `PAGER=cat`, `spinner`
   suppression), A2 (`docs update --dry-run` lock-free and sandbox-aware `doctor`/lock
   diagnostics), A11 (`docs unfork --dry-run` data-loss fix), A3 (`detectHarness` and
   cross-harness identity), A4 (`forks.yml` stale `conflicted: true` visibility and
   clear message), A7 (`tbd sync` phase timing), and A8 (shadowed-bin check and
   package-scoped npm cool-off exception docs).
2. **Priority 2—Sub-Agent Alignment and Self-Documentation:** Fix A6 (Antigravity and
   Gemini CLI sections in `delegate-to-subagents` and `agent-model-tiers`), update
   `agent-platform-integration.md`, and fix A9–A10 (slim `SKILL.md` with per-surface
   `doctor` comparison, `tbd status` effective format/identity/policy summary, scoped
   internal-storage boundary rule, upgrade-PR deferral note, help cleanup).
3. **Priority 3—First-Class Antigravity Default Surface, Opt-In Gemini CLI Surface, and
   Hook Adapters:** Fix A5 (CLI-native `tbd hook` JSON adapters with passive
   `PostToolUse` + `Stop` for Antigravity, capability/minimum-version launcher checks
   gating default promotion, promote `antigravity` to a main default `--surfaces` target
   alongside `claude` and `codex`, add opt-in `gemini`, update multi-surface
   `checkHooksInstalled()` in `prime.ts` plus `status`/`doctor`/`uninstall` ownership
   rules, and document an optional native Antigravity plugin).

**Implementation plan:**
[plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md](../specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md)

## Validation Evidence and Remaining Risks

- **Executed live on `main` (`521fc3b7`, `tbd 0.13.0`) inside Antigravity (Gemini 4
  Neon, default Seatbelt sandbox):**
  - `tbd prime --debug`: reproduced `Error: spawn EPERM` in `paginateOutput()`.
  - `tbd guidelines agent-model-tiers`: reproduced
    `Error: Failed to find guideline: spawn EPERM`.
  - `tbd shortcut delegate-to-subagents`: succeeded (confirmed inconsistent bypass of
    `paginateOutput()`).
  - `tbd doctor`: reproduced `EPERM` on `.git/tbd/locks/data-sync.lock` and
    `npm global bin - not on PATH` while `/Users/levy/.local/bin/tbd` shadowed fnm.
  - `tbd whoami`: reproduced `claude-code@spud10.local` cross-harness impersonation.
  - `tbd status`, `tbd ready --limit 3`, `tbd policy show`, `tbd closing`,
    `tbd docs --help`, `tbd setup --help`, `tbd policy --help`, and environment
    inspection (`ANTIGRAVITY_*`, `TERM=dumb`, `PAGER=cat`).
- **Source-verified:** Every finding above (including all six field-report items) was
  verified directly against `packages/tbd/src/` and `packages/tbd/docs/` at `521fc3b7`.
- **Not tested live in this session:** Runtime execution inside standalone Gemini CLI
  (verified against current Gemini CLI documentation rather than a live `gemini`
  session) and live Linear sync timing on a 13.5k-bead repository (relies on the
  supplied field report plus code inspection of `sync.ts` and `output.ts`).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
