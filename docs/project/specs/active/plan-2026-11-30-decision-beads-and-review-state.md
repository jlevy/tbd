---
title: Decision Beads and Review State
description: Add a decision bead kind, a review state that works for every kind, and scoped decision autonomy for agents, keeping kind-specific behavior to a single trait table
author: Drafted with Claude Code for review
category: general
---
# Feature: Decision Beads and Review State

**Date:** 2026-11-30 (last updated 2026-11-30)

**Author:** Drafted with Claude Code for review

**Status:** Draft

## Overview

Agents regularly need decisions from a user, a designer, another agent, or another part
of the system, and they need to record decisions already made.
This plan makes decisions first-class in tbd with three additions:

1. **A `review` field for every kind of bead.** `review: pending` means “an outcome
   exists, sign-off has not happened.”
   It releases dependent work without claiming the bead is finished.
2. **A `decision` kind** that carries an `answer`. It is a thin layer on the review
   state: a tentative decision is a decision whose answer is pending review.
3. **Scoped decision autonomy.** A `decision_autonomy` field on any bead (resolved from
   the nearest ancestor) and a matching repository policy grant say whether agents may
   propose, tentatively answer, or finally answer decisions in that scope.
   A decision can be held fully blocked on a named human or agent.

It also states a rule for kind-specific behavior generally, because adding a kind is the
moment that rule gets tested.

## Goals

- Track open questions and their answers as beads that can block epics and tasks.
- Let agents keep building on a tentative answer while the decision stays visible for
  review, and show which work proceeded on an answer that was later rejected.
- Let a user say, per scope of work, how much decision authority agents have, and make
  specific decisions wait for a specific person or agent.
- Keep kind-specific behavior in one declarative place so new kinds do not scatter
  conditionals through the code.
- Make the next kind addition the last one that needs an on-disk format bump.

## Non-Goals

- A general workflow engine or user-defined state machines per kind.
- Structured option lists on decisions in v1. Options stay in the description until
  something consumes them.
- Editing in `tbd web`. The page stays a live viewer; deciding happens in the CLI.
- Using tbd as a security boundary.
  Bead files are editable by anyone with repository access; autonomy checks guard
  against accidental overrides, not adversaries.
- Review policy for non-decision kinds (for example, whether an agent may accept its own
  task). `github-stacked-prs` and the PR review lifecycle already cover stacked work.

## Background

### Decisions are already tracked, as tasks

This repository has nine open decision beads modeled as tasks: Q15 through Q20 under the
docs-config redesign epic (`tbd-up8l`), plus `tbd-9cf9`, `tbd-u25v`, and `tbd-b7cy`.
They show what the current model lacks:

- Options and the leaning choice (“Lean: B”) are buried in description prose, so no
  query can find decisions that have a recommendation awaiting sign-off.
- Q20 (`tbd-j89q`) became an `epic` only to hold sub-decisions Q20a through Q20f.
- There is no way to say “answered for now, pending review,” so the beads they block
  stay blocked even when the user would accept an agent’s best judgment.

### Kind barely affects behavior today

Core logic is almost entirely kind-agnostic:

- `spec_path` is copied from any parent at creation (`create.ts`), not only from epics.
- Readiness (`readyIssueIds` in `lib/issue-selection.ts`) ignores kind.
  As a consequence, open unblocked epics appear in `tbd ready`.
- The web workmap groups by label prefix, not kind.
- The one behavioral use of kind is data, not code: the Linear selection default
  `kinds: ['epic']` (`IntegrationSelectSchema`), reached through the `linear: epics`
  policy grant.
- “Epics link to specs” is a docs convention in `plan-implementation-with-beads`.

The weak spot is repetition: the kind list is spelled out in `IssueKind` (`schemas.ts`),
`KIND_ORDER` (`issue-stats.ts`), `KIND_VALUES` (`cli/web/board.ts`), `IssueKindView`
(`web/core.ts`), twice in `web/client.ts`, and in `import.ts`.

