---
title: Antigravity, Gemini CLI, and Agent Ergonomics
description: Plan spec to address all priority findings from the v0.13.0 Antigravity, Gemini, and agent ergonomics review while preserving full Claude Code and Codex support
date: 2026-12-06
status: in_review
author: Joshua Levy with LLM assistance
---
# Feature: Antigravity, Gemini CLI, and Agent Ergonomics

**Date:** 2026-12-06 (last updated 2026-12-06)

**Author:** Joshua Levy with LLM assistance

**Status:** In Review

## Overview

Bring `tbd` to first-class reliability, setup, and ergonomics in **Antigravity**
(including Gemini 4 Neon) as a **primary default surface alongside Claude Code and
Codex**, add opt-in **Gemini CLI** support, and eliminate the CLI, upgrade, and
self-documentation rough edges documented in
[review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md](../../reviews/review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md)
(Findings A1–A10), while preserving full backward compatibility and existing workflows
for **Claude Code** and **Codex**.

## Goals

- Eliminate every live crash and log-flood defect in PTY-backed and sandboxed agent
  terminals (`paginateOutput()` `spawn EPERM`, `spinner()` frame spam, and
  `tbd docs update --dry-run` lock acquisition).
- Make harness detection and session identity accurate across Claude Code, Codex,
  Cursor, Antigravity, and Gemini CLI—without cross-harness impersonation or
  `GEMINI_API_KEY` false positives.
- Make `tbd` self-documenting and transparent through the CLI so new coding agents never
  need to read `.tbd/config.yml`, `.tbd/state.yml`, or `.tbd/doc-forks/forks.yml` under
  the hood (including explicit conflict-flag clearing, phase timings in `tbd sync`,
  shadowed-binary upgrade checks, and richer `tbd status` / `tbd prime --status`).
- Align sub-agent and model-tier guidance (`delegate-to-subagents`, `agent-model-tiers`,
  `agent-platform-integration`) with Antigravity’s multi-agent stack (`invoke_subagent`,
  `run_workflow`, user-initiated `/swarm`) and Gemini CLI, while keeping Claude Code and
  Codex guidance and contract tests intact.
- Make **Antigravity** one of `tbd`’s main default surfaces installed by
  `tbd setup --auto` (alongside Claude Code and Codex), with JSON hook adapters and
  symmetric `setup`, `status`, `doctor`, `prime`, and `uninstall` support; keep **Gemini
  CLI** available as an opt-in `--surfaces=gemini` target.
- Preserve 100% compatibility for existing Claude Code and Codex surfaces, hooks, tier
  agents, and repository format (`f08` and opt-in `f09`).

## Non-Goals

- Changing `tbd`’s repository data format (`f08` / opt-in `f09`) or moving bead storage
  off `$GIT_COMMON_DIR/tbd/data-sync-worktree` in this plan.
- Bypassing any agent sandbox or tool-permission boundary (sandboxes remain
  authoritative and are diagnosed honestly rather than worked around).
- Removing or breaking existing `.claude/` or `.codex/` surfaces, hook scripts, or
  `tbd-*` tier agent definitions.
- Auto-starting Antigravity `/swarm` sessions from `tbd` shortcuts (swarms remain
  strictly user-initiated).
- Publishing a live Antigravity Marketplace listing or Gemini CLI extension registry
  package in this spec (the repo layout and plugin manifest design are scoped here;
  external registry publication is a separate release step).

## Background

`tbd` v0.13.0 (`521fc3b7`) has been battle-tested primarily in Claude Code and Codex.
Live evaluation in Antigravity (Gemini 4 Neon) plus a field report from a second
Antigravity upgrade and sync session on a 13.5k-bead repository with Linear enabled
identified ten verified issues (A1–A10) across three themes:

1. **Runtime and upgrade friction (A1–A4, A7–A8):** PTY terminals with `TERM=dumb` and
   `PAGER=cat` crash `paginateOutput()` with `Error: spawn EPERM` and flood logs with 80
   ms spinner frames; Seatbelt-protected `.git/` blocks writes and breaks
   `tbd docs update --dry-run`; `.tbd/state.yml` lets Antigravity impersonate
   `claude-code`; `forks.yml` retains stale `conflicted: true` silently after markers
   are resolved; `tbd sync` emits no phase timings; and shadowed global binaries plus
   workspace `.npmrc` `min-release-age` trip up CLI upgrades.
