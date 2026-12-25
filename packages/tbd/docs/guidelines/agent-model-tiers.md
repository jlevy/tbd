---
title: Agent Model Tiers
description: Provider-neutral model tiers for delegated agent work. Defines the strong, moderate, and fast tiers by model rank and reasoning level within the agent’s own provider, the work each tier does, rules for choosing a model and level on any platform, how the generated tier agent definitions set a reasoning level, and dated model suggestions. Load when delegating to sub-agents or choosing a model and reasoning level for a task.
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
---
# Agent Model Tiers

A delegated task needs a model and a reasoning level, and the right choice depends on
the work, not on a vendor.
tbd does not assume any provider.
Each tier is defined by model rank and reasoning level within the agent’s own provider,
so the tiers apply the same way to providers not named in this guideline.

**Related**:

- `delegate-to-subagents` (authorization, spawn mechanisms, and briefs for delegated
  work)
- `pr-review-workflows` (the roles that use each tier, and the review header that
  records it)
- `agent-run-operations-rules` (delegated-agent hygiene on long runs)

## The Tiers

The next-tier model is the model ranked immediately below the strongest one from the
same provider.

| Tier | Model | Reasoning level | Work |
| --- | --- | --- | --- |
| strong | The strongest model available from the provider | Highest or second-highest | Senior engineering, security, performance, and correctness reviews; additional review rounds; design decisions; escalated findings |
| moderate | The next-tier model from the same provider | Highest or second-highest | Addressing findings: code and test edits, confirming fixes, resolving conflicts |
| fast | The next-tier model | Middle levels, below the moderate setting (for example `medium` or `high`) | Administrative work: collecting PR and CI state, waiting on CI, bead bookkeeping, posting prepared replies, conflict-free rebases |

The coordinator is the user’s own session, and it is not assigned a tier.
What it does inline and what it hands to a fast-tier sub-agent is in When to Delegate in
`delegate-to-subagents`.

These settings are deliberately higher than vendor defaults, which start at `high` and
suggest smaller models or low reasoning levels for simple stages.
A delegated agent works only from its brief, so the fast tier stays on the next-tier
model rather than a smaller one.

## Selection Rules

An explicit user or project model preference takes precedence over the rank-based
defaults. Record the choice; do not describe a preferred model as the provider’s
strongest when a stronger model exists.

- Rank the models your own platform offers from its provider, and choose the best
  available match for each tier.
- Within a tier’s range, use the higher reasoning level for harder or riskier work.
- If the platform offers one model, strong and moderate use its top two reasoning levels
  and fast uses its middle levels.
- If the platform has no reasoning control, vary only the model.
- If the strongest model is unavailable (for example on a restricted plan), use the best
  available, record the substitution, and tell the user when strong-tier work ran on a
  weaker model.
- Record the tier, model, and reasoning level requested for every delegated task.
  A sub-agent cannot reliably report its own configuration, so the record comes from the
  spawn request, as in a review header’s
  `Reviewer: strong tier, requested <model> at <level>`.
- Without sub-agents, one session does the work of every tier; record that session’s
  actual model and reasoning level.

## Setting a Tier’s Model and Reasoning Level

Start tier work in a fresh, named sub-agent, not a fork.
A fork inherits the parent’s model and tools and ignores or rejects tier settings.

The brief is the only portable contract: it names the shortcut to run, the boundaries,
and the report format, and the same brief works on every platform whether or not a
generated definition exists.
A generated definition binds a model and a reasoning level; what else it does depends on
the platform. `tbd setup` generates tier agent definitions **only** for **Claude Code**
(`claude-agents`, `.claude/agents/tbd-*.md`) and **Codex** (`codex-agents`,
`.codex/agents/tbd-*.toml`) — not for Antigravity, Gemini CLI, or other platforms.

- **Claude Code** sets a sub-agent’s model per spawn but its reasoning level only
  through an agent definition or the session.
  For this, `tbd setup` generates four agent definitions in `.claude/agents/`:
  `tbd-strong-max` (`max`), `tbd-strong` (`xhigh`), `tbd-moderate` (`xhigh`), and
  `tbd-fast` (`medium`). Use `tbd-strong-max` for the harder or riskier strong-tier
  work. A definition is needed to set a reasoning level different from the session’s.
  Independently, it supplies a model default and the body, and that body carries the
  rules described below, so prefer a `tbd-*` definition whenever the brief does not
  restate them. A session already at `xhigh` gets the same model and level from naming
  the tier’s model on the Agent tool as from `tbd-strong` or `tbd-moderate`. A sub-agent
  spawned without one inherits the session’s level; record that level.
  A Claude Code sub-agent runs under its definition body plus `CLAUDE.md`, not the
  Claude Code system prompt, so the body carries the rules a sub-agent would otherwise
  never see (work from the brief, do not commit or push unless told, report evidence),
  and the brief carries everything task-specific.
- **Codex** sets both the model and the reasoning level per spawn, and a fresh child
  keeps the full Codex prompt and `AGENTS.md`, so the matching definitions `tbd setup`
  generates in `.codex/agents/` are a convenience, not a requirement.
  A definition’s `developer_instructions` replace the parent’s rather than add to them.
- **Antigravity** (`tbd setup` generates no tier agent files for Antigravity) selects
  models on `invoke_subagent` and `run_workflow` through abstract tier selectors
  (`inherit`, `pro`, `flash`, `flash_lite`) without a per-spawn reasoning-effort knob.
  Use `inherit` (when the coordinator is already on the strongest model) or `pro` for
  strong-tier work, `pro` or `inherit` for moderate-tier work, and `flash` /
  `flash_lite` for fast-tier administrative work, and record both the requested selector
  and that per-spawn reasoning effort was not controllable in review headers.
  Inside a user-initiated `/swarm` or persistent `.agents/agents/*.md` definition,
  explicit catalog model pinning is supported.
