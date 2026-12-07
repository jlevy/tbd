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
(Findings A1–A11), while preserving full backward compatibility and existing workflows
for **Claude Code** and **Codex**.

## Goals

- Eliminate every live crash, log-flood, and dry-run data-loss defect in PTY-backed and
  sandboxed agent terminals (`paginateOutput()` `spawn EPERM`, `spinner()` frame spam,
  `tbd docs update --dry-run` lock acquisition, and `tbd docs unfork --dry-run` dropping
  global `--dry-run` and deleting customized local edits).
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
identified eleven verified issues (A1–A11) across three themes:

1. **Runtime and upgrade friction (A1–A4, A7–A8, A11):** PTY terminals with `TERM=dumb`
   and `PAGER=cat` crash `paginateOutput()` with `Error: spawn EPERM` and flood logs
   with 80 ms spinner frames; Seatbelt-protected `.git/` blocks writes and breaks
   `tbd docs update --dry-run`; `tbd docs unfork --dry-run` drops global `--dry-run` and
   deletes customized local edits; `.tbd/state.yml` lets Antigravity impersonate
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
   (`.agents/hooks.json`, `run_command`, camelCase stdin on tool events, JSON
   `injectSteps` on `SessionStart`, passive `PostToolUse` observer, and `Stop`
   `decision: "continue"`) and Gemini CLI (`.gemini/settings.json`, `SessionStart` and
   `AfterTool` on `run_shell_command`, pure JSON `additionalContext`, `GEMINI.md`
   default) have incompatible hook schemas that current `.claude/` and `.codex/` bash
   scripts cannot serve, and `tbd prime` checks only `.claude/settings.json` for
   installed hooks.

## Design

### Approach

Keep all Claude Code and Codex behavior intact and additive-only while introducing
shared, harness-neutral primitives underneath:

1. **One terminal-capability gate (`isInteractiveTerminal`)** replaces scattered `isTTY`
   checks across colors, pagination, and spinners, ensuring humans in interactive
   terminals keep rich output while PTY-backed and piped agents always get clean plain
   text.
2. **Strict dry-run preview invariants** ensure the named preview commands
   (`docs fork --dry-run`, `docs update --dry-run`, `docs unfork --dry-run`,
   `sync --dry-run`, and `sync --status`) neither mutate repository files nor touch
   `$GIT_COMMON_DIR/tbd/locks/`. Steady-state reads remain lock-free, while auto-repair
   on fresh or damaged checkouts (`data-context.ts:335-359`) and `tbd doctor`’s
   intentional shared-lock writability probe (`doctor.ts:2876-2886`) remain explicit and
   clearly documented alongside sandbox-aware `EPERM` diagnostics.
3. **Live-harness-aware identity resolution** adds Antigravity detection, fixes the
   `GEMINI_API_KEY` false positive, prevents stale `.tbd/state.yml` entries from
   impersonating another harness, and guarantees distinct resolved `identity.name`
   values across concurrent Antigravity conversations.
4. **Slim, contract-preserving orientation docs** tighten `.agents/skills/tbd/SKILL.md`
   and add `tbd prime --status` plus richer `tbd status` while honoring every existing
   pinned assertion in `integration-files.test.ts`, `review-lifecycle-contract.test.ts`,
   and `policy-grants-docs.test.ts` (including keeping dated model names strictly inside
   the single dated section of `agent-model-tiers.md`) and splitting per-surface skill
   rendering and `doctor` checks in lockstep.
5. **CLI-native hook adapters (`tbd hook`) with capability checks** avoid cloning
   400-line bash scripts across four harnesses.
   Existing `.claude/` and `.codex/` shell scripts stay supported and keep their
   local-first `npx` fallback; new `antigravity` and `gemini` surfaces invoke thin
   launchers that verify `tbd hook` availability (rather than format readability alone)
   and emit safe JSON no-ops with actionable stderr when no eligible CLI is available.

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

