---
title: Implement Beads
description: Implement beads from a spec, following TDD and project rules
category: planning
author: Joshua Levy (github.com/jlevy) with LLM assistance
examples:
  - Implement these beads
---
We track work as beads using tbd.
Run `tbd prime` for more on using tbd and current status.

Instructions:

Create a to-do list with the following items then perform all of them:

1. Run `tbd guidelines --list` to see available guidelines, then review relevant ones
   for implementing this spec.
   In particular run `tbd guidelines general-tdd-guidelines` to understand project and
   testing rules.

2. IMPORTANT: **Track all work with beads using tbd.** Use `tbd create` to create beads,
   `tbd ready` to find work, and `tbd close` when the work can be finalized.

3. Implement beads specified by the user, highest priority first.
   If the user did not specify which beads, check currently available beads with
   `tbd ready`. Before the first edit for each bead, run `tbd sync --pull`, re-read
   current state, claim it with `tbd start <id>`, and run `tbd sync` so other replicas
   can see the claim.
   - Beads are usually linked to specs so be sure to find specs that are relevant (for
     that bead or an umbrella bead) for each if possible and review those specs.
   - Follow `tbd shortcut precommit-process` and `tbd sync` changes after each bead.

4. Repeat this for all beads where you know how to fix them.
   If unsure about a bead, let the user know at the end of all work which beads had
   problems.

5. Before closing implementation, record any key decisions that still need operator
   input or further review.
   Keep each decision open pending an answer or prior approval.
   If a tentative answer is ready for review and the user has authorized provisional use
   by all dependents, use `tbd review request`. Close the work that can be finalized,
   using one `tbd close` call per group that shares a reason.
   Push the branch and create or update its PR
   (`tbd shortcut create-or-update-pr-simple`), then run `tbd sync`. Several beads may
   share one PR. For spec-driven incremental work, consolidate into larger reviewable
   PRs, then into stacks (`tbd shortcut stacked-prs`).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