- **Gemini CLI** (`tbd setup` generates no tier agent files for Gemini CLI) sets
  sub-agent models through `.gemini/agents/*.md` definitions and `.gemini/settings.json`
  `agents.overrides` (`modelConfig.model`, `runConfig.maxTurns`). Record the configured
  model and any reasoning settings the runtime could not control.
- **Other platforms** get no generated files.
  Apply the tier definitions directly with the platform’s own controls, and record which
  settings it could not control.

The generated definitions take their models and levels from the suggestions below, and
setup refreshes them on upgrade, so updating tbd also updates them.
Users can override them.
They are deliberately small: each sets a model and a level, and the brief names the
shortcut to run, so they preload no skills and keep no memory.
They state no model or level in the body, because a per-spawn `model` or an environment
override can change the model without changing the file; the record of what ran comes
from the spawn request, as above.

### Sub-Agent Cost and Caching

Starting fresh is cheap.
A sub-agent’s prefix (its tool definitions, body, and `CLAUDE.md` or `AGENTS.md`) is
written to the prompt cache once and re-read at a fraction of the input price on every
later turn, while a fork re-reads the coordinator’s whole context on every turn.
On Claude Code a fork also cannot change model or level; on Codex the platform tells its
model not to, while the runtime applies both on every spawn.
The cost of delegated work is the work itself: the files and diffs the sub-agent reads,
the tests it runs, and its report, which lands in the coordinator’s context for the rest
of the session. Keep briefs pinned to paths and IDs, keep reports to a page or two, and
keep project instruction files short, since every sub-agent loads them.

On Claude Code, sub-agents get the 5-minute cache lifetime by default even on a
subscription (`subagentPromptCacheTtl` and `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL`
require Claude Code v2.1.242 or later; older builds silently ignore them; setting names
and version floor as of 2026-09-18). A sub-agent that waits on CI in intervals longer
than five minutes rewrites its prefix on every poll; set `subagentPromptCacheTtl` to
`1h` in settings (or `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL=1h`) when fast-tier
sub-agents wait, or keep poll intervals under five minutes.
The figures and sources are in the tbd repository’s
`docs/project/research/current/research-2026-09-16-subagent-guidance-anthropic-openai.md`
(github.com/jlevy/tbd), which is not packaged with the CLI.

## Suggested Models as of 2026-12-25

> **Suggestions as of 2026-12-25, not requirements.** Model names and reasoning levels
> change quickly and must be kept current: update these examples when a provider’s
> lineup changes, and prefer a current equivalent over a retired name.
> Other providers’ models map to the tiers the same way.

| Tier | Anthropic example | OpenAI example | Google (Antigravity / Gemini CLI) example |
| --- | --- | --- | --- |
| strong | Opus 5.5 (`claude-opus-5-5`) at `max` or `xhigh` | GPT-6.2 Astra (`gpt-6.2-astra`) at `max` or `xhigh` | Gemini 4 Carbon or Gemini 4 Neon (Extra/High) / `inherit` or `pro` (highest reasoning available) |
| moderate | Opus 5.5 (`claude-opus-5-5`) at `max` or `xhigh` | GPT-6.2 Sol (`gpt-6.2-sol`) at `max` or `xhigh` | Gemini 4 Neon / `inherit` or `pro` |
| fast | Opus 5.5 (`claude-opus-5-5`) at `high` or `medium` | GPT-6.2 Sol (`gpt-6.2-sol`) at `high` or `medium` | Gemini 4 Hydrogen / `flash` or `flash_lite` |

The standard Claude model is pinned to Opus 5.5 for every tier; reasoning level
separates the work. Fable 5.1 remains an optional escalation when requested, rather than
an implicit replacement for that preference.
The exact pin avoids provider-specific `opus` aliases resolving to an older version.

In Antigravity, `invoke_subagent` and `run_workflow` accept only the abstract tier
selectors (`inherit`, `pro`, `flash`, `flash_lite`) and inherit the session’s active
model (for example Gemini 4 Carbon or Gemini 4 Neon) under `inherit`, whereas
user-initiated `/swarm` workers and `.agents/agents/*.md` definitions can pin specific
catalog models (such as Gemini 4 Carbon, Gemini 4 Neon, or Gemini 4 Hydrogen) by role.

The current OpenAI examples follow the
[Codex model documentation](https://learn.chatgpt.com/docs/models).
Availability depends on account, client, and rollout.
Check the runtime’s model catalog before spawning; if GPT-6.2 Astra or GPT-6.2 Sol is
unavailable, select the available prior release (`gpt-6-astra`, `gpt-6.1-sol`, or
`gpt-6-sol`) and record that substitution.
Generated Codex definitions pin their model and override a per-spawn model selection.
For this fallback, use a generic agent without a `tbd-*` custom agent type, explicitly
select the fallback model, and preserve the requested tier’s reasoning level.
GPT-6 Luna (`gpt-6-luna`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), and Claude Haiku 5.5
(`claude-haiku-5-5`, superseding legacy `claude-haiku-4-5`) are lighter alternatives
when the user explicitly prefers lower cost over the tier defaults.
Claude names and supported effort levels follow the
[Claude Code model configuration](https://code.claude.com/docs/en/model-config).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