#### 2. Lock-Free Dry-Run Previews, Data-Loss Fix, Sandbox Diagnostics, and Fork Conflict Clarity (A2, A4, A11)

- **`packages/tbd/src/cli/commands/docs-fork.ts`:**
  - In `DocsUpdateHandler.run()`: bypass `withForkManifestLock()` when `options.dryRun`
    is true (matching `DocsForkHandler`), reading the manifest read-only.
  - In `DocsUnforkHandler` (**High data-loss fix, A11**): wire both global
    (`tbd --dry-run docs unfork`) and subcommand (`tbd docs unfork --dry-run`) flag
    placements (`docs-fork.ts:833-841`), and return before acquiring
    `withForkManifestLock()` or calling `unforkDoc()` so `--force` and `--all` previews
    leave customized fork files, `.tbd/doc-forks/base/` snapshots, `forks.yml`,
    `docs/tbd/README.md`, and `.git/tbd/locks/` completely untouched.
  - When `DocsUpdateHandler` clears a stale `conflicted: true` flag on disk after
    markers are resolved, record the doc in a `clearedConflicts` list (included in both
    text output—`Cleared conflict state for <name>`—and `--json`) instead of printing
    `All forked docs are up to date.`
- **`packages/tbd/src/file/fork-manifest.ts` and
  `packages/tbd/src/file/fork-update.ts`:**
  - Add a `conflictFlagPending: boolean` modifier on `ForkStatus` computed only when the
    fork file exists and is readable:
    `Boolean(input.forkFileExists && input.conflictedFlag && !input.markersPresent)`.
    Preserve the computed `state` (`forked`, `customized`, `orphaned`, etc.)
    and `stale` modifier untouched; never assume a resolved fork is always `customized`
    (resolving to upstream content yields `forked`, and a missing file yields `missing`
    with `conflictFlagPending: false`).
  - In `tbd docs status` (`docs-fork.ts:423-455`), keep JSON `state` set to the existing
    unmodified display label (`r.label`) and emit `conflictFlagPending` as an additive
    boolean field; decorate **text output only** (for example,
    `<label> (conflict flag pending; run 'tbd docs update')`) whenever
    `conflictFlagPending` is true.
  - Update `fork-update.ts:316` message to:
    `wrote merged content with conflict markers; resolve them, then run 'tbd docs update' to clear conflict state`.
- **`packages/tbd/src/cli/commands/doctor.ts` and
  `packages/tbd/src/file/common-dir-layout.ts`:**
  - Preserve `tbd doctor`’s intentional shared-lock writability probe
    (`doctor.ts:2876-2886`) and document that auto-repair on fresh or damaged checkouts
    (`data-context.ts:335-359`) may lock even on read paths.
  - When `mkdir` on `$GIT_COMMON_DIR/tbd/locks/...` fails with `EPERM`, check whether
    the workspace root is writable (or `ANTIGRAVITY_AGENT` is set).
    If so, report a diagnostic listing agent sandboxing protecting `.git/` as one likely
    cause (alongside filesystem permissions/ACLs), noting that steady-state read-only
    commands continue to work while bead writes and syncs require elevated execution or
    a `.git/tbd/` allowlist.

#### 3. Harness Detection, Identity Isolation, and Shadowed-Binary Diagnostics (A3, A8)