2. **Guidance and self-documentation gaps (A6, A9–A10):** `delegate-to-subagents` and
   `agent-model-tiers` omit Antigravity and Gemini CLI (conflicting on model controls,
   `branch` vs. `share` workspace bead visibility, and reactive wakeup vs.
   polling); `.agents/skills/tbd/SKILL.md` has grown to 698 lines and duplicates
   `tbd prime`; `tbd status` omits format, identity, and policy summary; and upgrade-PR
   deferral rules for new policies and opt-in `f09` are unstated.
3. **Missing harness surfaces and hook adapters (A5):** Antigravity
   (`.agents/hooks.json`, `run_command`, camelCase stdin, JSON `injectSteps`/`Stop`) and
   Gemini CLI (`.gemini/settings.json`, `PreCompress`/`AfterTool`, `run_shell_command`,
   pure JSON `additionalContext`, `GEMINI.md` default) have incompatible hook schemas
   that current `.claude/` and `.codex/` bash scripts cannot serve, and `tbd prime`
   checks only `.claude/settings.json` for installed hooks.

## Design

### Approach

Keep all Claude Code and Codex behavior intact and additive-only while introducing
shared, harness-neutral primitives underneath:

1. **One terminal-capability gate (`isInteractiveTerminal`)** replaces scattered `isTTY`
   checks across colors, pagination, and spinners, ensuring humans in interactive
   terminals keep rich output while PTY-backed and piped agents always get clean plain
   text.
2. **Strict read-only and `--dry-run` invariants** ensure no dry-run or diagnostic
   command touches `$GIT_COMMON_DIR/tbd/locks/`, paired with sandbox-aware diagnostics
   when `.git/tbd/` write commands hit `EPERM`.
3. **Live-harness-aware identity resolution** adds Antigravity detection, fixes the
   `GEMINI_API_KEY` false positive, and prevents stale `.tbd/state.yml` entries from
   impersonating another harness across Claude Code, Codex, Antigravity, and Gemini CLI.
4. **Slim, contract-preserving orientation docs** tighten `.agents/skills/tbd/SKILL.md`
   and add `tbd prime --status` plus richer `tbd status` while honoring every existing
   pinned assertion in `integration-files.test.ts`, `review-lifecycle-contract.test.ts`,
   and `policy-grants-docs.test.ts` (including keeping dated model names strictly inside
   the single dated section of `agent-model-tiers.md`).
5. **CLI-native hook adapters (`tbd hook`)** avoid cloning 400-line bash scripts across
   four harnesses. Existing `.claude/` and `.codex/` shell scripts stay supported and
   keep their local-first `npx` fallback; new `antigravity` and `gemini` surfaces invoke
   thin launchers backed by `tbd hook session-start --format=...` and
   `tbd hook closing-check --format=...`.

### Components

#### 1. Terminal Detection, Pagination, Spinners, and `tbd sync` Phase Timing (A1, A7)

- **`packages/tbd/src/cli/lib/context.ts`:** Add `isInteractiveTerminal(stream)`:
  returns `false` when `!stream.isTTY`, `TERM === 'dumb'`, `CI` is truthy, or a known
  agent harness env var (`ANTIGRAVITY_AGENT`, `ANTIGRAVITY_CONVERSATION_ID`,
  `CLAUDECODE`, `CLAUDE_CODE_ENTRYPOINT`, `CODEX_SESSION_ID`, `GEMINI_CLI`) is set.
  Route `shouldColorize()` (unless `--color=always`) and `shouldUseInteractiveOutput()`
  through it.
- **`packages/tbd/src/cli/lib/output.ts`:**
  - In `paginateOutput()`: short-circuit to `console.log(content)` when
    `!isInteractiveTerminal(process.stdout)`, `PAGER` is empty or `cat` (after
    trimming), or lines are below threshold.
    Wrap `spawn()` in `try/catch` so synchronous `EPERM`/`ENOENT` falls back to
    `console.log(content)` instead of throwing.
  - In `OutputManager.spinner()`: return `noopSpinner` when
    `!isInteractiveTerminal(process.stderr)` in addition to `--json` and `--quiet`.
- **`packages/tbd/src/cli/commands/shortcut.ts`:** Route single- and multi-shortcut
  rendering through the same output helper used by `doc-command-handler.ts` so all doc
  readers behave identically.