### Format constraints

- Since f08 the issue schema preserves unknown keys (`.loose()`), and merges carry them.
  New optional fields are therefore additive: an f08 client keeps them and ignores their
  meaning.
- `kind` is a closed `z.enum`. An f08 client that reads `kind: decision` fails to parse
  the file, warns, and skips it (`listIssues` in `file/storage.ts`). The bead disappears
  for that client along with its `blocks` edges, so the work it gates looks ready.
  A new kind value therefore needs a format bump.
- The candidate f09 is reserved for native comments, behind an explicit activation
  sequence that is not complete (`docs/tbd-format-versioning.md`).

### tbd has an “in review” concept it cannot compute

The tracker slot model has `in_review`, which decomposes to `status: in_progress` plus a
refinement record because “tbd has no way to *compute*” it
(`integrations/core/slots.ts`). A native `review` field gives tbd that fact.

## Design

### Principle: behavior keys on fields and structure, not kind

Kind may influence behavior only in these ways:

1. **Docs and templates.** Conventions such as “epics reference a spec” or the decision
   description template.
2. **Defaults in config.** Such as the Linear selection’s `kinds`.
3. **Traits in one table.** A small, fixed set of booleans that code reads by trait
   name, never by kind name.
   Unknown kinds get the default row.

No `kind === '…'` conditionals elsewhere.
Universal mechanisms (status, hold, resolution, review, `blocks` edges, parents,
`spec_path`, `docs`, `refs`) work the same for every kind.

The trait table starts with two traits:

| Trait | Meaning | `decision` | Others |
| --- | --- | --- | --- |
| `ready` | Open, unblocked beads of this kind appear in `tbd ready` | false | true |
| `answerable` | Has an `answer`; a completed resolution requires one | true | false |

Epics keep `ready: true` here to avoid an unrelated behavior change; see Settled for
Phase 1.

### The `review` field (all kinds)

`review: pending` means an outcome exists and awaits sign-off.

- **Validity:** only on a bead that is not closed (schema refinement, like `hold`). The
  CLI sets `status: in_progress` when a bead enters review, matching the `in_review`
  slot decomposition.

- **Readiness:** a blocker releases the beads it blocks when it is `closed` **or**
  `review: pending`. This is the only readiness change.

- **Accept:** clears `review` and closes the bead with `resolution: completed`.

- **Reject:** clears `review`, returns the bead to `open`, appends the rejected outcome
  and reason to `notes`, and lists dependents that may have built on it.

- **Impact listing:** dependents reachable through `blocks` edges (transitively) whose
  status is `in_progress` or `closed`. It is computed from existing edges; v1 stores no
  per-dependent record of which answer each one assumed.

- **Close:** `tbd close` on a bead in review clears `review`, since closing is the
  sign-off.

- **Holds:** `review` and `hold` may coexist.
  A hold describes the bead’s own activity; `review` describes whether dependents may
  proceed. A schema rule forbidding the pair would catch no named failure and would force
  every hold-setting path, including tracker pulls, to clear `review`.

The enum has one value now so later values (for example `changes_requested`) stay
additive.

### The `decision` kind

A decision is a bead whose deliverable is an answer:

```yaml
kind: decision
title: "Q20b: Glob-only matching, or keep auto-detection?"
status: in_progress
assignee: josh            # the decider: a human handle or an agent identity
delegate: agid-01k...     # who proposed the current answer
answer: "B: glob-only; no auto-detection"
review: pending           # tentative: dependents may proceed
decision_autonomy: tentative
dependencies:
  - type: blocks
    target: is-...        # an epic or task that needs this answer
```

Context, options, and rationale live in the description, from a template with Context /
Options / Recommendation / Rationale sections.

Decision states are derived from existing fields and are never stored:

| State | Fields | Dependents |
| --- | --- | --- |
| Unanswered | no `answer`, not closed | blocked |
| Proposed | `answer`, no `review`, not closed | blocked |
| Tentative | `answer`, `review: pending` | released |
| Decided | closed, `resolution: completed`, `answer` | released |
| Moot | closed, `resolution: canceled` | released |

- **Sub-decisions** are child decisions under a parent decision, so Q20 does not need to
  be an epic.
- **Epics depending on decisions** use ordinary `blocks` edges.
- **Revisiting** a decided decision uses `tbd reopen` and then decide again; the impact
  listing is the same as for a rejection.
- **The decider** is `assignee`, which already means “accountable.”
  `delegate` records the agent that proposed the current answer.
  No new identity fields.

### Decision autonomy (scoped)

`decision_autonomy` says how much decision authority agents have.
It may be set on any bead:

| Value | Agents may | Effect on dependents |
| --- | --- | --- |
| `ask` | propose an answer only | stay blocked until the decider answers |
| `tentative` | answer tentatively (`review: pending`) | proceed on the tentative answer |
| `final` | answer finally | proceed |

The deciders (the `assignee` of the decision, or any human if there is none) may always
answer finally.

**Resolution, nearest wins:** the decision’s own field, then each ancestor up the
`parent_id` chain, then the repository’s `decisions` policy grant, then `ask`.

- Set it on an epic to grant autonomy for a whole piece of work (“build everything,
  track the decisions”). An agent given that instruction in chat records it on the epic,
  so other sessions and agents see the same rule.
- Set `ask` on a single decision, with `assignee` naming a person or agent, to hold it
  fully blocked on that decider.

Resolution happens at read time, unlike `spec_path`, which is copied at creation.
Policy must apply to existing descendants when a scope’s rule changes.

**Repository default:** a new policy grant, `decisions`, with values `ask`, `tentative`,
and `final`. Unanswered and revoked: `ask`. Recommended: `tentative`. Granting records
`tentative`. It is appended last in `POLICY_NAMES`, per the ordering rule there.
Like every grant, it is consent for agents; the engine (sync, merge) never reads it.

**CLI check:** `tbd decide` and `tbd review accept` compare the resolved actor
(`lib/agent-identity.ts` resolution) with the decider and the effective autonomy.
If the action is not allowed, they refuse and name the decider and the bead that set the
rule. `--as` remains available for an operator acting on someone’s behalf.
The check prevents an agent from overriding a hold it did not read.
It is not access control.

### Kind becomes open-valued (format bump)

Instead of adding `decision` to the closed enum, the bump changes `kind` to an open
string with known values, the pattern already used by `IssueDoc.role` and
`IssueRef.kind`. Unknown kinds render as written and take the default trait row.
A single `KNOWN_KINDS` list (with display order) replaces the scattered literals.
Later kinds then need no bump.

### Components

- `lib/schemas.ts`: `review`, `answer`, `decision_autonomy` fields and refinements;
  open-valued `kind` in Phase 2.
- `lib/kinds.ts` (new): `KNOWN_KINDS`, display order, trait table, `traitsFor(kind)`.
- `lib/issue-selection.ts`: readiness release on `review: pending`; `ready` trait.
- `lib/decision-autonomy.ts` (new): nearest-wins resolution and the allowed-action
  check.
- `lib/policy-grants.ts` and `docs/guidelines/agent-policy-grants.md`: the `decisions`
  grant.
- `cli/commands/`: `decide.ts` and `review.ts` (new); `create`, `update`, `list`,
  `ready`, `blocked`, `show`, `status`, `prime` changes below.
- `file/git.ts` merge strategies for the new fields.
- `cli/web/board.ts`, `web/core.ts`, `web/client.ts`, `web/styles.css`: web changes
  below.
- `integrations/linear/mapping.ts` and `integrations/core/slots.ts`: review mapping.
- `tbd-format.ts` and `docs/tbd-format-versioning.md`: Phase 2 bump.