- **`packages/tbd/src/lib/agent-identity.ts` and
  `packages/tbd/src/cli/commands/start.ts`:**
  - Add Antigravity detection ahead of fallback:
    `if (env.ANTIGRAVITY_AGENT || env.ANTIGRAVITY_CONVERSATION_ID) return 'antigravity';`
  - Change Gemini CLI detection to `if (env.GEMINI_CLI) return 'gemini-cli';` (removing
    `env.GEMINI_API_KEY`).
  - Add `env.GEMINI_MODEL` to `detectModel()`.
  - Because `tbd start` (`start.ts:113-126`) compares only `identity.name`, automatic
    per-conversation isolation requires **distinct resolved `identity.name` values**:
    - When `ANTIGRAVITY_CONVERSATION_ID` is set and neither `--as` nor `TBD_AGENT` is
      provided, derive a deterministic conversation-scoped acting name (for example,
      `antigravity-<8hex>@<host>` from the normalized conversation ID) and bypass
      `.tbd/state.yml`’s shared `agent_name` so interleaved Antigravity conversations
      never collide or see “already yours” on another conversation’s bead.
    - When no conversation ID is present and `resolveAgentIdentity()` consults cached
      `.tbd/state.yml` `session.agent_name`, ignore the cached session name (and
      `agent_id`) whenever `detectHarness()` returns a concrete harness
      (`!== 'unknown'`) whose prefix disagrees with the cached name’s `<harness>@`
      prefix.
    - Update `tbd whoami --ensure-id` (`start.ts:41-54`) so it never reuses or
      overwrites a cached `agent_id`/`agent_name` belonging to a different harness or
      conversation: for conversation-scoped sessions (`ANTIGRAVITY_CONVERSATION_ID`),
      derive identity directly from the conversation without mutating the shared
      `.tbd/state.yml` slot (or key per-conversation state cleanly), while preserving
      idempotent re-entry within the same conversation and preserving `--as` /
      `TBD_AGENT` overrides at highest priority.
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
      (`inherit` for read-only reviewers; for `share` and `branch`, verify actual
      topology by comparing canonical
      `git rev-parse --path-format=absolute --git-common-dir` on parent and subagent,
      follow `coordinate-collaborators.md:17-31` for shared common-dir vs.
      separate clone, and always integrate work before `kill`), and **reactive wakeup**
      (never poll in a loop; end the turn and wait for wakeup notifications).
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
  `packages/tbd/docs/install/`, `packages/tbd/src/cli/commands/doctor.ts`, and
  `AGENTS.md` block:**
  - Split skill frontmatter generation and verification together in Phase 2: render
    per-surface payloads (`buildSkillPayload` for `claude` with
    `allowed-tools: Bash(tbd:*) Read Write` vs.
    `portable` and `skills/tbd/SKILL.md` without Claude-only `allowed-tools`), update
    `doctor.ts:2418-2429` to compare each surface against its own expected payload, and
    update `setup-flows.test.ts:180-202` and `integration-files.test.ts:456-463` to
    assert equal bodies, the exact intended frontmatter difference, and a clean
    `tbd doctor` pass after repeated setup.
  - Slim `skill-baseline.md` by moving Linear internal field/map/delimiter details,
    detailed f09 decision mechanics, and proxy-403 troubleshooting to `tbd docs manual`
    and shortcuts, and evaluating moving the 175-line appended shortcut/guideline table
    behind `tbd shortcut --list` / `tbd guidelines --list` while preserving every pinned
    routing contract across `skill-baseline`, `skill-brief`, and `skill-minimal`.
  - Add an upfront storage-boundary rule distinguishing **internal bead storage, cache,
    and machine state** (`.git/tbd/`, `.tbd/state.yml`, `.tbd/docs/`,
    `.tbd/doc-forks/base/`—operate strictly through the `tbd` CLI) from **documented
    tracked configuration, generated diffs, and recovery work** (such as
    `.tbd/config.yml` when `tbd shortcut setup-linear` directs editing it, or committing
    `.tbd/workspaces/outbox/`). Also add a read-only vs.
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
    `npm prefix -g`), package-scoped user-approved cool-off exception guidance (check
    effective user, global, and `NPM_CONFIG_MIN_RELEASE_AGE` / `NPM_CONFIG_BEFORE`
    settings; preserve the cutoff and `--ignore-scripts`; use an exact approved version
    with `--min-release-age-exclude=get-tbd` on npm 11.17+ and follow
    `supply-chain-hardening.md:229-246` on older npm—never blindly disabling the gate
    for transitive dependencies), and one explicit sentence confirming that an upgrade
    PR may leave newly added policies unanswered and defer opt-in `f09` activation to a
    separate coordinated PR.
  - Add sandbox-protected `.git/` and Antigravity `branch` vs.
    `share` `--git-common-dir` verification notes to `tbd-sync-troubleshooting.md`.