- **`packages/tbd/src/cli/commands/sync.ts`:** Emit concise per-phase progress lines
  with elapsed duration (for example, `Syncing docs... done (0.2s)`,
  `Syncing issues (fetch/merge/push)... done (1.4s)`,
  `Syncing integrations (linear)... done (12.8s)`) in text mode (suppressed under
  `--quiet` and `--json`) so long syncs remain observable without spinner spam.

#### 2. Lock-Free Dry-Run, Sandbox Diagnostics, and Fork Conflict Clarity (A2, A4, A10)

- **`packages/tbd/src/cli/commands/docs-fork.ts`:**
  - In `DocsUpdateHandler.run()`: bypass `withForkManifestLock()` when `options.dryRun`
    is true (matching `DocsForkHandler`), reading the manifest read-only.
  - In `DocsUnforkHandler`: wire global `--dry-run` so `tbd docs unfork --dry-run`
    reports what would be removed without taking the lock or mutating files.
  - When `DocsUpdateHandler` clears a stale `conflicted: true` flag on disk after
    markers are resolved, record the doc in a `clearedConflicts` list (included in both
    text output—`Cleared conflict state for <name>`—and `--json`) instead of printing
    `All forked docs are up to date.`
- **`packages/tbd/src/file/fork-manifest.ts` and
  `packages/tbd/src/file/fork-update.ts`:**
  - Add a `conflictFlagPending: boolean` modifier on `ForkStatus`
    (`Boolean(input.conflictedFlag && !input.markersPresent)`) while preserving existing
    `state: 'customized'` and `conflicted: false` for callers that check `state`.
  - Render `customized (conflict flag pending; run 'tbd docs update')` in
    `tbd docs status` (and expose `conflictFlagPending` in JSON) whenever
    `conflictFlagPending` is true.
  - Update `fork-update.ts:316` message to:
    `wrote merged content with conflict markers; resolve them, then run 'tbd docs update' to clear conflict state`.
- **`packages/tbd/src/cli/commands/doctor.ts` and
  `packages/tbd/src/file/common-dir-layout.ts`:**
  - When `mkdir` on `$GIT_COMMON_DIR/tbd/locks/...` fails with `EPERM`, check whether
    the workspace root is writable (or `ANTIGRAVITY_AGENT` is set).
    If so, report a sandbox-specific diagnosis explaining that the agent sandbox
    protects `.git/`, that read-only commands continue to work, and that bead
    writes/syncs require elevated execution or a sandbox allowlist for `.git/tbd/`.

#### 3. Harness Detection, Identity Isolation, and Shadowed-Binary Diagnostics (A3, A8)

- **`packages/tbd/src/lib/agent-identity.ts`:**
  - Add Antigravity detection ahead of fallback:
    `if (env.ANTIGRAVITY_AGENT || env.ANTIGRAVITY_CONVERSATION_ID) return 'antigravity';`
  - Change Gemini CLI detection to `if (env.GEMINI_CLI) return 'gemini-cli';` (removing
    `env.GEMINI_API_KEY`).
  - Add `env.GEMINI_MODEL` to `detectModel()`.
  - In `resolveAgentIdentity()`: when `source` would resolve from cached
    `.tbd/state.yml` `session.agent_name`, ignore the cached session name if
    `detectHarness()` returns a concrete harness (`!== 'unknown'`) that disagrees with
    the cached name’s `<harness>@` prefix.
    When `ANTIGRAVITY_CONVERSATION_ID` is set and no explicit `--as` or `TBD_AGENT` is
    provided, include a stable short suffix derived from the conversation ID (for
    example, `antigravity-<6hex>@<host>`) or expose it via `tbd whoami --json` so
    parallel Antigravity subagents naturally have distinct acting names without
    colliding on `tbd start`.
- **`packages/tbd/src/lib/npm-global-bin.ts` and
  `packages/tbd/src/cli/commands/doctor.ts`:**
  - Extend the npm global bin check to resolve the currently running `tbd` executable
    (`process.argv[1]` / realpath) against `npmGlobalBinDir(prefix)`. If `npm prefix -g`
    differs from the active `tbd` location (for example, `~/.local/bin/tbd` shadowing
    fnm/nvm’s global bin), warn explicitly with both paths and the exact remediation
    (`which -a tbd`, matching `--prefix`, or removing the shadowed install).

#### 4. Sub-Agent Guidance, Platform References, and Self-Documentation (A6, A9, A10)

