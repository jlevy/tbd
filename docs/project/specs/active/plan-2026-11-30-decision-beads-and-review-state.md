---
title: Decision Beads and Review State
description: Add a review state that works for every bead kind, a decision kind built on it, and scoped decision autonomy for agents, keeping kind-specific behavior to one registry and trait table
author: Drafted with Claude Code for review
category: general
---
# Feature: Decision Beads and Review State

**Date:** 2026-11-30 (last updated 2026-11-30)

**Author:** Drafted with Claude Code for review

**Status:** Phase 1 implemented except the web filter; Phase 2 blocked on the open
questions

## Overview

A decision gives other work an answer to build on.
When a plan records the answer in prose and tracks the question as an ordinary task, the
dependency graph sees only whether the task is open or closed.
Leaving it open stalls work even when the team has agreed to try a reversible choice.
Closing it loses the signal that someone still owes sign-off.
A new agent or session has to recover the answer and its approval status from the
surrounding discussion.

tbd needs three distinct facts.
Which answer is current?
May dependent work use it?
Who can authorize provisional or final use?

- **Phase 1** ships `review: pending` for every bead kind and consolidates the kind
  registry within f08. Work can continue on an outcome while sign-off is still due.
- **Phase 2** adds the `decision` kind, a structured `answer`, and a scoped
  `decision_autonomy` field and repository policy.
  The phase needs a format boundary and an approval rule that applies to every decision
  transition.

### Which Decisions to Track

Record key decisions in beads by default when operator input or further review is likely
to matter. A decision can outlast the investigation or implementation that produced a
recommendation. Track those separately when their completion conditions differ.
A published format or a choice that changes shared external state can warrant a decision
bead. Record routine local choices in existing work notes when useful.

Use a task bead for the decision in Phase 1. Keep it open when it still needs an answer
or prior approval.
Put an answer in review when it is ready for sign-off and the user has
authorized provisional use by all dependents.
Phase 2 gives the same workflow a dedicated kind, a structured answer, and rules for who
may authorize its use.

## Goals

- Track open questions and their answers as beads that can block epics and tasks.
- Let agents keep building on a tentative answer while the decision stays visible for
  review, and show which work may have proceeded on an answer that was later rejected.
- Let a user say, per scope of work, how much decision authority agents have, and make
  specific decisions wait for a specific person or agent.
- Keep kind-specific behavior in one declarative place so new kinds do not scatter
  conditionals through the code.
- Make new kind labels with default behavior additive after the planned format bump.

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

### Existing Decisions and the Work They Gate