- **`packages/tbd/src/cli/commands/status.ts`, `prime.ts`, `setup.ts`, `shortcut.ts`:**
  - Add **effective** `Format` resolved via `readEffectiveFormat()` (matching
    `config.ts:245-253` / `tbd config get tbd_format --effective`), labeling the
    checkout config stamp separately whenever it differs (for example,
    `Format: f09 (checkout config: f08)`), plus `Identity` (resolved `tbd whoami` name
    and harness) and a one-line `Policies` summary to `tbd status` (and
    `tbd status --json`).
  - Add `tbd prime --status` (emits dynamic installation, project status, effective
    format, identity, and effective policy grants without repeating the skill body).
  - Fix stale help text (`setup.ts:3911`, `shortcut.ts:494-496`), map harnesses in
    `setup --help` `--surfaces`, and restrict the 10-line Getting Started footer to root
    `tbd --help`.

#### 5. First-Class Antigravity and Gemini CLI Surfaces and CLI-Native Hook Adapters (A5)

- **New CLI subcommand group: `tbd hook`** (`packages/tbd/src/cli/commands/hook.ts`):
  - `tbd hook session-start --format=<claude|codex|antigravity|gemini-cli> [--brief]`:
    runs `whoami --ensure-id` (respecting live harness and conversation isolation) and
    renders `prime` wrapped in the target harness’s exact stdout contract:
    - `claude` / `codex`: plain text (unchanged).
    - `antigravity`: `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}`.
    - `gemini-cli`: `{"hookSpecificOutput":{"additionalContext":"..."}}` (guaranteed
      pure JSON on stdout; diagnostics only on stderr).
  - `tbd hook post-tool --format=antigravity`: passive `PostToolUse` observer for
    Antigravity `run_command`. Reads camelCase stdin (`toolCall.name`,
    `toolCall.args.CommandLine`, `conversationId`), runs `git-push-detector.ts`, records
    per-conversation/turn pending closing-reminder state under machine-local
    `$GIT_COMMON_DIR/tbd/` (or session temp state when `.git/` is read-only in sandbox)
    when `git push` runs, clears that pending state when `tbd sync` succeeds, and always
    returns `{}` so tool output is never overwritten.
  - `tbd hook closing-check --format=<claude|codex|antigravity|gemini-cli>`:
    - `antigravity` (`Stop` event): reads `conversationId`, `terminationReason`, and
      `continuationActive` (remembering `Stop` carries no `toolCall`). Returns `{}` on
      `continuationActive === true`, `terminationReason === 'USER_CANCELED'`, or when no
      pending push exists for that conversation; otherwise clears/marks the pending
      state and emits `{"decision":"continue","reason":"..."}` once.
    - `gemini-cli` (`AfterTool` on `run_shell_command`): extracts `tool_input.command`,
      runs `git-push-detector.ts`, and returns
      `{"hookSpecificOutput":{"additionalContext":"..."}}` on `git push`, else `{}`.
    - `claude` / `codex`: existing behavior preserved.