- **`packages/tbd/docs/shortcuts/standard/delegate-to-subagents.md`:**
  - Add **Antigravity** and **Gemini CLI** subsections alongside **Claude Code** and
    **Codex** (without naming specific model versions—per
    `review-lifecycle-contract.test.ts:720`, concrete model names stay solely in
    `agent-model-tiers.md`):
    - **Antigravity:** Route across direct subagents (`invoke_subagent`,
      `define_subagent` with `EnableWriteTools`/`EnableMCPTools`/`EnableSubagentTools`,
      `manage_subagents`, `send_message`; built-in `self` and read-only `research`),
      scripted Python workflows (`run_workflow` for deterministic fan-out/fan-in under
      `subagents: granted`), and strictly user-initiated `/swarm` (never started
      unprompted). Document abstract model tier selectors (`inherit`, `pro`, `flash`,
      `flash_lite`) vs. `/swarm` catalog model pinning, `Workspace` isolation modes
      (`inherit` for read-only reviewers, `share` for parallel writers sharing
      `$GIT_COMMON_DIR/tbd/`, warning against unsynced bead writes in `branch` isolated
      clones and requiring integration before `kill`), and **reactive wakeup** (never
      poll in a loop; end the turn and wait for wakeup notifications).
    - **Gemini CLI:** Document `.gemini/agents/*.md`, `settings.json` `agents.overrides`
      (`modelConfig.model`, `runConfig.maxTurns`), and built-in subagents.
  - Qualify the universal *On Every Platform* and *Step 5 Wait and Continue* rules so
    they honor both explicit-model/polling harnesses (Claude Code, Codex) and
    tier-selector/reactive-wakeup harnesses (Antigravity).
- **`packages/tbd/docs/guidelines/agent-model-tiers.md`:**
  - Add an Antigravity and Gemini CLI column to `## Suggested Models as of ...` (mapping
    `strong`, `moderate`, `fast` to Gemini 4 Neon / Pro / Flash / Hydrogen examples
    alongside Anthropic and OpenAI).
  - Document in `## Setting a Tier’s Model and Reasoning Level` how Antigravity’s
    `invoke_subagent` / `run_workflow` abstract tiers (`inherit`, `pro`, `flash`,
    `flash_lite`) and lack of a per-spawn reasoning-effort knob map to honest review
    headers, while `/swarm` and `.agents/agents/*.md` support catalog pinning.
- **`packages/tbd/docs/references/agent-platform-integration.md`:** Add **Antigravity
  Guidance** and **Gemini CLI Guidance** sections covering rules, skills, hooks,
  plugins/extensions, and sandboxes alongside Claude Code and Codex.
- **`packages/tbd/docs/shortcuts/system/skill-baseline.md`,
  `packages/tbd/docs/install/`, and `AGENTS.md` block:**
  - Split skill frontmatter generation cleanly: keep
    `allowed-tools: Bash(tbd:*) Read Write` on `.claude/skills/tbd/SKILL.md` (Claude
    Code mirror) while omitting Claude-only `allowed-tools` from portable
    `.agents/skills/tbd/SKILL.md` and `skills/tbd/SKILL.md`.
  - Slim `skill-baseline.md` by moving Linear internal field/map/delimiter details,
    detailed f09 decision mechanics, and proxy-403 troubleshooting to `tbd docs manual`
    and shortcuts, and evaluating moving the 175-line appended shortcut/guideline table
    behind `tbd shortcut --list` / `tbd guidelines --list` while preserving every pinned
    routing contract across `skill-baseline`, `skill-brief`, and `skill-minimal`.
  - Add upfront CLI-only boundary (*never inspect or edit `.tbd/` or `.git/tbd/`
    internals directly*), read-only vs.
    `.git/tbd/` write summary (for sandboxed harnesses), `tbd web --open` daemon
    guidance (matching Antigravity `IsDaemon: true`), and the `which -a tbd` upgrade
    check.
  - Update `AGENTS.md` managed block guidance to avoid double-loading `SKILL.md` and
    `tbd prime` (pointing agents that already loaded the skill to `tbd prime --status`
    or `tbd prime --brief`), and reconcile this repository’s own `AGENTS.md` *“Landing
    the Plane”* section with its policy grants.
