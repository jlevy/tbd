# Human and Agent Development Docs

Docs and rules for use by humans and LLMs/agents.

Any filenames like @docs/general/agent-rules/python-rules.md are paths from the root of
this repository.

## Documentation Layout

All project and development documentation is organized in `docs/`, which follow the
Speculate project structure:

### `docs/development.md`—Essential development docs

- `development.md`—Environment setup and basic developer workflows (building,
  formatting, linting, testing, committing, etc.)

Always read `development.md` first!
Other docs give background but it includes essential project developer docs.

### `docs/general/`—Cross-project rules and templates

General rules that apply to all projects:

- @docs/general/agent-rules/—General rules for development best practices (general,
  pre-commit, TypeScript, Convex)

- @docs/general/agent-guidelines/—Guidelines and notes on development practices

- @docs/general/agent-setup/—Setup guides for tools (GitHub CLI, beads, etc.)

### `docs/project/`—Project-specific documentation

Project-specific specifications, architecture, and research docs:

- @docs/project/specs/—Change specifications for features and bugfixes:

  - `active/`—Currently in-progress specifications

  - `done/`—Completed specifications (historic)

  - `future/`—Planned specifications

  - `paused/`—Temporarily paused specifications

  - [Incremental bead coordination and native comments](project/specs/active/plan-2026-09-06-bead-coordination-and-native-comments.md)
    sequences stabilization, native storage, Git-only transport, linked Linear
    conversation, and portable workers with separate release and recovery gates.

  - [Decision beads and review state](project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md)
    adds `review: pending` (an outcome awaiting sign-off that releases the work it
    blocks), a single kind registry, and the planned decision kind with scoped agent
    decision autonomy.

  - [PR review lifecycle and sub-agent delegation](project/specs/active/plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md)
    defines the review-state contract and request vocabulary, policy grants in
    `AGENTS.md` with `tbd policy`, the `setup-tbd` process, model tiers and generated
    tier agent definitions, and the delegation procedure, with a final list of
    documentation updates.

  - [Antigravity, Gemini CLI, and agent ergonomics](project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md)
    plans PTY/sandbox runtime fixes, fork-conflict and upgrade ergonomics, multi-harness
    sub-agent and self-documentation updates, and promoting Antigravity to a primary
    default surface alongside Claude Code and Codex (with opt-in Gemini CLI support),
    backed by
    [review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md](project/reviews/review-2026-12-06-antigravity-gemini-and-agent-ergonomics.md).

- @docs/project/architecture/—System design references and long-lived architecture docs
  (templates and output go here)

  - [Candidate native comment record architecture](project/architecture/current/arch-native-comments.md)
    documents the dormant internal record/storage and inventory/transition foundations
    and a proposed future f10 activation boundary.
    Current and freshly initialized repositories remain on f08; no native-comment
    command, public package surface, active runtime caller, or activation path is
    available.

  - [On-disk format versioning](tbd-format-versioning.md) defines the compatibility and
    migration contract: f08 by default, explicit f09 activation for open-valued bead
    kinds, and the separate requirements for any future f10 native-comment activation.
    It also defines the generated integration format (f100 and up) stamped into agent
    surfaces, which is versioned separately from the repository format.

- @docs/project/research/—Research notes and technical investigations

  - [Bead watching and cross-agent coordination](project/research/current/research-2026-09-06-bead-agent-coordination.md)
    includes the current source review, candidate designs, and a reconciliation map of
    earlier plans and research.
    Superseded research remains under `research/archive/` with successor links; distinct
    unfinished plans retain their own scope and owners.

  - [Sub-agents in Claude Code and Codex](project/research/current/research-2026-09-16-subagent-guidance-anthropic-openai.md)
    collects sub-agent mechanics, vendor guidance from Anthropic and OpenAI, and
    orchestration practice, backing the review lifecycle and delegation plan.
    It absorbed the archived February 2026 Claude Code sub-agents brief.

  - [Cross-platform file locking and filesystem concurrency](project/research/current/research-2026-12-13-file-locking-and-concurrency.md)
    verifies Linux kernel NFS/FUSE locking mechanics, `gcsfuse` and SQLite mount limits,
    and `tbd` and `metaproc` locking case studies, and compares them with strif’s
    `mkdir_lock/v1.0` reference protocol, backing the bundled
    `file-locking-and-concurrency-guidelines`.

### tbd CLI Documentation Commands

In addition to these repository docs, tbd provides managed documentation via the
`tbd docs` group and per-kind readers:

- [`tbd design`](../packages/tbd/docs/tbd-design.md)—Read the packaged main design
  specification, including the current f08 boundary, candidate native-comment model,
  agent policy grants (settable preferences in `AGENTS.md`: the four-value
  `github-merge` ladder and independent `pr-review-requirements`), and the PR review
  lifecycle (lettered reviews, dispositions, merge gate)
- `tbd docs`—Status overview of managed docs; `tbd docs list` shows every doc across
  kinds with `[forked]`/`[customized]`/`[local]` markers
- `tbd docs show <name>`—Read any doc by name; `tbd docs show tbd-docs` is the CLI
  manual (alias `tbd docs manual`)
- `tbd shortcut <name>` / `tbd guidelines <name>` / `tbd template <name>`—Per-kind
  readers (with `--list`)
- `tbd docs sync`—Refresh the gitignored `.tbd/docs/` cache (also run by setup)

#### Forking docs into the repo

`tbd docs fork <name>` (or `--all`) copies managed docs into a visible, git-tracked
`docs/tbd/` folder; tbd then serves your copies everywhere it served the upstream ones.
`tbd docs update` three-way merges upstream changes into forked copies after an upgrade;
`tbd docs status` shows each doc’s state.
See “Managing Docs” in `tbd docs show tbd-docs` for the full model.

#### Adding external docs by URL

You can register external documentation from any URL (including GitHub blob URLs):

```bash
tbd guidelines --add=<url> --name=<name>
tbd shortcut --add=<url> --name=<name>
tbd template --add=<url> --name=<name>
```

GitHub blob URLs are automatically converted to raw URLs.
If direct fetch returns HTTP 403, the system falls back to `gh api` for authenticated
access.
User-added shortcuts are stored in `shortcuts/custom/` to keep them separate from
bundled docs. The unified form is `tbd docs add <docref>` (the per-kind flags remain as
aliases), and `docs_cache.local_dirs` can serve additional in-repo doc directories.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