- **Launcher capability and mixed-version compatibility contract (B3):**
  - Checking `tbd_format` readability alone (`setup.ts:599-608`, `config.ts:130-164`)
    does **not** guarantee `tbd hook` exists: a teammate on `v0.13.0` (or a checkout
    pinning `tbd_fallback_version: 0.11.0`) can read `f08`/`f09` yet lacks `tbd hook`.
  - Generated `.agents/scripts/` and `.gemini/` launchers must check hook capability
    (minimum version `tbd_version_at_least` or `tbd hook --help`) for both the local CLI
    and the configured fallback pin.
    When no eligible version is available (including during the 14-day supply-chain
    cool-off window), the launcher must emit a valid harness JSON no-op (`{}`) on stdout
    and print an actionable upgrade message to stderr, exiting 0 so sessions never fail
    on invalid JSON.
  - Promoting `antigravity` into default `--surfaces=all` is **gated** on passing
    mixed-version tests simulating `v0.11.0`/`v0.13.0` local CLIs and the 14-day
    cool-off window.
- **New `--surfaces` targets in `setup.ts` and `integration-paths.ts`:**
  - **Main default surfaces (`tbd setup --auto` / `--surfaces=all`, once launcher proof
    passes):** `portable`, `agents-md`, `claude`, `claude-agents`, `codex`,
    `codex-agents`, and **`antigravity`** (making Claude Code, Codex, and Antigravity
    the three first-class default harnesses):
    - **`antigravity`** (default): installs/merges a `"tbd"` entry in
      `.agents/hooks.json` (`SessionStart`, passive `PostToolUse` on `run_command`, and
      `Stop`) referencing thin local-first launcher scripts under `.agents/scripts/`
      (using relative `./scripts/...`, since Antigravity sets hook CWD to the directory
      containing `hooks.json`). Preserves all non-`tbd` top-level hook keys in
      `.agents/hooks.json`.
  - **Opt-in surfaces (not installed by default `all`; selectable via `--surfaces`):**
    - **`gemini`**: installs/merges `SessionStart` and `AfterTool`
      (`matcher: "run_shell_command"`) hooks into `.gemini/settings.json` (omitting
      `PreCompress`, which is asynchronous and advisory in Gemini CLI and cannot restore
      model context), plus ensures `context.fileName` includes `AGENTS.md` alongside
      `GEMINI.md` (handling both string and array forms and preserving existing user
      entries). Document `--surfaces=portable,agents-md,gemini` for fresh repos when the
      managed `AGENTS.md` policy block is expected (`setup.ts:3124-3143` installs
      `agents-md` independently).
    - **`antigravity-agents`** (`.agents/agents/tbd-*.md` with `subagent: true`,
      `mainAgent: false`, inherited/config-driven model—never frozen stale model
      strings) and **`gemini-agents`** (`.gemini/agents/tbd-*.md`), kept opt-in so
      repositories are not cluttered unless requested (see Open Questions).
- **Multi-surface parity and shared-settings ownership rules in `prime.ts`, `status.ts`,
  `doctor.ts`, and `uninstall.ts`:**
  - Update `prime.ts:checkHooksInstalled()` to check Claude Code, Codex, Antigravity,
    and Gemini CLI hooks and report which hook surfaces are active.
  - Define an explicit ownership rule for `uninstall.ts` (which at
    `uninstall.ts:131-136` today leaves skills, hooks, and `AGENTS.md` in place and
    removes only marker-owned tier agent files):
    - Generated launcher scripts (`.agents/scripts/tbd-*.sh`) carry the
      `DO NOT EDIT: Generated by tbd setup` marker and are removable only when
      unmodified/owned.
    - Inside shared settings files (`.agents/hooks.json`, `.gemini/settings.json`),
      `uninstall` removes only provably `tbd`-owned entries (exact generated hook
      entries matching `tbd`’s managed launcher commands or explicit ownership marker)
      and **preserves** any pre-existing, ambiguous, or user-modified hook entries and
      any `context.fileName` entries (string or array) unless unambiguously recorded as
      `tbd`-added—reporting skipped user-owned items clearly without aborting uninstall.
  - Bump `AGENT_INTEGRATION_FORMAT` from `f101` to `f102` when managed surface headers
    or generated hook contracts change incompatibly so older `tbd` releases refuse to
    overwrite them.

