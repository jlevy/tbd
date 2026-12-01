# Feature: Markdown Plans Linked to Beads

**Date:** 2026-01-20 (last updated 2026-11-30)

**Status:** In Review.
Proposed commands and storage are unimplemented.

## Purpose and Current Workflow

A plan explains the work in an order people can read, while beads track its execution,
relationships, and review state.
Creating those beads and updating a plan’s checkboxes by hand makes it easy to duplicate
tasks or report stale progress.

The current workflow uses `tbd shortcut plan-implementation-with-beads` to create an
explicit epic and its children, linked through `spec_path`. `tbd list --spec <path>`
reports the linked work.
These commands remain the operational route until the proposed `tbd plan` commands pass
the implementation and release gates below.

This design adds repeatable creation from ordinary Markdown and a projection of bead
progress back into the document.
The beads own lifecycle, dependencies, assignments, and review outcomes.
The plan supplies new task titles and their initial nesting.

The proposal resolves the design findings from
[PR #21](https://github.com/jlevy/tbd/pull/21) by isolating one specification, defining
recovery before mutation, and treating an explicit unresolved bead reference as an
error.

## Document and State Model

### Markdown and Identity

A plan is a UTF-8 Markdown file under the repository root, with its existing filename
and extension. Creation adds a versioned `tbd_plan` frontmatter entry and hidden
annotations to task-list items.
Other frontmatter, prose, whitespace, line endings, links, and code examples are
preserved through edits limited to recorded source spans.

```markdown
---
tbd_plan:
  version: 1
  root: is-01m8qm7y8rw4sx4hca2yqcgpad
---
# OAuth Implementation

## Backend

- [x] Configure the provider <!-- tbd:is-01m8qm7y8rw4sx4hca2yqcgpae -->
- [ ] Implement token refresh <!-- tbd:is-01m8qm7y8rw4sx4hca2yqcgpa0 -->
  - [ ] Add expiry handling <!-- tbd:is-01m8qm7y8rw4sx4hca2yqcgpa1 -->
```

The root is one epic created from the first H1. A missing or empty H1 is an error.
Each supported task-list item creates a task bead.
A nested task belongs to its nearest enclosing task, and every other task belongs to the
root epic. Headings supply context for the task description and diagnostics.
They create no additional beads.
The epic’s lifecycle is managed through ordinary tbd commands.

An unbound document must have no tbd annotations.
Existing annotations require valid `tbd_plan` metadata so creation cannot guess which
plan owns them.

The annotation contains the immutable internal `IssueId` accepted by the existing
schema. Public IDs are resolved for CLI output and human operations.
This preserves references when a display prefix changes or a short-ID collision is
reconciled during sync.
An item has at most one annotation, and an ID appears at most once per plan.

Use the existing `marked` dependency to recognize Markdown structure and code blocks.
The implementation must prove that its source-span adapter identifies the exact checkbox
marker and trailing annotation before applying an edit.
It must reject ambiguous spans, malformed tbd annotations, unsupported marker syntax,
and conflict markers before mutation.
Text inside code blocks, inline code, and ordinary HTML comments is never imported as a
task.

Task titles use the plain text of the first task paragraph, preserving code contents and
link labels. They must pass the existing title validator.
Continuation paragraphs and enclosing heading context become the initial description.
Later title or nesting changes in the plan produce diagnostics and require explicit bead
updates.

### Ownership and Existing Schema

Each new bead has `spec_path` set to the repository-relative plan path.
`parent_id`, `child_order_hints`, `status`, and lifecycle timestamps use the current
schema and shared mutation helpers.
The plan extension stores only creation ownership.

```yaml
extensions:
  plan:
    version: 1
    root: is-01m8qm7y8rw4sx4hca2yqcgpad
    operation: 01m8qm7y8rw4sx4hca2yqcgpa2
```

The root points to itself.
`operation` is the creation operation’s stable ULID, shared by its newly created beads
and the recovery journal.
Existing tracker extensions and other metadata survive all edits.

A source annotation must resolve to a bead whose plan root, `spec_path`, and expected
parent match the document.
A valid ID belonging to another plan is an error.
Moving a plan requires updating its linked `spec_path` values explicitly before resuming
plan operations. Removing an item leaves its bead intact and produces a removed-item
diagnostic. Re-adding an existing task requires restoring its annotation.
Creation checks the complete inventory of tasks owned by that root and `spec_path`,
including tasks whose annotations are absent from the document.

### Checkbox Projection

GitHub-compatible `[ ]` and `[x]` are the supported markers.
`[x]` means a bead closed with resolution `completed`, including legacy closed beads
with an absent resolution.
Every other state projects to `[ ]`. Uppercase `[X]` is accepted and normalized when its
marker is next changed.

`tbd plan status` reports the full status, resolution, hold, review state, and readiness
beside each public ID. A closed canceled or duplicate bead therefore remains
identifiable even though its checkbox is unchecked.
A pending review remains unchecked until accepted.
The existing readiness calculation determines whether dependents may proceed.

Creation initializes an unannotated checked item as closed and completed, with the same
timestamps and invariants as an ordinary close.
An unchecked item starts open.
Once an item is annotated, editing its checkbox never changes its bead.

## Command Behavior

All four commands support the established global output and dry-run conventions.
`--json` emits one result document, with diagnostics on the appropriate output channel.
Use the existing validation and operational exit-code conventions.

| Proposed Command | Behavior |
| --- | --- |
| `tbd plan create <file>` | Bind an unbound plan and create its root and tasks, or add genuinely unannotated tasks to a bound plan. Resume an interrupted creation for the same file. |
| `tbd plan sync <file>` | Project current completion markers into an already bound plan. Report unannotated items without creating beads. |
| `tbd plan status <file>` | Read the current bead state and report marker changes, untracked or removed items, title or parent drift, and pending recovery. |
| `tbd plan validate <file>` | Check document syntax, supported version, unique annotations, reference resolution, ownership, and hierarchy. `--strict` also fails on drift warnings. |

### Validation Before Writes

`create` and `sync` validate the whole document and every explicit reference before
starting a new mutation.
Malformed, unresolved, duplicated, or foreign IDs fail the operation, even if other
items could be processed.

Before allocating IDs in a bound plan, `create` compares its annotations with the
complete local inventory of tasks owned by the root and `spec_path`. If unannotated
entries coexist with unreferenced owned tasks, creation fails with both sets of source
locations and bead IDs.
Deleting an annotation can produce this state just as removing one task and adding
another can. Titles and positions cannot establish which identity the operator intended.

The operator must restore each lost annotation or explicitly acknowledge intentional
removals with a repeated `--ack-removed <id>` option on `create`. Resolve these
arguments through the existing ID resolver and require their immutable ID set to equal
the complete set of unreferenced owned tasks.
An unresolved, foreign, still-referenced, or omitted ID fails validation before any
allocation. This acknowledgment permits new identities for the remaining unannotated
entries and leaves every removed task intact.
It applies only to that invocation and its recorded recovery operation.
Each later creation with unreferenced owned tasks and new entries requires the same
explicit reconciliation, including newly removed tasks.
A fully annotated plan with only intentional removals remains a no-op with diagnostics.
`sync` reports these omissions and projects only its valid references.

The only exception to unresolved references is recovery of IDs reserved by the exact
pending journal for that source and operation.
A filename match alone cannot grant this exception.
The immutable journal records, ownership metadata, and source fingerprint must agree.
An incomplete or unrecognized journal is an operational error.

An unbound file whose `spec_path` already belongs to a plan root in the local bead store
fails with that root’s ID and recovery guidance.
It cannot silently start a second import after its annotations were lost.

### Local Effects and Previews

Plan commands operate locally.
Remote bead exchange remains an explicit `tbd sync`, and the edited plan is committed
through the project’s normal Git workflow.
A failed remote push after creation is handled by ordinary sync recovery and never
restarts creation.

Read-only commands and every dry run use the existing inspection path without
initializing or repairing the data worktree, acquiring a writer lock, allocating IDs,
creating a journal, or refreshing docs.
They report missing prerequisites.
A preview identifies new entries by source location, without promising final IDs.

Files must be regular, uniquely linked files beneath the repository root.
Reject symlinks, paths through symlinked ancestors, files outside the root, and Git
conflict markers. A source mutation preserves file permissions and uses an atomic
replacement in its directory.
It neither renames the source nor deletes an original input file.

## Recovery and Concurrency

### Durable Intent

Creation spans the plan file and bead storage.
Its supported guarantee is recoverable completion after process interruption, with
partially created beads reported explicitly.

Before publishing any mapping, bead, or annotation, persist a versioned journal under
`$GIT_COMMON_DIR/tbd/plan-operations/<operation-id>.json`. The journal records a logical
plan key consisting of the canonical Git common directory and the normalized
repository-relative source path.
Normalize path separators and dot components, reject root escapes, and coalesce
spellings that the repository filesystem treats as aliases.
This key identifies an unbound plan across linked worktrees before its root bead exists.

Record the canonical worktree and source paths separately to authorize recovery writes.
The journal also records initial source bytes and content fingerprint, plan root,
reserved internal and public IDs, initial issue records, hierarchy, intended annotated
output, and the validated set of acknowledged removed task IDs.
Source snapshots are needed to recover a failed final write and to detect intervening
edits.

Publish the journal atomically and flush it before data writes.
Use the repository’s filesystem primitives where they provide the required guarantees.
Implement and test any additional flush or no-clobber behavior explicitly, including
platform support. If durable intent cannot be established, creation stops before
publishing any bead.

Loading a journal validates its version, operation ID, bounded contents, and
relationship to the current repository, worktree, source, and allowed data paths.
Paths stored in a journal cannot authorize writes outside those roots.
Reject symlinked recovery paths and unexpected file types.
A missing source or a corrupt journal requires explicit repair and retains all available
evidence.

### Ordered Writes and Replay

Hold the existing shared data-sync writer lock through validation, journal publication,
issue publication, and plan publication.
Before allocating IDs, derive the logical plan key and inspect all pending journals in
the common directory for that key and any known plan root.
A match reserves the plan for its existing operation, including an unbound source with
no mappings or root bead yet.
Resume only after validating the recorded original worktree and source, or report the
operation ID and recovery path.
The lookup key alone cannot authorize writing to the invoking worktree’s copy.

1. Validate source and store, reserve admission under the shared lock through the
   pending-operation check, and reconcile the owned task inventory and removal
   acknowledgments. Allocate all identities once and persist the complete journal, which
   durably reserves the logical key before any data write.
2. Merge reserved mappings into the latest mapping store and persist them before issue
   files. Each internal ID keeps its identity.
   A public-ID collision discovered on replay is resolved with the existing mapping
   logic and recorded in the journal.
3. Publish the root and task files in parent-before-child order.
   An existing issue is reusable only when its internal ID and creation ownership match
   the journal. Preserve subsequent lifecycle and content changes on matching issues.
   Unexpected contents or ownership cause a conflict instead of an overwrite.
4. Add missing child-order hints idempotently, preserving other children and their
   ordering. A conflicting parent or spec change is reported for explicit resolution.
5. Re-read the source immediately before publication.
   It must match either the saved input or the intended published output.
   A different source retains the journal and reports the created IDs, original snapshot
   location, and conflict.
6. Atomically publish the journal’s exact annotated output.
   Creation preserves the saved markers, including any that became stale while
   recovering. Report those differences and use `sync` afterward to project current bead
   completion.
7. Verify the published source and the complete ID-to-issue relationship, then mark the
   operation complete and remove its recovery journal durably.

Re-running `create` with the same unchanged input resumes the same operation and IDs.
A crash after successful publication but before cleanup recognizes the recorded output
and only completes outstanding verification and cleanup.
Once complete, re-running `create` on a fully annotated plan is a no-op.

A failing command exits nonzero and returns the operation ID, created IDs, remaining
steps, and recovery path.
It never claims rollback after a bead became visible.
Reserved mappings are additive.
Recovery must handle ordinary tbd commands, including sync and doctor, running after an
interruption without deleting successful user edits.

`sync` changes only one plan file.
It uses the same source checks and atomic replacement but needs no creation journal.
Unknown or mismatched references block the whole write.

### Writer Boundaries

The shared lock serializes cooperating tbd processes in linked worktrees.
Admission uses the same logical key for the same repository-relative path in every
linked worktree, including the first import of an unbound plan.
Different branches or source bytes at that key still conflict with a pending operation.
A conservative path-alias collision also blocks admission and reports the existing
operation.
These cases require completing or explicitly repairing that operation before a
new import can proceed.
Recovery uses the recorded canonical paths and fingerprint, and preserves the other
worktree’s source. Bound plans additionally check the root identity so a path change
cannot evade an incomplete operation.

An editor or a tool that ignores the lock can still race the final filesystem rename.
The source fingerprint detects completed intervening edits, and operators must avoid
concurrent editing during publication.
The implementation must not claim a filesystem compare-and-swap guarantee that the
platform does not provide.

Separate clones have no shared lock.
The initial binding must be completed and both the annotated plan and bead state
exchanged before another clone creates tasks for that plan.
Independently importing an unbound document in two offline clones creates conflicting
plan roots that require explicit reconciliation.
Validation must expose that conflict after exchange and prevent automatic reassignment
or deletion.

## Design Rationale and Implementation Gates

### Scope Decisions

Ordinary Markdown and the existing parser keep planning independent of a separate form
runtime and its field conventions.
Hidden internal IDs provide stable identity while the CLI presents public bead IDs.
A root epic and checkbox tasks follow the existing planning workflow, and headings can
be reorganized without manufacturing lifecycle transitions for section titles.

Two-state checkbox projection fits ordinary Markdown viewers.
Detailed status remains available through tbd, including review and hold axes that
cannot fit a five-state checkbox mapping.
Creation and progress projection have separate commands so a routine refresh cannot
unexpectedly create new work.

Automatic title, parent, or dependency reconciliation, plan deletion or pruning, watch
mode, cross-plan task sharing, and agent scheduling are outside the initial command
contract. Existing bead commands continue to manage these operations.

### Implementation Sequence

- [ ] Implement the source-span parser and validation as pure operations, with fixtures
  covering supported Markdown and preserved content.
- [ ] Add the read-only `status` and `validate` commands using existing context,
  lifecycle, ID, and readiness helpers.
- [ ] Implement and test the durable journal and resumable writer, including the
  interactions with existing mapping reconciliation, sync, and doctor.
- [ ] Add `create` and marker-only `sync` through the normal CLI entry points.
- [ ] Document installed command help, the CLI manual, and the planning shortcut only
  after the implementation is available.
  Update skill routes and tests consistently.
- [ ] Run package and compatibility proofs and apply the repository’s normal review and
  release workflow.

The plan metadata and journal need explicit version checks.
Before shipping, prove that current f08 clients preserve `extensions.plan` during
ordinary edits and sync, and that their maintenance commands leave pending recovery
safe.
If a format boundary is needed, follow the existing format-versioning and migration
rules with an upgrade plan.
This specification itself adds no package dependency or repository-format change.

### Acceptance Evidence

| Scenario | Required Result |
| --- | --- |
| Create, repeat, and add one task | One root and one bead per task, stable IDs on retries, only the new task created. |
| Strip an existing task annotation, then create | Unannotated and unreferenced sets are reported, and no IDs or beads are created. |
| Restore the stripped annotation, then create | The original bead remains linked and no replacement is created. |
| Intentionally remove one task and add another | Creation requires the exact removed ID acknowledgment, preserves the removed bead, and creates only the new task. Later additions require acknowledgment again while removed tasks remain absent. |
| Omit a removed ID or acknowledge an unrelated ID | Validation fails before allocating IDs or publishing a journal. |
| Crash before durable journal publication | No mappings, beads, or annotations published. |
| Crash immediately after durable journal publication, before the first mapping or root write, then create from a second linked worktree | The second worktree reports the first operation and recovery path, allocates no IDs, publishes no data, and preserves both source files. Test both matching and different source bytes at the same relative path. |
| Pending path with an equivalent normalized spelling or a different bound root | Admission reports the existing operation before allocation and preserves its recovery evidence. |
| Crash after any mapping, issue, ordering, or source write | Replay finishes with the same internal IDs and preserves completed writes. |
| Source write fails or source changes during recovery | Nonzero result with exact created IDs and retained recoverable intent, without overwriting the edited document. |
| Public-ID collision or divergent existing bead | Mapping reconciliation preserves internal identities, while ownership or hierarchy conflicts stop mutation. |
| Explicit missing, malformed, duplicate, or foreign ID | All commands diagnose the reference, and mutating commands create no replacement bead. |
| Lifecycle changes through existing commands | Projection reflects completed closure, cancellation, duplication, reopening, holds, and pending or accepted review correctly. |
| Title, heading, or nesting edit and item removal | Warnings identify drift, and existing beads retain their explicit state and identity. |
| Linked worktree concurrency and interrupted sync | One recoverable operation owns a bound plan and replay preserves subsequent valid bead changes. |
| Independent offline imports | Conflicting roots remain visible and require deliberate reconciliation. |
| Dry run and read-only commands | Plan, config, worktree, mappings, refs, and docs cache remain byte-identical. |
| Markdown preservation and platform behavior | Code examples and unrelated text remain intact, with LF/CRLF and permission behavior covered on Linux, macOS, and Windows. |

Fault injection must interrupt every publication boundary and run the ordinary CLI again
against the resulting files.
A mock asserting that a journal method was called cannot establish recovery.
Test malformed and unsupported journal versions, a changed source path, an unavailable
worktree, and a completed operation with leftover cleanup.

## References

- [Planning workflow](../../../../packages/tbd/docs/shortcuts/standard/plan-implementation-with-beads.md)
- [CLI manual](../../../../packages/tbd/docs/tbd-docs.md)
- [Product design](../../../../packages/tbd/docs/tbd-design.md)
- [Current issue schema](../../../../packages/tbd/src/lib/schemas.ts)
- [Shared data context](../../../../packages/tbd/src/cli/lib/data-context.ts)
- [ID mapping reconciliation](../../../../packages/tbd/src/file/id-mapping.ts)
- [Filesystem rules](../../../../packages/tbd/docs/guidelines/filesystem-rules.md)
- [Format versioning](../../../tbd-format-versioning.md)

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