- **`packages/tbd/docs/shortcuts/standard/setup-tbd.md` and
  `packages/tbd/docs/guidelines/tbd-sync-troubleshooting.md`:**
  - Add shadowed-install verification (`which -a tbd` vs.
    `npm prefix -g`), `--min-release-age=0` (and workspace `.npmrc` / `NPM_CONFIG_*`
    notes) for user-approved cool-off exceptions, and one explicit sentence confirming
    that an upgrade PR may leave newly added policies unanswered and defer opt-in `f09`
    activation to a separate coordinated PR.
  - Add sandbox-protected `.git/` and Antigravity `branch` vs.
    `share` notes to `tbd-sync-troubleshooting.md`.
- **`packages/tbd/src/cli/commands/status.ts`, `prime.ts`, `setup.ts`, `shortcut.ts`:**
  - Add `Format` (`f08` / `f09`), `Identity` (resolved `tbd whoami` name and harness),
    and a one-line `Policies` summary to `tbd status` (and `tbd status --json`).
  - Add `tbd prime --status` (emits dynamic installation, project status, format,
    identity, and effective policy grants without repeating the skill body).
  - Fix stale help text (`setup.ts:3911`, `shortcut.ts:494-496`), map harnesses in
    `setup --help` `--surfaces`, and restrict the 10-line Getting Started footer to root
    `tbd --help`.

#### 5. First-Class Antigravity and Gemini CLI Surfaces and CLI-Native Hook Adapters (A5)

- **New CLI subcommand group: `tbd hook`** (`packages/tbd/src/cli/commands/hook.ts`):
  - `tbd hook session-start --format=<claude|codex|antigravity|gemini-cli> [--brief]`:
    runs `whoami --ensure-id` (respecting live harness) and renders `prime` wrapped in
    the target harness’s exact stdout contract:
    - `claude` / `codex`: plain text (unchanged).
    - `antigravity`: `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}`.
    - `gemini-cli`: `{"hookSpecificOutput":{"additionalContext":"..."}}` (guaranteed
      pure JSON on stdout; diagnostics only on stderr).
  - `tbd hook closing-check --format=<claude|codex|antigravity|gemini-cli>`: reads hook
    stdin JSON, extracts the command from `toolCall.args.CommandLine` (Antigravity) or
    `tool_input.command` (Claude/Codex/Gemini CLI), runs the shared
    `git-push-detector.ts` parser, and emits the harness-appropriate response:
    - `antigravity` (`Stop` event): checks `continuationActive === true` to avoid loops;
      if a turn pushed without closing/syncing, returns
      `{"decision":"continue","reason":"..."}`, otherwise `{}`. (Used on `Stop` rather
      than `PostToolUse` because Antigravity’s `PostToolUse` `overwriteResult` replaces
      tool output instead of appending.)
    - `gemini-cli` (`AfterTool` on `run_shell_command`): returns
      `{"hookSpecificOutput":{"additionalContext":"..."}}` on `git push`, else `{}`.
    - `claude` / `codex`: existing behavior preserved.
- **New `--surfaces` targets in `setup.ts` and `integration-paths.ts`:**
  - **Main default surfaces (`tbd setup --auto` / `--surfaces=all`):** `portable`,
    `agents-md`, `claude`, `claude-agents`, `codex`, `codex-agents`, and
    **`antigravity`** (making Claude Code, Codex, and Antigravity the three first-class
    default harnesses):
    - **`antigravity`** (default): installs/merges a `"tbd"` entry in
      `.agents/hooks.json` (`SessionStart` and `Stop`) referencing thin local-first
      launcher scripts under `.agents/scripts/` (using relative `./scripts/...`, since
      Antigravity sets hook CWD to the directory containing `hooks.json`). Preserves all
      non-`tbd` top-level hook keys in `.agents/hooks.json`.
  - **Opt-in surfaces (not installed by default `all`; selectable via `--surfaces`):**
    - **`gemini`**: installs/merges `SessionStart`, `PreCompress`, and `AfterTool`
      (`matcher: "run_shell_command"`) hooks into `.gemini/settings.json`, plus ensures
      `context.fileName` includes `AGENTS.md` alongside `GEMINI.md` (preserving existing
      user entries) so stock Gemini CLI reads `AGENTS.md` and policy grants.
    - **`antigravity-agents`** (`.agents/agents/tbd-*.md` with `subagent: true`,
      `mainAgent: false`, inherited/config-driven model—never frozen stale model
      strings) and **`gemini-agents`** (`.gemini/agents/tbd-*.md`), kept opt-in so
      repositories are not cluttered unless requested (see Open Questions).