### API Changes

- **CLI flags and commands (additive, backward-compatible):**
  - `tbd prime --status`: prints dynamic status, effective format, identity, and policy
    grants without the full skill body.
  - `tbd docs unfork --dry-run` (and `tbd --dry-run docs unfork`): previews unfork
    without acquiring a lock or mutating files.
  - `tbd hook session-start --format=<harness> [--brief]`,
    `tbd hook post-tool --format=antigravity`, and
    `tbd hook closing-check --format=<harness>`: CLI-native hook adapters.
  - `tbd setup --surfaces` promotes `antigravity` into the default surface set alongside
    `portable`, `agents-md`, `claude`, `claude-agents`, `codex`, and `codex-agents`
    (gated on the mixed-version launcher proof), and adds opt-in `gemini` (plus optional
    `antigravity-agents`, `gemini-agents`).
- **JSON output additions (additive fields only; no breaking removals):**
  - `tbd status --json`: adds `format` (effective), optional `checkout_format` when
    different, `identity`, `policies_summary`, and `integrations.antigravity_hooks` /
    `integrations.gemini_hooks`.
  - `tbd docs status --json`: preserves existing `state` values untouched and adds
    `conflictFlagPending: boolean` per forked row.
  - `tbd docs update --json`: adds `clearedConflicts: string[]`.
  - `tbd whoami --json`: reports `harness: 'antigravity'` and conversation-scoped
    resolved `name` (`antigravity-<8hex>@<host>`) when `ANTIGRAVITY_CONVERSATION_ID` is
    active.

## Implementation Plan

### Phase 1: Runtime Unblock, Dry-Run Data-Loss Fix, Fork Conflict Clarity, and Upgrade Ergonomics

Addresses Findings **A1, A2, A3, A4, A7, A8, A11**. Standalone patch-release candidate
with zero changes to Claude/Codex surface layouts.

- [ ] Add `isInteractiveTerminal()` in `packages/tbd/src/cli/lib/context.ts` and wire
  into `shouldColorize()`, `shouldUseInteractiveOutput()`, `paginateOutput()`,
  `OutputManager.spinner()`, and `shortcut.ts`. Add `PAGER=cat`/`""` short-circuit and
  `try/catch` fallback around `spawn()` in `output.ts`.
- [ ] Fix **A11 (High data-loss bug)** by wiring both global and subcommand `--dry-run`
  placements into `DocsUnforkHandler` (lock-free, no deletes under `--force` or
  `--all`), make `DocsUpdateHandler` (`docs-fork.ts:510`) lock-free under `--dry-run`,
  and emit explicit conflict-flag clearing in `docs update` plus additive
  `conflictFlagPending` (requiring an existing readable file and preserving JSON
  `state`) in `fork-manifest.ts` / `docs status` / `fork-update.ts:316`.
- [ ] Add sandbox-aware `EPERM` diagnostics for `$GIT_COMMON_DIR/tbd` in `doctor.ts`
  (preserving `doctor`’s intentional lock probe) and lock error paths
  (`common-dir-layout.ts`), framing sandboxing as one possible cause alongside OS
  permissions.
- [ ] Fix `detectHarness()`, `detectModel()`, `resolveAgentIdentity()`, and
  `whoami --ensure-id` (`agent-identity.ts`, `start.ts:41-54`): add `antigravity`,
  remove `GEMINI_API_KEY`, add `GEMINI_MODEL`, ignore stale mismatched `state.yml`
  harness, and derive distinct resolved `identity.name` (`antigravity-<8hex>@<host>`)
  from `ANTIGRAVITY_CONVERSATION_ID` without polluting shared `state.yml`.
- [ ] Emit concise per-phase progress and elapsed timing lines in `sync.ts` (docs,
  issues, integrations) in non-quiet text mode.
- [ ] Extend `npm-global-bin.ts` and `doctor.ts` to warn on shadowed `tbd` executables
  ahead of `npm prefix -g` on `PATH`.
