---
title: Decision Beads and Review State
description: Add a review state that works for every bead kind and a decision kind built on it, whose answers release dependents only with a matching approval, keeping kind-specific behavior to one registry and trait table
author: Drafted with Claude Code for review
category: general
---
# Feature: Decision Beads and Review State

**Date:** 2026-11-30 (last updated 2026-12-02)

**Author:** Drafted with Claude Code for review

**Status:** The review lifecycle, structured decisions and agent consent policy are
implemented for Release A. Release A keeps setup and automatic migration on f08.
Already-stamped f09 repositories can author decisions.
Release B and the pilot remain separate milestones.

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
- **Phase 2** adds the `decision` kind, a structured `answer`, and an `approval` record
  that binds each release of dependents to the exact answer that was approved.
  It needs the f09 format boundary.
  Per-scope decision autonomy is deferred until the pilot shows a need for it.

### Which Decisions to Track

Record key decisions in beads by default when operator input or further review is likely
to matter. A decision can outlast the investigation or implementation that produced a
recommendation. Track those separately when their completion conditions differ.
A published format or a choice that changes shared external state can warrant a decision
bead. Record routine local choices in existing work notes when useful.

Until a repository is on f09, use a task bead for the decision.
Keep it open when it still needs an answer or prior approval.
Put an answer in review when it is ready for sign-off and the user has authorized
provisional use by all dependents.
Phase 2 gives the same workflow a dedicated kind, a structured answer, and an approval
record that tbd checks before it releases dependents.

## Goals

- Track open questions and their answers as beads that can block epics and tasks.
- Let agents keep building on a tentative answer while the decision stays visible for
  review, and show which work may have proceeded on an answer that was later rejected.
- Let a user say how much decision authority agents have, as consent that agents read
  (the `decisions` grant), and reserve a decision for a person by assigning it.
- Never release dependents on an answer nobody approved, whatever path wrote the record:
  a command, a merge, a tracker pull, or a hand edit.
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
- In clients released before Release A, `kind` is a closed `z.enum`. Such a client that
  reads `kind: decision` fails to parse the file, warns, and skips it (`listIssues` in
  `file/storage.ts`). The bead disappears for that client along with its `blocks` edges,
  so the work it gates looks ready.
  A new kind value therefore needs a format bump.
- f09 was reserved for native comments, behind an explicit activation sequence that is
  not complete (`docs/tbd-format-versioning.md`). This plan takes f09 and moves the
  native-comments candidate to f10. Compatibility is decided by position in
  `FORMAT_HISTORY`, so a universal format bump cannot sit behind an opt-in one.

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
in Phase 2; see Traits under the decision kind.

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
  prime summary). A bead pending review is not itself offered as ready work: its outcome
  exists, and its dependents are already proceeding on it.
  Readiness also selects the tracker’s Todo versus Backlog slot, so a mirrored bead that
  is open and pending review (reachable through `tbd update --review pending`) projects
  as Backlog, and `tbd changes` reports it leaving the ready set.
  The review mapping (`tbd-lvhn`) is what gives it the In Review slot.
- **Accept:** Clears `review` and closes the bead as completed.
  Signing off ends the work, so it also clears any hold.
- **Reject:** Clears `review`, returns the bead to `open`, appends the reason to
  `notes`, and lists dependents that may have built on the rejected outcome.
- **Impact listing:** Dependents reachable through `blocks` edges (transitively) whose
  status is `in_progress` or `closed` (`dependentsAtRisk` in
  `lib/issue-dependency-graph.ts`). It is computed from existing edges; v1 stores no
  per-dependent record of which outcome each one assumed.
  Every CLI write that returns a released bead to blocking prints it, not only `reject`:
  `tbd reopen`, `tbd update --status`, and `tbd update --review none`
  (`reblocksDependents` in `lib/issue-review.ts`; `cli/lib/review-impact.ts`). For those
  three it is advisory: an unreadable dependent is named and the write proceeds.
  Tracker pulls and sync merges can also re-block work; they print no report, and
  `tbd blocked` shows the result.
  The walk stops at an unstarted dependent, since work beyond it waited on it.
