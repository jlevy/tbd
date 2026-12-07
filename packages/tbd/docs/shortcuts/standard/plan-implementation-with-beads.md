---
title: Plan Implementation with Beads
description: Create implementation beads from a feature planning spec
category: planning
author: Joshua Levy (github.com/jlevy) with LLM assistance
examples:
  - Break spec into beads
---
Break a plan spec (or other work) into implementation beads.

## Prerequisites

Identify the spec (docs/project/specs/active/plan-YYYY-MM-DD-*.md).
If unclear, ask the user if they want you to create a spec first using
`tbd shortcut new-plan-spec` or to just go off current context.

## Process

1. **Create a top-level epic** referencing the spec:

   ```bash
   tbd create "Spec: [feature or task]" --type=epic --spec plan-YYYY-MM-DD-feature.md
   ```

2. **Create child beads** for each implementation step, all under the epic.
   Declare blockers at creation with `--depends-on` (repeatable) so each bead is fully
   wired in one call:

   ```bash
   tbd create "Step 1: ..." --parent=<epic-id>
   tbd create "Step 2: ..." --parent=<epic-id> --depends-on=<step1-id>
   ```

   - Ensure the spec has accurate context for the work, and reference details from the
     spec in beads as needed.

3. **Add any remaining blocker dependencies** (one call per bead, several blockers at
   once):

   ```bash
   tbd dep add <bead> <depends-on1> [<depends-on2> …]  # bead is blocked by each
   ```

   Use blocker dependencies when work needs another bead’s outcome.
   Record key decisions in task beads by default when operator input or further review
   is likely to matter, including decisions that remain after implementation.
   Include the options, recommendation and rationale, and accountable decider when
   known. Link the work that needs the answer.
   Keep the decision open when no answer has been chosen or approval must come first.
   Use `tbd review request` on a task only with authority for provisional use by all
   dependents. On f09, `tbd create "<question>" --type decision` and
   `tbd decide <id> --answer "…" --propose` record a structured proposal.
   Before approving it, check `decisions` in `tbd policy show` and who is assigned final
   sign-off. See `decide` in `tbd docs manual commands`. For example, a prototype can
   proceed on a temporary file format while the release bead depends on a separate
   approval for the public format.

4. **Summarize the bead breakdown** for the user.
   Name PR boundaries separately from the beads: several beads may share one PR.
   Incremental spec work consolidates into larger reviewable PRs, then into stacks
   (`tbd shortcut stacked-prs`). If the user has already asked you to implement the
   beads too, use `tbd shortcut implement-beads`; before editing each bead, that
   workflow pulls and re-reads current state, claims it with `tbd start <id>`, and syncs
   the claim. Otherwise confirm with the user if you should use this shortcut next.

## Dependency Types

- **Parent/Child** (`--parent`): Hierarchical grouping.
  All implementation beads should be children of the epic.
  Children inherit context from their parent; `tbd show` auto-displays the parent’s
  details, so child descriptions don’t need to duplicate the parent’s context.

- **Blocker** (`tbd dep add`): Sequential ordering.
  A bead can start when each blocker is closed or has an outcome pending review.
  Use for work that genuinely depends on another outcome.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