- **Multi-surface parity in `prime.ts`, `status.ts`, `doctor.ts`, and `uninstall.ts`:**
  - Update `prime.ts:checkHooksInstalled()` to check Claude Code, Codex, Antigravity,
    and Gemini CLI hooks and report which hook surfaces are active.
  - Report Antigravity and Gemini CLI surfaces in `tbd status`, `tbd doctor`, and
    `tbd uninstall` with the same ownership/format guards as Claude and Codex.
  - Bump `AGENT_INTEGRATION_FORMAT` from `f101` to `f102` when managed surface headers
    or generated hook contracts change incompatibly so older `tbd` releases refuse to
    overwrite them.

### API Changes

- **CLI flags and commands (additive, backward-compatible):**
  - `tbd prime --status`: prints dynamic status, format, identity, and policy grants
    without the full skill body.
  - `tbd docs unfork --dry-run`: previews unfork without acquiring a lock or mutating
    files.
  - `tbd hook session-start --format=<harness> [--brief]` and
    `tbd hook closing-check --format=<harness>`: CLI-native hook adapters.
  - `tbd setup --surfaces` promotes `antigravity` into the default surface set alongside
    `portable`, `agents-md`, `claude`, `claude-agents`, `codex`, and `codex-agents`, and
    adds opt-in `gemini` (plus optional `antigravity-agents`, `gemini-agents`).
- **JSON output additions (additive fields only; no breaking removals):**
  - `tbd status --json`: adds `format`, `identity`, `policies_summary`, and
    `integrations.antigravity_hooks` / `integrations.gemini_hooks`.
  - `tbd docs status --json`: adds `conflictFlagPending: boolean` per forked row.
  - `tbd docs update --json`: adds `clearedConflicts: string[]`.
  - `tbd whoami --json`: reports `harness: 'antigravity'` when detected and optional
    `conversation_id` provenance.

## Implementation Plan

### Phase 1: Runtime Unblock, Dry-Run Safety, Fork Conflict Clarity, and Upgrade Ergonomics

Addresses Findings **A1, A2, A3, A4, A7, A8**, plus `docs unfork --dry-run` from
**A10**. Standalone patch-release candidate with zero changes to Claude/Codex surface
layouts.

- [ ] Add `isInteractiveTerminal()` in `packages/tbd/src/cli/lib/context.ts` and wire
  into `shouldColorize()`, `shouldUseInteractiveOutput()`, `paginateOutput()`,
  `OutputManager.spinner()`, and `shortcut.ts`. Add `PAGER=cat`/`""` short-circuit and
  `try/catch` fallback around `spawn()` in `output.ts`.
- [ ] Make `DocsUpdateHandler` (`docs-fork.ts:510`) and `DocsUnforkHandler` lock-free
  under `--dry-run`, and emit explicit conflict-flag clearing in `docs update` plus
  `conflictFlagPending` status in `fork-manifest.ts` / `docs status` /
  `fork-update.ts:316`.
- [ ] Add sandbox-aware `EPERM` diagnostics for `$GIT_COMMON_DIR/tbd` in `doctor.ts` and
  lock error paths (`common-dir-layout.ts`).
- [ ] Fix `detectHarness()`, `detectModel()`, and cross-harness session resolution in
  `packages/tbd/src/lib/agent-identity.ts` (add `antigravity`, remove `GEMINI_API_KEY`,
  add `GEMINI_MODEL`, ignore stale mismatched `state.yml` harness, support
  `ANTIGRAVITY_CONVERSATION_ID`).
- [ ] Emit concise per-phase progress and elapsed timing lines in `sync.ts` (docs,
  issues, integrations) in non-quiet text mode.
- [ ] Extend `npm-global-bin.ts` and `doctor.ts` to warn on shadowed `tbd` executables
  ahead of `npm prefix -g` on `PATH`.
- [ ] Update `setup-tbd.md` and `skill-baseline.md` with shadowed-install checks,
  `--min-release-age=0` cool-off exception notes, and upgrade-PR deferral guidance.

### Phase 2: Multi-Harness Sub-Agent Guidance, Platform Docs, and Self-Documentation

Addresses Findings **A6, A9**, and remaining **A10**. Documentation, skill structure,
and CLI orientation pass while keeping all Claude Code and Codex contracts green.

