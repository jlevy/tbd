---
title: Agent Handoff
description: Generate a concise handoff prompt for another coding agent to continue work
category: session
author: Joshua Levy (github.com/jlevy) with LLM assistance
examples:
  - Hand off to another agent
---
Generate a high-signal handoff prompt for the next agent.
Focus on what’s specific and non-obvious.
The next agent has access to tbd and will orient themselves.

## Before Handoff

**IMPORTANT**: Always run `tbd sync` before generating the handoff to ensure all issue
updates are pushed to the remote.
The next agent needs the latest issue state.

If the outgoing and incoming agents may work at the same time rather than in sequence,
also follow the handoff steps in `tbd shortcut coordinate-collaborators`.

## What to Include

- **Task**: One line on what we’re doing
- **Spec**: Path to active spec + relevant sections
- **Beads**: tbd issue ID(s), status, dependencies, synced?
- **Collaborators** (only when the agents may overlap): your resolved acting name, the
  incoming agent’s, and whether each bead was reassigned to it
- **Branch**: Current branch, base branch (if not main), pushed to remote?
- **PR**: Filed/not filed, URL, CI status, up to date with branch?
- **Git**: Uncommitted changes, files modified
- **Context**: Current work state, challenges encountered, approaches being taken
- **References**: Similar code or patterns in the codebase
- **Setup**: Only non-obvious setup the next agent wouldn’t already know

## What to Skip

- Generic instructions the agent would figure out
- tbd usage (it self-documents)
- Obvious next steps derivable from the spec
- Boilerplate sections with no content

## Saving or Passing the Handoff

Use the format and location the user asked for.
Save an ordinary Markdown file for a standalone handoff.
To include a complete handoff in a bead, run
`tbd create "<title>" --type handoff --definition-file handoff.md`. Use `--definition -`
for redirected input.
On f08, omit `--type` to use a task with the same document options.
To link an existing committed file, use `--definition-path <path>` instead.
Add `--definition-branch <branch>` if the document lives on that branch.
The recipient can retrieve either bead-backed form with `tbd show <id> --definition`.

Close a completed artifact when appropriate.
If you are handing the bead to someone else, sync again after saving it and share its
ID. For a link, make the referenced branch and file available to the recipient.
Use the normal assignment and delegation commands if they should also take ownership of
work. See [Bead Documents](../../tbd-docs.md#bead-documents).

## Example

```
Task: Implement standalone CLI distribution for dxterm-cli.

Spec: plan-2026-01-26-dxterm-local-research-tools.md - "Phase 4: Standalone CLI" section.

Beads: ar-hzhw (in progress), ar-j3k9 (blocked by ar-hzhw) - synced

Branch: feature/standalone-cli-42Xk (from main), pushed to origin

PR: #127 https://github.com/org/repo/pull/127 - CI failing, 2 commits behind branch

Git: Uncommitted changes in packages/dxterm-cli/src/

Context: @arena/reports exports FORMS_DIR (filesystem path), preventing standalone npm
publishing. Adding codegen to embed form strings at build time, following the
@arena/llm-pricing pattern. Codegen script is done; now updating form-registry.ts
to use getFormContent() instead of readFile().

References: packages/llm-pricing/ - see scripts/generate-llms-data.ts and src/_generated/

Setup: Run `pnpm install` after pulling (new dependencies added).
```

When the agents may overlap, add the collaborators line:

```
Collaborators: agent-one hands ar-hzhw to agent-two (reassigned with
tbd update --delegate, synced)
```

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