The docs-config redesign tracks Q15–Q20 under `tbd-up8l`. Its design review identified
questions about the resolver, source and bundle identity, and override provenance.
PR #117 closed without merging the full redesign.
The paused questions and their dependency edges remain as examples of work that needs
decisions to proceed.
[Original design review](https://github.com/jlevy/tbd/pull/117#issuecomment-4398655090),
[retained redesign plan](https://github.com/jlevy/tbd/blob/f113cef9c0cbaccea102c874422426d31ae98e02/docs/project/specs/active/plan-2026-05-07-docs-config-redesign.md).

- Q16 (`tbd-vb1d`) asks whether one bundle can combine several sources.
  It blocks Q17 on lockfile identity, Q18 on override provenance, and the implementation
  epic. A provisional source model can support an isolated prototype.
  Publishing the persisted lockfile contract calls for a final answer.
- Q20 (`tbd-j89q`) is tracked as an epic with six sub-decisions.
  Q20b records a preference for glob-only matching in prose.
  A query cannot tell whether that preference is a proposal, a working assumption, or
  the final choice.
- The tracker work supplies decisions with different costs.
  An inherited `spec_path` changes which beads mirror to Linear (`tbd-u25v`). Shared
  views and workspace-scoped labels affect other users, so that choice calls for a named
  human (`tbd-b7cy`). Enabling routine write-through to Linear (`tbd-9cf9`) is another
  decision about when an integration may change shared state.
  [Sync and traceability plan](plan-2026-08-14-external-sync-and-traceability.md).

A decision bead keeps the current answer and its approval state queryable, keeps options
and rationale in the description, and connects directly to the work that needs the
answer. The pilot can carry over existing proposals without asserting approval.
Recheck which questions are still outstanding and retain their bead IDs and tracker
links.

A separate review field keeps lifecycle status available for scheduling and tracker
mapping. Review grants provisional use of an existing outcome.
A decision kind adds the narrower invariant that completing the bead requires an answer.
The same dependency graph and review commands can then serve ordinary implementation
work and decisions.

### Kind barely affects behavior

Core logic is almost entirely kind-agnostic:

- `spec_path` is copied from any parent at creation (`create.ts`), not only from epics.
- Readiness (`readyIssueIds` in `lib/issue-selection.ts`) ignores kind.
  As a consequence, open unblocked epics appear in `tbd ready`.
- The web workmap groups by label prefix, not kind.
- The one behavioral use of kind is data, not code: the Linear selection default
  `kinds: ['epic']` (`IntegrationSelectSchema`), reached through the `linear: epics`
  policy grant.
- “Epics link to specs” is a docs convention in `plan-implementation-with-beads`.

The kind list itself was spelled out in seven places (the schema enum, stats, the web
board, the browser client twice, CLI help, and import), and `tbd list --help` had
drifted from the others.
Phase 1 replaces them with one registry.

### Format constraints

- Older f08 clients preserve unknown fields during ordinary edits and sync.
  They do not understand review transitions.
  Use a review-aware client for lifecycle changes on pending beads.
  A review-aware reader ignores pending review on a record already closed by an older
  client. If an older client closes and reopens before an upgrade, the surviving review
  field can still look like an intentional pending review.
- `kind` is a closed `z.enum`. An f08 client that reads `kind: decision` fails to parse
  the file, warns, and skips it (`listIssues` in `file/storage.ts`). The bead disappears
  for that client along with its `blocks` edges, so the work it gates looks ready.
  A new kind value therefore needs a format bump.
- The candidate f09 is reserved for native comments, behind an explicit activation
  sequence that is not complete (`docs/tbd-format-versioning.md`).

### The tracker slot model has “in review”

The tracker distinguishes `in_review` from other `in_progress` states through a
refinement record (`integrations/core/slots.ts`). Mapping that slot to native `review`
needs a round-trip rule for user edits.
Native review also releases dependencies, so a tracker column move cannot be assumed to
authorize it.

## Design

### Principle: behavior keys on fields and structure, not kind

Kind may influence behavior only in these ways:

1. **Docs and templates:** Conventions such as “epics reference a spec” or the decision
   description template.
2. **Defaults in config:** Such as the Linear selection’s `kinds`.
3. **Traits in one table:** A small, fixed set of booleans that code reads by trait
   name, never by kind name.
   Unknown kinds get the default row.

No `kind === '…'` conditionals elsewhere.
Universal mechanisms (status, hold, resolution, review, `blocks` edges, parents,
`spec_path`, `docs`, `refs`) work the same for every kind.

`KNOWN_KINDS` (`lib/kinds.ts`) is the one kind list.
The trait table lives beside it and arrives with its first consumer, the `decision` kind
in Phase 2, with two traits:

| Trait | Meaning | `decision` | Others |
| --- | --- | --- | --- |
| `ready` | Open, unblocked beads of this kind appear in `tbd ready` | false | true |
| `answerable` | Pending review and completed closure both require a nonblank `answer` | true | false |

Epics keep `ready: true` to avoid an unrelated behavior change; see Settled for Phase 1.

### The `review` field (all kinds)

`review: pending` means an outcome exists and awaits sign-off.
It is distinct from PR review: a bead whose PR awaits review can be put in review so
that work depending on it proceeds, but the field records sign-off on any outcome, a
tentative decision included.

- **Validity:** Only on a bead that is not closed (a schema refinement, like `hold`).
- **Request:** `tbd review request` sets `review: pending`, `status: in_progress`
  (matching the `in_review` slot decomposition), and `started_at` if unset.
  `tbd update --review` sets only the field.
- **Readiness:** A blocker releases the beads it blocks when it is `closed` **or**
  `review: pending` (`blockerReleases`, shared by `tbd ready`, `tbd blocked`, and the
  prime summary). This is the only readiness change.
- **Accept:** Clears `review` and closes the bead as completed.
  Signing off ends the work, so it also clears any hold.
- **Reject:** Clears `review`, returns the bead to `open`, appends the reason to
  `notes`, and lists dependents that may have built on the rejected outcome.
- **Impact listing:** Dependents reachable through `blocks` edges (transitively) whose
  status is `in_progress` or `closed` (`dependentsAtRisk` in
  `lib/issue-dependency-graph.ts`). It is computed from existing edges; v1 stores no
  per-dependent record of which outcome each one assumed.
- **Close:** A terminal write clears `review`. A concurrent close outranks a new request
  for review from a shared non-pending base.
  Rival dispositions reconcile with their closing metadata and use `review_changed_at`
  for ordering. The losing outcome is visible in the attic.
  A merge with ambiguous competing review transitions keeps dependents blocked.
- **Holds:** `review` and `hold` may coexist.
  A hold describes the bead’s own activity; `review` describes whether dependents may
  proceed. A schema rule forbidding the pair would catch no named failure and would force
  every hold-setting path, including tracker pulls, to clear `review`.

Putting a blocker into review authorizes provisional use across every outgoing `blocks`
edge. Where both kinds of work depend on the same choice, give final approval its own
blocker and attach it to the work that needs a settled answer.
Consider per-edge release rules only if the pilot exposes recurring cases that ordinary
dependency edges and explicit approval gates cannot express.

The field has one supported value.
A new value requires compatible reader behavior with conservative semantics or a format
boundary. Unknown-key preservation does not cover unknown values of a known enum.

### The `decision` kind

A decision is a bead whose deliverable is an answer:

```yaml
kind: decision
title: "Q20b: Glob-only matching, or keep auto-detection?"
status: in_progress
assignee: josh            # the accountable human decider
answer: "B: glob-only; no auto-detection"
review: pending           # tentative: dependents may proceed
decision_autonomy: tentative
dependencies:
  - type: blocks
    target: is-...        # an epic or task that needs this answer
```

Context, options, and rationale live in the description, from a template with Context,
Options, Recommendation, and Rationale sections.

The state is derived from the answer, review, status, and resolution.
The record validator requires a nonblank answer for `review: pending` or completed
closure, including a closed record whose absent resolution means completed.
Any edit that clears the answer must also clear the provisional or final state through
its authorized transition.

| State | Fields | Dependents |
| --- | --- | --- |
| Unanswered | no `answer`, not closed | blocked |
| Proposed | `answer`, no `review`, not closed | blocked |
| Tentative | `answer`, `review: pending` | released |
| Decided | closed, `resolution: completed`, `answer` | released |
| Moot | closed, `resolution: canceled` | released |
| Duplicate | closed, `resolution: duplicate`, `duplicate_of` | consumers that need the answer depend on the canonical question |

Parentage groups related questions and supplies policy scope.
Dependency edges express which answers other decisions, tasks, or epics need.
A parent decision can depend on the subset of its children required to settle it.

Approval belongs to the answer that was reviewed.
Changing an answer invalidates its provisional or final approval unless the action
explicitly authorizes the new answer.
If replicas record competing answers, reconciliation must preserve each answer’s own
approval evidence and surface the conflict.
Dependent work stays blocked until the conflict is resolved.
Phase 2 must specify and test this before activation.
Tracked in `tbd-bk8k`.

Rejecting a tentative answer or reopening a decided decision restores the blocker for
its direct dependents.
The impact report includes reachable in-progress or closed work that may need rework.
A downstream bead whose own direct dependencies still release may remain eligible.
Keep the prior answer and rationale visible as context.
Leave downstream records intact so their owners can decide whether to revise them.
Close a decision as moot when dependent work no longer needs its answer.
Before closing a duplicate or superseded decision, redirect any dependencies that still
need an answer to its replacement.

Use `assignee` for an accountable human decider and `delegate` for the acting agent,
consistent with the actor model.
If a decision is reserved for a named agent, bind the authorization to that stable agent
identity independently of the execution claim.
The decision must retain who authorized the current answer after claim release or sync.
Finalize the identity and provenance representation in Phase 2.

### Decision autonomy (scoped)

`decision_autonomy` says how much decision authority agents have.
It may be set on any bead:

| Value | Agents may | Effect on dependents |
| --- | --- | --- |
| `ask` | propose an answer only | stay blocked until the decider answers |
| `tentative` | answer tentatively (`review: pending`) | proceed on the tentative answer |
| `final` | answer finally | proceed |

The named decider may answer finally.
On an unassigned decision, an identified human operator may give final sign-off.
If the client cannot identify a human actor reliably, resolve the actor under the agent
grant. A fallback identity alone cannot confer human authority.

**Resolution, nearest wins:** The decision’s own field, then each ancestor up the
`parent_id` chain, then the repository’s `decisions` policy grant, then `ask`.

- A user can grant autonomy on an epic for a whole piece of work.
  Record the approved level and scope so other sessions see which work it covers.
- Set `ask` on a single decision and assign it to the human whose answer the work needs.
  A decision reserved for a named agent must use a stable agent identity and an explicit
  grant for that decision.

Resolution happens at read time, unlike `spec_path`, which is copied at creation.
Resolve the effective rule on existing descendants for each new action.
Reducing authority governs future approvals.
To revoke an existing answer, reject or reopen it explicitly so dependent owners can see
the impact.

Only explicit authorization can increase effective autonomy, name or replace a decider,
or reparent a decision into a more permissive scope.
Apply that check to generic edits as well as the decision command.
Record who granted the scope and which actions it permits.
A recommendation, issue note, or agent-written assignment is data and cannot grant
authority.

**Repository default:** A new policy grant, `decisions`, with values `ask`, `tentative`,
and `final`. Unanswered and revoked: `ask`. Recommended: `tentative`. Granting records
`tentative`. It is appended last in `POLICY_NAMES`, per the ordering rule there.
Like every grant, it is consent for agents; the engine (sync, merge) never reads it.

**CLI transitions.** Every command that changes a decision’s answer or releases its
dependents uses the same transition check.
Requesting review is a tentative authorization.
Accepting the review or closing an answered decision is final authorization.
Apply the same rules to `tbd decide`, `tbd review`, `tbd update`, `tbd close`, and
file-based edits. A refusal names the accountable decider and the scope that set the
rule. Storage and sync enforce record consistency independently.
These checks guide cooperating operators.

### Kind becomes open-valued (format bump)

Instead of adding `decision` to the closed enum, the bump changes `kind` to an open
string with known values, the pattern already used by `IssueDoc.role` and
`IssueRef.kind`. Unknown kinds render as written and take the default trait row;
`KNOWN_KINDS` keeps the known values and display order.
Adding another kind label with default behavior can be additive.
A new kind whose meaning requires older readers to withhold work or enforce a new
invariant needs a compatibility review and an activation boundary when those readers
cannot do so.

### Components

Phase 1:

- `lib/kinds.ts`: `KNOWN_KINDS`, display order, `isKnownKind`.
- `lib/schemas.ts`: `review`, its refinement, and the optional `review_changed_at`
  transition timestamp.
- `lib/issue-selection.ts`: `blockerReleases`.
- `lib/issue-dependency-graph.ts`: `dependentsAtRisk`.
- `lib/issue-query.ts`: the `review` filter and its CLI rendering.
- `lib/issue-stats.ts`: `pendingReview`.
- `cli/commands/review.ts`; `update`, `list`, `close`, `blocked`, `stats`, and `prime`
  changes.
- `file/git.ts`: the `review` merge strategy.
- `cli/web/board.ts`, `web/core.ts`, `web/client.ts`, `web/styles.css`: the web filter.

Phase 2:

- `lib/schemas.ts`: `answer` and `decision_autonomy`; open-valued `kind`.
- `lib/kinds.ts`: the trait table and `traitsFor(kind)`, read by `issue-selection.ts`.
- `lib/decision-autonomy.ts`: nearest-wins resolution and the allowed-action check.
- `lib/policy-grants.ts` and `docs/guidelines/agent-policy-grants.md`: the `decisions`
  grant.
- `cli/commands/decide.ts`; `create`, `update`, `show`, `blocked`, and `ready` changes.
- `integrations/linear/mapping.ts` and `integrations/core/slots.ts`: review mapping.
- `tbd-format.ts` and `docs/tbd-format-versioning.md`: the format bump.

### API Changes

CLI, Phase 1:

- `tbd review request <ids...>`, `tbd review accept <ids...> [--reason]`, and
  `tbd review reject <ids...> --reason "…"`, for any kind.
- `tbd update --review pending|none`.
- `tbd list --review pending`.
- `tbd close` clears `review`.
- The prime summary line and `tbd stats` report beads pending review.
  (`tbd status` has no issue counts.)

CLI, Phase 2:

- `tbd create "…" --type decision [--assignee <who>] [--autonomy ask|tentative|final]`
  writes the decision template into the description.
- `tbd decide <id> --answer "…" [--propose | --tentative] [--rationale "…"]`. With
  neither flag the answer is final and the decision closes as completed.
  Refuses when the effective autonomy does not allow the action.
- `tbd update --answer` and `--autonomy`; `tbd list --type decision`.
- `tbd ready` adds a footer when beads are blocked only by unanswered or proposed
  decisions, pointing to them.
- `tbd blocked` and `tbd show` name a blocking decision’s state and decider.
  `tbd show` on a decision prints the effective autonomy and the bead that set it.
- The prime summary line and `tbd stats` report decisions awaiting an answer.

Web (read-only, per the viewer contract in `docs/development.md`):

- Phase 1: the type chooser’s options come from `KNOWN_KINDS`, and a “pending review”
  filter works for all kinds, with its equivalent CLI command
  (`tbd list --review pending`) in the existing tooltip.
- Phase 2: kind filter options also include kinds present in the served data; decision
  rows show the answer inline with a derived-state badge (Proposed, Tentative, Decided),
  following the design-system inventory at the top of `styles.css`; blocked rows name
  the blocking decision and its state.

Linear:

- In Review, Done, Canceled, and Duplicate can change whether native dependencies
  release. A tracker column move alone cannot establish approval.
  Until the adapter can preserve the authorized answer or cancellation and its
  dependency semantics, surface conflicting inbound transitions for review and preserve
  the native gate.
- `answer` and the derived decision state ride in the attachment metadata and the
  managed block.
- Decisions follow the standard selection rules.
  A decision can qualify by configured kind, active spec, or an enabled existing link.
  Check effective selection when piloting the new kind in repositories that mirror by
  spec.

## Implementation Plan

Two phases, split at the format boundary.

### Phase 1: Review state and kind consolidation (f08, no bump)

- [x] `lib/kinds.ts` with `KNOWN_KINDS` and display order; every kind list derives from
  it (schema, stats, board, web core and client, CLI help, import).
- [x] `review` field, schema refinement, and merge strategy.
- [x] Readiness: release on `review: pending`, through one `blockerReleases` predicate.
- [x] `tbd review request|accept|reject` with the impact listing; `tbd update --review`;
  `tbd list --review`; `tbd close` clears review.
- [x] Pending-review counts in the prime summary and `tbd stats`.
- [x] Docs: README, CLI manual, design doc, prime doc, and skill baseline.
- [ ] Web: pending-review filter and stats.

### Phase 2: Decisions (format bump)

- [ ] Open-valued `kind` and the format bump, coordinated with f09 (Open Question 2).
- [ ] Trait table; `decision` kind, `answer` and `decision_autonomy` fields, decision
  template.
- [ ] `lib/decision-autonomy.ts`; `decisions` policy grant and guideline update.
- [ ] `tbd decide`; decision support in `create`, `update`, `show`, `blocked`, `ready`.
- [ ] Linear review mapping (Open Question 1), answer, and state metadata.
- [ ] Web decision rows and blocked-by-decision display.
- [ ] Document decision creation, proposals, provisional and final approval, rejection,
  reopening, and authority resolution in `plan-implementation-with-beads`,
  `agent-policy-grants`, the CLI manual, the design and Prime references, and the skill
  baseline. Regenerate and verify the distribution and installed skill copies.
- [ ] Pilot: convert Q15–Q20 (with Q20a–f as child decisions), `tbd-9cf9`, `tbd-u25v`,
  and `tbd-b7cy`, recording the “Lean” choices as proposed answers.

## Testing Strategy

- **Unit:** Schema refinements (review on closed, autonomy values); readiness with
  pending-review blockers and, in Phase 2, the `ready` trait; nearest-wins autonomy
  resolution across parent chains, including cycles and missing parents; allowed-action
  checks for decider, other agent, and human actors; generic commands and file edits
  that would release work without a nonblank answer; impact listing over transitive
  edges and cycles. Verify that closing a duplicate leaves its former consumers blocked
  by an unanswered canonical decision.
- **Merge:** Concurrent review and close in Phase 1. In Phase 2, verify that provisional
  and final approvals stay bound to their answers across replicas and that unresolved
  competing answers keep dependents blocked.
  In Phase 1, verify that an offline close survives workspace import and that replaying
  an old approval does not undo a conservative reblock.
- **CLI:** `review`, `decide`, `ready` footer, `blocked`, `show`, `stats`, and `prime`
  output through the built binary; `policy show` with the new grant.
- **Compatibility:** Exercise an older f08 client’s ordinary edits and sync on a pending
  bead, and verify a review-aware client can still read a bead closed by the older
  client. In Phase 2, verify f08 fails closed on the bumped repository
  (`tests/cli-format-compatibility.tryscript.md`).
- **Web:** Filter and badge tests alongside the existing `web-*` and board tests.
- **Linear:** Slot projection and pull tests for the chosen review mapping.

## Rollout Plan

- Phase 1 ships in a normal release; the fields are additive under f08.
- Phase 2 follows the release sequencing in `docs/tbd-format-versioning.md`: publish the
  client before any repository is stamped.
- Pilot the dedicated decision kind on this repository’s existing decision records
  before teaching the shipped shortcuts to use `tbd decide`.

## Settled for Phase 1

These defaults let Phase 1 proceed.
Each is conservative and can be revisited.

- **Epics in `tbd ready`:** Unchanged in this plan; tracked as its own decision
  (`tbd-zdx4`).
- **Review with a hold:** Allowed; see “Holds” under the `review` field.

## Open Questions

These block Phase 2.

1. **Linear review mapping.** Linked pairs compare status through
   `slotVocabulariesAgree` (`integrations/core/sync-engine.ts`), which treats
   `in_progress` and `in_review` as the same position because a bead had no review
   field. An outbound-only projection of `review: pending` would therefore reach creates
   and the push-only mirror but never move an existing link already In Progress.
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
3. **Transition coverage.** Define one transition rule and test each entry point that
   can publish, approve, replace, or reopen an answer or increase the actor’s decision
   authority. The proposed default is to refuse disallowed CLI actions.
   A warning alone would still release dependents.
4. **Actor identity and approval evidence.** Define how the CLI identifies a human
   operator, how a decision can name one stable agent, and how the approval record keeps
   the authority attached to its answer.
   The derived `<harness>@<host>` fallback cannot prove any of these.
   [Actor axis and identity](plan-2026-08-18-actor-axis-and-identity.md).
5. **Scope by spec.** Start with the parent chain.
   It describes ownership, whereas `spec_path` can be inherited as documentation context
   and shared across scopes.
   Reconsider only if the pilot exposes a recurring need for a separate source of
   authority.
6. **Superseded decisions.** Link a later decision in the bead’s references so its
   rationale remains visible.
   Use `resolution: duplicate` when the beads track the same question.
   Introduce a typed supersession edge if a workflow needs to discover or traverse that
   relation.

## References

- `docs/tbd-format-versioning.md`: format bump rules and the f09 explicit-activation
  sequence
- `agent-policy-grants` guideline: policy grant definitions
- [PR review lifecycle and sub-agent delegation](plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md)
- [Tracker state model and Linear mapping](plan-2026-08-18-tracker-state-model-and-linear-mapping.md)
- [Actor axis and identity](plan-2026-08-18-actor-axis-and-identity.md)
- Existing decision beads: `tbd-ru5p`, `tbd-vb1d`, `tbd-a16i`, `tbd-ibvv`, `tbd-kz1r`,
  `tbd-j89q`, `tbd-9cf9`, `tbd-u25v`, `tbd-b7cy`

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