### API Changes

CLI:

- `tbd create "…" --type decision [--assignee <who>] [--autonomy ask|tentative|final]`
  writes the decision template into the description.
- `tbd decide <id> --answer "…" [--propose | --tentative] [--rationale "…"]`. With
  neither flag the answer is final and the decision closes as completed.
  Refuses when the effective autonomy does not allow the action.
- `tbd review accept <id>` and `tbd review reject <id> --reason "…"`, for any kind.
- `tbd update` gains `--review pending|none`, `--answer`, `--autonomy`.
- `tbd list` gains `--review pending`; `--type decision` works through the kind list.
- `tbd ready` adds a footer when beads are blocked only by unanswered or proposed
  decisions, pointing to them.
- `tbd blocked` and `tbd show` name a blocking decision’s state and decider.
  `tbd show` on a decision prints the effective autonomy and the bead that set it.
- The prime summary line and `tbd stats` report beads pending review, and in Phase 2
  decisions awaiting an answer.
  (`tbd status` has no issue counts.)

Web (read-only, per the viewer contract in `docs/development.md`):

- Kind filter options come from `KNOWN_KINDS` plus kinds present in the served data,
  replacing the hard-coded lists.
- A “pending review” filter for all kinds, with its equivalent CLI command
  (`tbd list --review pending`) in the existing tooltip.
- Decision rows show the answer inline with a derived-state badge (Proposed, Tentative,
  Decided), following the design-system inventory at the top of `styles.css`.
- Blocked rows name the blocking decision and its state.

Linear:

- How `review: pending` maps to the “In Review” column is open; see Open Question
  “Linear review mapping.”
- `answer` and the derived decision state ride in the attachment metadata and the
  managed block.
- Decisions sync only if a repository adds `decision` to its selection `kinds`; the
  `linear: epics` grant is unchanged.

## Implementation Plan

Two phases, split at the format boundary.

### Phase 1: Review state and kind consolidation (f08, no bump)

- [x] `lib/kinds.ts` with `KNOWN_KINDS` and display order; replace every scattered kind
  literal (schema, stats, board, web core and client, import).
  The trait table waits for its first consumer: no Phase 1 kind changes behavior.
- [x] `review` field, schema refinement, and merge strategy.
- [x] Readiness: release on `review: pending`, through one `blockerReleases` predicate
  shared by `tbd ready`, `tbd blocked`, and the prime summary.
- [x] `tbd review request|accept|reject` with the impact listing; `tbd update --review`;
  `tbd list --review`; `tbd close` clears review.
- [x] Pending-review counts in the prime summary and `tbd stats`.
- [ ] Web: kind filter from the registry, pending-review filter.
- [ ] Docs: CLI manual, design doc, skill baseline.

Linear mapping moved out of Phase 1; see Open Question “Linear review mapping.”

### Phase 2: Decisions (format bump)

- [ ] Open-valued `kind` and the format bump, coordinated with f09 (Open Question 2).
- [ ] `decision` kind, `answer` and `decision_autonomy` fields, decision template.
- [ ] `lib/decision-autonomy.ts`; `decisions` policy grant and guideline update.
- [ ] `tbd decide`; decision support in `create`, `update`, `show`, `blocked`, `ready`.
- [ ] Web decision rows and blocked-by-decision display.
- [ ] Linear answer and state metadata.
- [ ] Docs: `plan-implementation-with-beads` (decisions as blockers and children),
  `agent-policy-grants`, CLI manual, design doc, skill baseline.
- [ ] Pilot: convert Q15–Q20 (with Q20a–f as child decisions), `tbd-9cf9`, `tbd-u25v`,
  and `tbd-b7cy`, recording the “Lean” choices as proposed answers.

## Testing Strategy

- Unit: schema refinements (review on closed, autonomy values); readiness with
  pending-review blockers and the `ready` trait; nearest-wins autonomy resolution across
  parent chains, including cycles and missing parents; allowed-action checks for
  decider, other agent, and human actors; impact listing over transitive edges.