- [ ] Update `setup-tbd.md` and `skill-baseline.md` with shadowed-install checks,
  package-scoped cool-off exception rules (`NPM_CONFIG_MIN_RELEASE_AGE`,
  `--min-release-age-exclude=get-tbd` on npm 11.17+, `supply-chain-hardening.md:229-246`
  on older npm), and upgrade-PR deferral guidance.

### Phase 2: Multi-Harness Sub-Agent Guidance, Platform Docs, and Self-Documentation

Addresses Findings **A6, A9**, and **A10**. Documentation, skill structure, and CLI
orientation pass while keeping all Claude Code and Codex contracts green.

- [ ] Update `delegate-to-subagents.md` with **Antigravity** and **Gemini CLI** sections
  (3-layer stack, `Workspace` `--git-common-dir` topology verification and
  `coordinate-collaborators.md` alignment, reactive wakeup vs.
  polling, `send_message`, user-only `/swarm`) while preserving Claude Code and Codex
  sections verbatim where valid.
- [ ] Update `agent-model-tiers.md` with Google/Gemini/Neon suggestions in the single
  dated section and explain abstract tier selectors vs.
  `/swarm` catalog pinning.
- [ ] Update `agent-platform-integration.md` (add Antigravity and Gemini CLI guidance)
  and `tbd-sync-troubleshooting.md` (add sandbox `.git/` and workspace topology checks).
- [ ] Split skill frontmatter generation and verification together: render per-surface
  payloads (keeping `allowed-tools` only on `.claude/skills/tbd/SKILL.md`), update
  `doctor.ts:2418-2429` for per-surface checks, and update `setup-flows.test.ts:180-202`
  and `integration-files.test.ts:456-463`; slim `skill-baseline.md` without breaking any
  pinned routing contract; add scoped internal-storage boundary rule (preserving
  documented `.tbd/config.yml` edits such as `setup-linear.md:89-100`) and update
  `AGENTS.md` managed block to avoid double-loading.
- [ ] Add effective `Format` (via `readEffectiveFormat()`, labeling checkout stamp when
  different), `Identity`, and `Policies` summary to `tbd status`, add
  `tbd prime --status`, clean up stale help text (`setup.ts`, `shortcut.ts`, subcommand
  footer), and reconcile this repo’s own `AGENTS.md` *“Landing the Plane”* section.

### Phase 3: First-Class Antigravity Default Surface, Opt-In Gemini CLI Surface, and Hook Adapters

Addresses Finding **A5**. Promotes Antigravity to a main default surface alongside
Claude Code and Codex (gated on mixed-version launcher proof), adds opt-in Gemini CLI
support, and introduces CLI-native hook adapters with explicit shared-settings ownership
rules.

- [ ] Implement `tbd hook session-start`, `tbd hook post-tool` (passive Antigravity
  `run_command` observer returning `{}` and tracking per-conversation/turn pending push
  state cleared on `tbd sync`), and `tbd hook closing-check` (`Stop` handler for
  Antigravity checking `continuationActive`, `terminationReason`, and pending state;
  `AfterTool` handler for Gemini CLI), reusing `git-push-detector.ts` and strict JSON
  stdout envelopes.
- [ ] Build capability/minimum-version checks and safe JSON no-op fallbacks (`{}` on
  stdout, actionable stderr) in `.agents/scripts/` and `.gemini/` launchers for both
  local and `tbd_fallback_version` paths, and prove mixed-version behavior (including
  v0.11.0/v0.13.0 and the 14-day cool-off window) before enabling `antigravity` in
  default `--surfaces=all`.