- [ ] Update `delegate-to-subagents.md` with **Antigravity** and **Gemini CLI** sections
  (3-layer stack, `Workspace` `inherit`/`share`/`branch` bead rules, reactive wakeup vs.
  polling, `send_message`, user-only `/swarm`) while preserving Claude Code and Codex
  sections verbatim where valid.
- [ ] Update `agent-model-tiers.md` with Google/Gemini/Neon suggestions in the single
  dated section and explain abstract tier selectors vs.
  `/swarm` catalog pinning.
- [ ] Update `agent-platform-integration.md` (add Antigravity and Gemini CLI guidance)
  and `tbd-sync-troubleshooting.md` (add sandbox `.git/` and workspace modes).
- [ ] Separate Claude-only `allowed-tools` from the portable skill header so
  `.claude/skills/tbd/SKILL.md` keeps `allowed-tools` while
  `.agents/skills/tbd/SKILL.md` and `skills/tbd/SKILL.md` remain portable; slim
  `skill-baseline.md` without breaking any pinned routing contract; add upfront CLI-only
  boundary and update `AGENTS.md` managed block to avoid double-loading.
- [ ] Add `Format`, `Identity`, and `Policies` summary to `tbd status`, add
  `tbd prime --status`, clean up stale help text (`setup.ts`, `shortcut.ts`, subcommand
  footer), and reconcile this repo’s own `AGENTS.md` *“Landing the Plane”* section.

### Phase 3: First-Class Antigravity Default Surface, Opt-In Gemini CLI Surface, and Hook Adapters

Addresses Finding **A5**. Promotes Antigravity to a main default surface alongside
Claude Code and Codex, adds opt-in Gemini CLI support, and introduces CLI-native hook
adapters with full parity across setup, status, doctor, prime, and uninstall.

- [ ] Implement `tbd hook session-start` and `tbd hook closing-check` commands with
  `--format=claude|codex|antigravity|gemini-cli`, reusing `git-push-detector.ts` and
  strict JSON stdout envelopes for Antigravity and Gemini CLI.
- [ ] Add `antigravity` (`.agents/hooks.json` and `.agents/scripts/` thin local-first
  launchers that prefer installed `tbd hook` and preserve the 14-day cool-off fallback
  contract) to the default surface set, and add opt-in `gemini` (`.gemini/settings.json`
  hooks and `context.fileName` merge) in `integration-paths.ts` and `setup.ts` (bumping
  `AGENT_INTEGRATION_FORMAT` to `f102` and updating `docs/tbd-format-versioning.md` if
  managed markers or headers change).
- [ ] Update `README.md`, `tbd setup --help`, `prime.ts:checkHooksInstalled()`,
  `status.ts`, `doctor.ts`, and `uninstall.ts` to present Claude Code, Codex, and
  Antigravity as the primary supported harnesses and detect, validate, and cleanly
  remove all installed surfaces without regressing any existing Claude Code or Codex
  hook wiring test.
- [ ] Add optional `antigravity-agents` / `gemini-agents` surfaces (or finalize based on
  Open Question 1) and document an Antigravity plugin bundle layout (`plugin.json`, root
  `hooks.json`, `skills/`, and `rules/`).

## Testing Strategy

- **Unit and contract tests (Vitest):**
  - `packages/tbd/tests/output.test.ts`: PTY with `TERM=dumb`, `PAGER=cat`,
    `ANTIGRAVITY_AGENT`, and synchronous `spawn` `EPERM` fallback for `paginateOutput()`
    and `spinner()`.
  - `packages/tbd/tests/agent-identity.test.ts`: Antigravity detection, `GEMINI_API_KEY`
    non-detection, `GEMINI_MODEL`, cross-harness `state.yml` mismatch handling, and
    `ANTIGRAVITY_CONVERSATION_ID` disambiguation.
  - `packages/tbd/tests/doc-fork.test.ts`, `fork-manifest.test.ts`,
    `fork-update.test.ts`, and `setup-dry-run-state.test.ts`: lock-free
    `docs update --dry-run` and `docs unfork --dry-run` (verifying `$GIT_COMMON_DIR/tbd`
    is byte-untouched), `conflictFlagPending` state in `docs status`, and explicit
    conflict-flag clearing output in `docs update`.
  - `packages/tbd/tests/sync-summary.test.ts` and `sync-dry-run.test.ts`: per-phase
    timing output in text mode, silent in `--quiet` and `--json`.
  - `packages/tbd/tests/review-lifecycle-contract.test.ts`,
    `policy-grants-docs.test.ts`, and `integration-files.test.ts`: verify every pinned
    routing phrase, single-location model-name rule, portable vs.
    Claude `allowed-tools` split, and `skills/tbd/SKILL.md` drift check.
  - `packages/tbd/tests/hook-scripts.test.ts`, `setup-hooks.test.ts`,
    `setup-hook-wiring.test.ts`, `setup-flows.test.ts`, and `setup-tier-agents.test.ts`:
    verify zero regressions for Claude Code and Codex alongside new JSON contract tests
    for `tbd hook` (Antigravity `SessionStart`/`Stop` with `continuationActive`, Gemini
    CLI `SessionStart`/`PreCompress`/`AfterTool` pure-JSON stdout) and
    `.agents/hooks.json` / `.gemini/settings.json` non-destructive merge and uninstall.