- **Close:** A terminal write clears `review`. A concurrent close outranks a new request
  for review from a shared non-pending base.
  A bead closed as `duplicate` releases its dependents only when its `duplicate_of` bead
  releases, following a chain; a missing target or a cycle blocks.
  `close --as duplicate` refuses a close that would wait on itself (a self-duplicate, a
  chain that leads back, or a target the bead blocks), and `tbd doctor` reports such a
  wait cycle when a merge or hand edit produces one.
  This is decided in `blockerReleases` at read time, so it covers dependents added after
  the close, merges, tracker pulls, hand edits, and duplicates closed before the change.
  Closing as `canceled` releases dependents: the work no longer needs the outcome.
  The options considered and the reasons for the choice are recorded in the design doc
  (`tbd-design.md` §7.1, Decision 8); the first implementation copied edges onto the
  canonical bead at close time, which review A on PR #354 showed covers only that one
  command at that one moment.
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
approval:                 # written by the transition that released dependents
  answer: "B: glob-only; no auto-detection"
  by: claude-code@vm      # attribution, not proof
  at: 2026-12-02T10:00:00.000Z
dependencies:
  - type: blocks
    target: is-...        # an epic or task that needs this answer
```

Context, options, and rationale live in the description.
The convention is a Context, Options, Recommendation, and Rationale outline, documented
in the shortcuts and the skill rather than written by `tbd create`.

**The state is derived** from the answer, the approval, review, status, and resolution.
One helper, `decisionState`, computes it for every surface.

| State | Fields | Dependents |
| --- | --- | --- |
| Unanswered | no `answer`, not closed | blocked |
| Proposed | `answer`, no `review`, not closed | blocked |
| Tentative | `answer`, `review: pending`, approval matches | released |
| Decided | closed as completed, approval matches | released |
| Moot | closed as `canceled` | released |
| Duplicate | closed as `duplicate`, `duplicate_of` | released when the canonical decision releases |
| Unapproved | pending or completed, approval missing or for another answer | blocked |

**Approval binds to the answer.** `approval` is an optional `{answer, by, at}` object.
Only the transitions that release dependents write it: `tbd review request`,
`tbd review accept`, `tbd close` as completed, and `tbd decide`. `blockerReleases` asks
one more question of a bead whose kind has the `answerable` trait: it releases when
pending or completed only if `answer` is nonblank and `approval.answer` equals it.
A canceled close releases, and a duplicate releases through its `duplicate_of` bead, as
for any kind.

This places the invariant in the read path, where it fails closed, instead of in the
record validator, where it would break sync.
`IssueSchema` is both the read schema and the write schema for merge replay
(`file/storage.ts`, `file/git.ts`), so a cross-field refinement there would make sync
throw on a record that a merge assembled from two individually valid sides.
Fields merge independently: with base open, one replica requesting review while another
edits the answer yields `review: pending` with an answer nobody approved.
Under the approval rule that record is simply blocked, as is a tracker pull of Done onto
an unanswered decision, a `tbd update --type decision` on closed work, and any hand
edit. `tbd doctor` identifies decisions whose approval does not match and files with
malformed approval or answer fields.
A reader that needs the whole dependency graph refuses an incomplete result when it
encounters such a file.

To confirm a pending or completed decision with missing or stale approval, supply its
current answer explicitly with `tbd update <id> --review pending --answer "…"` or
`tbd update <id> --status closed --answer "…"`. A metadata edit cannot confirm it.
Reject or reopen an unapproved decision before retyping it to a kind that releases on
review or completion alone.

Changing the answer of a tentative or decided decision through `tbd update --answer` is
refused with a hint to reject or reopen it first, since the change would silently revoke
the release. Rejecting a tentative answer or reopening a decided decision clears the
approval, restores the blocker for its direct dependents, and prints the impact report.
Keep the prior answer and rationale visible as context, and leave downstream records
intact so their owners can decide whether to revise them.
Close a decision as moot when dependent work no longer needs its answer.

Parentage groups related questions.
Dependency edges express which answers other decisions, tasks, or epics need.
A parent decision can depend on the subset of its children required to settle it.

Use `assignee` for the accountable decider and `delegate` for the acting agent,
consistent with the actor model.

### Traits

Two traits live in a table beside `KNOWN_KINDS`, read by trait name and never by kind
name. Unknown kinds take the default row.

| Trait | Meaning | `decision` | Others |
| --- | --- | --- | --- |
| `ready` | Open, unblocked beads of this kind appear in `tbd ready` | false | true |
| `answerable` | Release requires a nonblank `answer` with a matching `approval` | true | false |

Epics keep `ready: true` to avoid an unrelated behavior change; see Settled for Phase 1.
The tracker derives Todo versus Backlog from readiness
(`integrations/core/sync-engine.ts`), so the `ready` trait is read inside
`readyIssueIds` and nowhere else.

### Decision authority

v1 has no per-bead autonomy field.
Authority is expressed three ways, none of which tbd treats as a security boundary:

- **The `decisions` grant** says how far agents may go: `ask` (propose only),
  `tentative` (answer and request review), or `final` (answer and close).
  Unanswered means `ask`; recommended is `tentative`. Like every grant it is consent
  agents read, never a switch in tbd: the contract in `lib/policy-grants.ts` forbids
  gating engine behavior on a grant.
- **Assignment reserves a decision.** A decision with an `assignee` waits for that
  person; agents propose or answer tentatively, and the assignee accepts.
- **Attribution.** `approval.by` records `resolveAgentIdentity().name`. The resolution
  is total and self-asserted (flag, environment, session, or a derived
  `<harness>@<host>`), so it records who said they approved, not proof of a human.

**Deferred: scoped autonomy.** The original design had a `decision_autonomy` field
resolved nearest-wins up the parent chain, with CLI refusals guarding every path that
could raise authority.
It cannot verify the actor it constrains, and it forces decision checks into
`update --assignee`, `--parent`, and file edits.
If the pilot shows per-epic grants are needed, add the field as an additive key resolved
over the parent chain only; `spec_path` can be inherited as documentation context and
shared across scopes, so it is the wrong source of authority.

### Kind becomes open-valued (format bump)

Instead of adding `decision` to the closed enum, the bump changes `kind` to an open
string with known values, the pattern already used by `IssueDoc.role` and
`IssueRef.kind`. Unknown kinds render as written and take the default trait row;
`KNOWN_KINDS` keeps the known values and display order.
`--type` still validates against `KNOWN_KINDS`, so a typo cannot mint a kind.
Every consumer becomes tolerant: stats count unknown kinds instead of producing `NaN`,
the board and browser accept them as filters, and the integration config’s
`select.kinds` and inbound `as_kind` accept them.

The bump is required, and it is not only for `decision`. An f08 client silently skips a
bead with an unknown kind: one warning, exit status zero, and the bead disappears from
`tbd list` and `tbd ready` with its `blocks` edges, so the work it gates looks ready,
and `tbd doctor` misreports the repository as having lost issues.
Measured on 0.12.1. The bump turns that into a refusal to open the repository.

A decision cannot be created, and no bead can be retyped as one, until the repository’s
active format is f09. Adding another kind label with default behavior is additive after
the bump. A new kind whose meaning requires older readers to withhold work or enforce a
new invariant needs a compatibility review and an activation boundary when those readers
cannot do so.

### Components

Phase 1:

- `lib/kinds.ts`: `KNOWN_KINDS`, display order, `isKnownKind`.
- `lib/schemas.ts`: `review`, its refinement, and the optional `review_changed_at`
  transition timestamp.
- `lib/issue-selection.ts`: `blockerReleases`; readiness excludes pending review.
- `lib/issue-review.ts`: `reviewOutcome`, `reblocksDependents`,
  `recordReviewTransition`.
- `lib/issue-dependency-graph.ts`: `dependentsAtRisk`.
- `cli/lib/review-impact.ts`: the bounded closure read and the at-risk report.
- `lib/issue-query.ts`: the `review` filter and its CLI rendering.
- `lib/issue-stats.ts`: `pendingReview`.
- `cli/commands/review.ts`; `update`, `list`, `close`, `reopen`, `blocked`, `stats`, and
  `prime` changes.
- `file/git.ts`: the `review` merge strategy.
- `cli/web/board.ts`, `web/core.ts`, `web/client.ts`, `web/index.html`: the web filter
  and the pending-review count.

Phase 2:

- `lib/tbd-format.ts` and `docs/tbd-format-versioning.md`: f09 readable, then the
  target.
- `lib/schemas.ts`: open-valued `kind`; `answer` and `approval`.
- `lib/kinds.ts`: the trait table and `traitsFor(kind)`.
- `lib/issue-selection.ts`: the approval rule in `blockerReleases`; the `ready` trait.
- `lib/issue-review.ts`: the decision transition rule inside `recordReviewTransition`,
  which every lifecycle writer already calls (close, reopen, review, update, and the
  tracker sync engine); `decisionState`.
- `lib/policy-grants.ts` and `docs/guidelines/agent-policy-grants.md`: the `decisions`
  grant.
- `cli/commands/decide.ts`; `create`, `update`, `close`, `review`, `show`, `list`,
  `stats`, `prime`, and `doctor` changes.

### API Changes

CLI, Phase 1:

- `tbd review request <ids...>`, `tbd review accept <ids...> [--reason]`, and
  `tbd review reject <ids...> --reason "…"`, for any kind.
- `tbd update --review pending|none`.
- `tbd list --review pending`.
- `tbd close` clears `review`. `tbd close --as duplicate` writes nothing else; the
  duplicate releases through its `duplicate_of` bead.
- `tbd reopen` and `tbd update` print the impact report when they block dependents again
  (`at_risk` in JSON, present only when nonempty, and in the `--dry-run` preview); a
  dependent record the advisory report cannot read is listed in `at_risk_unreadable`.
- `tbd update --status` moving work out of `closed` clears the terminal fields, as
  `tbd reopen` does.
- The prime summary line and `tbd stats` report beads pending review.
  (`tbd status` has no issue counts.)

CLI, Phase 2:

- `tbd create "…" --type decision [--assignee <who>]`, refused below f09.
- `tbd decide <id> --answer "…" [--propose | --tentative] [--reason "…"]`. With neither
  flag the answer is final and the decision closes as completed.
  `--propose` records the answer only; `--tentative` also requests review.
  A thin wrapper over the same transitions as the flags below.
- `--answer` on `tbd update`, `tbd review request`, and `tbd close`.
- `tbd list --type decision`.
- `tbd show` on a decision prints its derived state, answer, and approval.
- The prime summary line and `tbd stats` report decisions awaiting an answer.
- `tbd doctor` reports decisions whose released state lacks a matching approval.

Web (read-only, per the viewer contract in `docs/development.md`):

- Phase 1: the type chooser’s options come from `KNOWN_KINDS`; an “in review” filter
  works for all kinds, with its equivalent CLI command (`tbd list --review pending`) in
  the existing tooltip; the stats panel shows the pending-review count.
- Phase 2: the kind filter accepts unknown kinds; decision rows show the answer inline.
  Deferred: derived-state badges and naming the blocking decision on blocked rows.

Linear:

- Deferred (`tbd-lvhn`). tbd is authoritative for `review`, and inbound never sets it.
- A tracker Done already closes a bead and clears its review (`applyBeadPatch` in
  `integrations/core/sync-engine.ts`). That remains sign-off for ordinary kinds.
  For decisions it cannot be: the tracker caller writes no approval, so a pulled Done on
  a decision with no approved answer leaves its dependents blocked until someone
  approves the answer in tbd.
  A pulled Done on a tentatively approved decision keeps its approval: its dependents
  were already released on that answer, and the approval still names who released them.
  A tracker move to Canceled or Duplicate that would release a blocked decision reports
  a sync failure. Record the disposition in tbd before syncing again.
- Decisions follow the standard selection rules.
  This repository selects epics, beads with active specs, and previously linked beads.
  A decision can therefore mirror through its spec or an existing link.

## Implementation Plan

Phase 1 completes on f08. Phase 2 is a stack of four layers above it, ordered by
dependency; each layer builds and passes tests on its own.

### Phase 1: Review state and kind consolidation (f08, no bump)

- [x] `lib/kinds.ts` with `KNOWN_KINDS` and display order; every kind list derives from
  it (schema, stats, board, web core and client, CLI help, import).
- [x] `review` field, schema refinement, and merge strategy.
- [x] Readiness: release on `review: pending`, through one `blockerReleases` predicate.
- [x] `tbd review request|accept|reject` with the impact listing; `tbd update --review`;
  `tbd list --review`; `tbd close` clears review.
- [x] Pending-review counts in the prime summary and `tbd stats`.
- [x] Docs: README, CLI manual, design doc, prime doc, and skill baseline.
- [x] Readiness excludes beads that are themselves pending review (`tbd-j4qt`).
- [x] The impact report on every write that blocks dependents again (`tbd-zk7e`).
- [x] A duplicate releases through its canonical bead, at read time (`tbd-cseg`; design
  doc Decision 8).
- [x] Web: pending-review filter and stats (`tbd-ncbs`).

### Phase 2: Decisions (format bump)

- [x] **Layer 2 (Release A content):** f09 readable while the migration target stays
  f08; open-valued `kind` with tolerant consumers; the native-comments candidate
  renumbered to f10 (`tbd-q0od`).
- [x] **Layer 3:** `decision` in `KNOWN_KINDS` and the trait table; `answer` and
  `approval`; the approval rule in `blockerReleases`; approval cleared in
  `recordReviewTransition` and written by `approveDecisionRelease` on CLI release
  transitions (`close`, `review request|accept`, `update`); `tbd update --answer`;
  refusal of a kind outside f08 below f09 (`kindAllowedOnFormat`) (`tbd-k355`,
  `tbd-bk8k`).
- [x] **Layer 4:** `tbd decide`, `--answer` on `review request` and `close`,
  `decisionState` in `show`, `list`, `stats`, and `prime`, the doctor check, and the
  answer inline on web rows (`tbd-he2w`). `--answer` takes one ID on every command and
  refuses rather than skips when a skip would drop a new answer.
  Stats and prime count open decisions that still hold their dependents as `undecided`.
- [x] **Layer 5:** the `decisions` grant; `agent-policy-grants`, the CLI manual, the
  design and prime references, and the decision kind in the skill as an option on f09
  repositories; regenerated skill copies (`tbd-bhor`). The skill’s default
  recommendation stays the task-bead convention until the pilot.
- [ ] **Release B:** at least 14 days after Release A is published, move
  `CURRENT_FORMAT` to f09, re-pin `tbdFallbackVersion` to Release A, add the
  old-client-fails-closed case to the format compatibility tryscript, and stamp this
  repository (`tbd-m16t`).
- [ ] **Pilot:** convert Q15–Q20 (with Q20a–f as child decisions), `tbd-9cf9`,
  `tbd-u25v`, and `tbd-b7cy`, recording the “Lean” choices as proposed answers
  (`tbd-bwvs`).

## Testing Strategy

- **Unit:** Schema refinements (review on closed); readiness with pending-review
  blockers and pending beads themselves; `blockerReleases` for answerable kinds across
  every row of the state table, including an answer edited after approval; the `ready`
  trait; stats and filters with unknown kinds; impact listing over transitive edges and
  cycles.
- **Merge:** Concurrent review and close in Phase 1. In Phase 2, the answer/approval
  race (one replica requests review while another edits the answer) and the workspace
  import path with an approximate base must both leave dependents blocked.
  In Phase 1, verify that an offline close survives workspace import and that replaying
  an old approval does not undo a conservative reblock.
- **CLI:** `review`, `decide`, `close --as duplicate`, `reopen`, `update`, `show`,
  `stats`, `prime`, and `doctor` through the built binary; the refusal to create a
  decision below f09.
- **Tracker:** a pulled Done on a decision does not release its dependents.
- **Compatibility:** Exercise an older f08 client’s ordinary edits and sync on a pending
  bead, and verify a review-aware client can still read a bead closed by the older
  client. At Release B, verify f08 fails closed on the bumped repository
  (`tests/cli-format-compatibility.tryscript.md`).
- **Web:** Filter and stats tests alongside the existing `web-*` and board tests.

## Rollout Plan

- Phase 1 ships in a normal release; the fields are additive under f08.
- **Release A** ships layers 2–5: f09 is readable, but the migration target and the
  fresh-repository default stay f08. Repositories already stamped f09 can create
  decisions. Others use the task convention and stay on f08. `tests/tbd-format.test.ts`
  requires the published `tbdFallbackVersion` to read `CURRENT_FORMAT`, which is why the
  target cannot move in the same release.
- **Release B** moves the target to f09 once Release A has been published for at least
  14 days (the package-age rule in `SUPPLY-CHAIN-SECURITY.md`) and pins the fallback to
  it. Follow `docs/tbd-format-versioning.md`: publish the client before any repository is
  stamped.
- Pilot the decision kind on this repository’s existing decision records before teaching
  the shipped shortcuts to use `tbd decide` by default.
  Release A documents the kind as available on f09 repositories; the default in
  `plan-implementation-with-beads` and the skill’s Record Key Decisions section changes
  after the pilot reports.

## Settled for Phase 1

These defaults let Phase 1 proceed.
Each is conservative and can be revisited.

- **Epics in `tbd ready`:** Unchanged in this plan; tracked as its own decision
  (`tbd-zdx4`).
- **Review with a hold:** Allowed; see “Holds” under the `review` field.

## Settled for Phase 2

Resolved on 2026-12-02. The first three were decided by the repository owner; the rest
were proposed in the design review and await sign-off in their beads.

1. **Scope of decision authority:** no per-bead autonomy field in v1; see Decision
   authority (`tbd-99nc`, moot).
2. **Format coordination:** take f09 now; native comments move to f10 (`tbd-48pu`).
3. **Linear review mapping:** deferred out of this work (`tbd-lvhn`).
4. **Actor identity and approval evidence:** attribution only; no human detection and no
   new actor flag. `--as` already means the resolution on `close` and the actor on
   `start` (`tbd-asep`).
5. **Transition coverage:** refuse, through one rule in `recordReviewTransition`, and
   make safety independent of the refusal through the approval rule (`tbd-s14o`).
6. **Superseded decisions:** a ref or note plus `resolution: duplicate`, with no typed
   edge; a duplicate releases through its canonical bead at read time, chosen by the
   repository owner over a close-time edge copy (`tbd-s8la`; design doc Decision 8).
7. **Tracker sign-off:** a pulled Done remains sign-off for ordinary kinds and cannot
   release a decision (`tbd-33j9`).

## Open Questions

1. **Epics in `tbd ready`** (`tbd-zdx4`).
2. **Review reject and the claim.** `reject` reopens the bead but leaves `delegate` set,
   so the rejected work is open yet not ready (`tbd-f0bh`).
3. **Linear review mapping** (`tbd-lvhn`). The candidate rule: pulling a started column
   other than In Review onto a pending bead clears `review`, which re-blocks dependents;
   pulling In Review is a refinement only.

## References

- `docs/tbd-format-versioning.md`: format bump rules and the explicit-activation
  sequence, now for the f10 native-comments candidate
- `agent-policy-grants` guideline: policy grant definitions
- [PR review lifecycle and sub-agent delegation](plan-2026-09-16-pr-review-lifecycle-and-agent-delegation.md)
- [Tracker state model and Linear mapping](plan-2026-08-18-tracker-state-model-and-linear-mapping.md)
- [Actor axis and identity](plan-2026-08-18-actor-axis-and-identity.md)
- Existing decision beads: `tbd-ru5p`, `tbd-vb1d`, `tbd-a16i`, `tbd-ibvv`, `tbd-kz1r`,
  `tbd-j89q`, `tbd-9cf9`, `tbd-u25v`, `tbd-b7cy`

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