- Merge: concurrent edits to `review`, `answer`, and `decision_autonomy` in
  `mergeIssues`.
- Golden and tryscript: `decide`, `review`, `ready` footer, `blocked`, `show`, `status`,
  `prime` output; `policy show` with the new grant.
- Compatibility: an f08 client preserves Phase 1 fields through sync; in Phase 2 an f08
  client fails closed on the bumped repository
  (`tests/cli-format-compatibility.tryscript.md`).
- Web: filter and badge tests alongside the existing `web-*` and board tests.
- Linear: slot projection tests for `review: pending`.

## Rollout Plan

- Phase 1 ships in a normal release; the fields are additive under f08.
- Phase 2 follows the release sequencing in `docs/tbd-format-versioning.md`: publish the
  client before any repository is stamped.
- Pilot on this repository’s existing decision beads before documenting decisions in the
  shipped shortcuts.

## Settled for Phase 1

These defaults let Phase 1 proceed.
Each is conservative and can be revisited.

- **Epics in `tbd ready` (was Q5):** unchanged in this plan; tracked as its own
  decision.
- **Review with a hold (was Q6):** allowed; see “Holds” under the `review` field.

## Open Questions

These block Phase 2.

1. **Linear review mapping.** Phase 1 first settled this as “outbound only,” which does
   not work. Linked pairs compare status through `slotVocabulariesAgree`
   (`integrations/core/sync-engine.ts`), which treats `in_progress` and `in_review` as
   the same position because tbd could not store review.
   An outbound-only projection would therefore reach creates and the push-only mirror
   but never move an existing link already In Progress.
   Dropping that equivalence when the bead has `review: pending` makes tbd
   authoritative, but then a person dragging the issue out of In Review is pulled as
   `in_progress`, `review` stays set, and tbd pushes In Review back: a loop that
   overrides a deliberate move.
   A correct mapping must decide inbound semantics.
   One candidate: pulling a started column other than In Review onto a bead in review
   clears `review` (the conservative direction, since it re-blocks dependents), while
   pulling In Review onto a bead without review stays a refinement.
   Tracked in `tbd-lvhn`.
2. **Format coordination.** Should open-valued `kind` take f09 ahead of native comments,
   or ride with the f09 explicit-activation work?
   Riding along delays decisions until that work’s gates close.
3. **Refuse or warn.** Should the autonomy check refuse (as proposed) or warn?
   Refusing is the more reliable guard for agents; warning is closer to “grants are
   consent, not switches.”
4. **Human versus agent actor.** Can actor resolution reliably tell a human at the CLI
   from an agent? The derived fallback (`<harness>@<host>`) may not.
   Needs a check against the actor-axis spec
   (`plan-2026-08-18-actor-axis-and-identity.md`).
5. **Scope by spec.** Should autonomy also resolve through `spec_path`, or only the
   parent chain?
6. **Superseded decisions.** Is `resolution: duplicate` with `duplicate_of` adequate for
   “replaced by a later decision,” or is a distinct relation worth adding?

## References

- `docs/tbd-format-versioning.md`: format bump rules and the f09 explicit-activation
  sequence
- `docs/guidelines/agent-policy-grants.md` (in `packages/tbd/`): policy grant
  definitions
- [PR review lifecycle and sub-agent delegation](plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md)
- [Tracker state model and Linear mapping](plan-2026-08-18-tracker-state-model-and-linear-mapping.md)
- [Actor axis and identity](plan-2026-08-18-actor-axis-and-identity.md)
- Existing decision beads: `tbd-ru5p`, `tbd-vb1d`, `tbd-a16i`, `tbd-ibvv`, `tbd-kz1r`,
  `tbd-j89q`, `tbd-9cf9`, `tbd-u25v`, `tbd-b7cy`

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