- **Tryscript and golden tests:** Update `golden-output.test.ts` and
  `cli-docs-fork.tryscript.md` / `cli-docs-update.tryscript.md` for new status and
  conflict-clear messages.
- **Live harness verification:** Run the built CLI (`node packages/tbd/dist/bin.mjs`)
  inside Antigravity’s default Seatbelt sandbox to verify `tbd prime`, `tbd guidelines`,
  `tbd docs update --dry-run`, `tbd whoami`, `tbd status`, and `tbd doctor`, plus
  end-to-end smoke checks of `.agents/hooks.json` in Antigravity and existing Claude
  Code / Codex hook suites.

## Rollout Plan

1. Ship **Phase 1** as a patch release (for example, `v0.13.1`) once CI and
   `pnpm qa:upgrade-package` pass—immediately unblocking Antigravity users and fixing
   the upgrade/fork/sync field-report bugs with zero surface churn.
2. Ship **Phase 2** in the next patch or minor release alongside refreshed bundled docs
   and updated `tbd setup --auto` skill output.
3. Ship **Phase 3** as a minor release (new `tbd hook` command and new `--surfaces`
   targets), bumping `AGENT_INTEGRATION_FORMAT` only if generated markers change, and
   validating the packed tarball in a fresh downstream repository per
   `docs/development.md` before release.

## Open Questions

1. **Custom tier agent files for Antigravity and Gemini CLI:** Because Antigravity’s
   `invoke_subagent` already uses abstract tiers (`inherit`, `pro`, `flash`,
   `flash_lite`) without reasoning-effort knobs, do we want generated
   `.agents/agents/tbd-*.md` files at all (opt-in via `--surfaces=antigravity-agents`),
   or is brief-based delegation with built-in `self`/`research` plus `define_subagent`
   cleaner?
2. **Shortcut/guideline catalog in `.agents/skills/tbd/SKILL.md`:** Should Phase 2 drop
   the ~175-line appended directory from `.agents/skills/tbd/SKILL.md` (relying on
   `tbd shortcut --list` / `tbd guidelines --list` and the Request → Action table) to
   maximize relevance density, or keep a compact grouped index?
3. **Antigravity plugin distribution:** Should `tbd` ship a checked-in
   `.agents/plugins/tbd/` (or repo-root `plugin.json`) bundle alongside `skills/tbd/`
   for one-click `agy plugin install`, or keep `.agents/skills/tbd/` and
   `.agents/hooks.json` as the primary project-local surface first?

## References

- Review source:
  [review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md](../../reviews/review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md)
- Related active specs:
  - [plan-2026-05-24-multi-agent-skills-hooks-setup.md](plan-2026-05-24-multi-agent-skills-hooks-setup.md)
  - [plan-2026-06-13-agent-cli-ergonomics.md](plan-2026-06-13-agent-cli-ergonomics.md)
  - [plan-2026-08-18-actor-axis-and-identity.md](plan-2026-08-18-actor-axis-and-identity.md)
  - [plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md](plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md)
- Project contracts and guidelines:
  - `docs/development.md` (review, policy, and web doc-contract tests)
  - `docs/tbd-format-versioning.md` (`f08`/`f09` repo format vs.
    `f101` integration format)
  - `packages/tbd/docs/guidelines/cli-agent-skill-patterns.md`
  - `packages/tbd/docs/guidelines/agent-model-tiers.md`
  - `packages/tbd/docs/shortcuts/standard/delegate-to-subagents.md`

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