- [ ] Add `antigravity` (`.agents/hooks.json` with `SessionStart`, `PostToolUse`, and
  `Stop`) to default surfaces and add opt-in `gemini` (`.gemini/settings.json`
  `SessionStart` and `AfterTool` hooks—no `PreCompress`—plus `context.fileName` merge
  supporting string and array forms; document `--surfaces=portable,agents-md,gemini` for
  fresh repos) in `integration-paths.ts` and `setup.ts` (bumping
  `AGENT_INTEGRATION_FORMAT` to `f102` and updating `docs/tbd-format-versioning.md` if
  managed markers or headers change).
- [ ] Update `README.md`, `tbd setup --help`, `prime.ts:checkHooksInstalled()`,
  `status.ts`, `doctor.ts`, and `uninstall.ts` (implementing explicit ownership rules
  that preserve pre-existing, ambiguous, and user-modified entries in shared settings)
  without regressing any existing Claude Code or Codex hook wiring test.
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
    interleaved `ANTIGRAVITY_CONVERSATION_ID` claims (`start.ts`), same-conversation
    re-entry, and `--as` / `TBD_AGENT` overrides.
  - `packages/tbd/tests/doc-fork.test.ts`, `fork-manifest.test.ts`,
    `fork-update.test.ts`, and `setup-dry-run-state.test.ts`: lock-free
    `docs update --dry-run` and `docs unfork --dry-run` (testing both flag placements,
    `--force`, and `--all` against disposable customized forks and asserting fork file,
    base snapshot, manifest, README, and `.git/tbd/locks/` remain untouched);
    `conflictFlagPending` across upstream-only (`forked`), `customized`, `missing`, and
    `orphaned` states (preserving existing JSON `state` values); and explicit
    conflict-flag clearing output in `docs update`.
  - `packages/tbd/tests/sync-summary.test.ts` and `sync-dry-run.test.ts`: per-phase
    timing output in text mode, silent in `--quiet` and `--json`.
  - `packages/tbd/tests/review-lifecycle-contract.test.ts`,
    `policy-grants-docs.test.ts`, `setup-flows.test.ts`, and
    `integration-files.test.ts`: verify every pinned routing phrase, single-location
    model-name rule, per-surface skill rendering and `doctor` checks (equal bodies,
    exact `allowed-tools` frontmatter difference, clean `doctor` after repeated setup),
    `skills/tbd/SKILL.md` drift check, and mixed-stamp (`f08` checkout / `f09` layout)
    format reporting in `status` and `prime`.
  - `packages/tbd/tests/hook-scripts.test.ts`, `setup-hooks.test.ts`,
    `setup-hook-wiring.test.ts`, `setup-flows.test.ts`, and `setup-tier-agents.test.ts`:
    verify zero regressions for Claude Code and Codex alongside new JSON contract tests
    for `tbd hook` (Antigravity `SessionStart`, passive `PostToolUse` + `Stop` across
    push alone, push followed by `tbd sync`, two concurrent conversations, cancellation,
    and repeated `Stop`; Gemini CLI `SessionStart` and `AfterTool` pure-JSON stdout),
    mixed-version launcher behavior (v0.11.0/v0.13.0 and 14-day cool-off safe `{}`
    no-op), and repeated setup, manual edits, `--dry-run`, and `uninstall` against
    pre-populated `.agents/hooks.json` and `.gemini/settings.json` (both string and
    array `context.fileName`).
- **Tryscript and golden tests:** Update `golden-output.test.ts` and
  `cli-docs-fork.tryscript.md` / `cli-docs-update.tryscript.md` for new status and
  conflict-clear messages.
- **Live harness verification:** Run the built CLI (`node packages/tbd/dist/bin.mjs`)
  inside Antigravity’s default Seatbelt sandbox to verify `tbd prime`, `tbd guidelines`,
  `tbd docs update --dry-run`, `tbd docs unfork --dry-run`, `tbd whoami`, `tbd status`,
  and `tbd doctor`, validate actual `.agents/hooks.json` context delivery in Antigravity
  and `.gemini/settings.json` context delivery in Gemini CLI, and verify existing Claude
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
