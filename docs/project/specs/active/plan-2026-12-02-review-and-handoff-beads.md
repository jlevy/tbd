---
title: Review and Handoff Beads
description: Record complete code reviews and agent handoffs in beads or link them to repository documents.
date: 2026-12-02
status: draft
---
# Review and Handoff Beads

**Date:** 2026-12-02

**Status:** Draft

## Overview

Give code reviews and agent handoffs the same addressable records as other tbd work.
Each workflow can still produce a standalone document.
On request, it can instead save the complete Markdown in a bead or create a bead that
points to a document in the repository.
A single optional field supports both forms and can also carry a decision’s supporting
rationale.

## Design

### Kinds and fields

Register `review` and `handoff` as known kinds using the open-kind registry.
They use ordinary bead lifecycle semantics.
Close an artifact bead when its report is complete.
Track work to address findings or act on a handoff in separate work beads.
Use `tbd list --type review --all` or `tbd list --type handoff --all` to find completed
records.

Keep `description` for the summary, `notes` for working notes, and `spec_path` for plan
membership. An inherited spec already affects selection and can coexist with the
artifact’s own document.
Existing `docs` links can point to supporting material.
Storing arbitrary Markdown separately also preserves headings such as `## Notes` and
keeps the artifact out of tracker descriptions.

| Field | Meaning |
| --- | --- |
| `kind` | `review` for a code review record and `handoff` for a handoff record. |
| `definition.source` | `inline` or `file`. A standalone document needs no bead. |
| `definition.text` | Complete Markdown when the source is `inline`. |
| `definition.path` | Canonical repository-relative Markdown path when the source is `file`. |
| `definition.branch` | Optional live Git branch when the source is `file`. |

A known source requires its own payload.
Typed writes reject a mixed payload or a branch without a file.
Persist the whole definition as one merge value so offline edits cannot splice one path
with another branch.
Preserve unfamiliar source values and keys on read, edit, and merge.
An explicit request to read an unfamiliar source returns a diagnostic while the bead
remains visible. Store inline text using the existing YAML serializer, with the text key
before the source key so older f09 writers preserve trailing blank lines.

The existing `review` lifecycle field tracks pending review of the bead’s work.
Review kinds, findings, and dispositions already have a report format.
The handoff recipient can accept ownership through the ordinary assignee and delegation
workflow. Neither use adds a persisted flag or lifecycle field.
A decision’s `answer` and `approval` still determine which answer releases its
dependents. Editing a linked rationale cannot change or approve the answer.

### Common workflows

| Storage | What the author does |
| --- | --- |
| Standalone | Save the review or handoff as a document and share its path. |
| Linked bead | Run `tbd create "Review checkout changes" --type review --definition-path reviews/checkout.md`. |
| Included in a bead | Run `tbd create "Checkout handoff" --type handoff --definition - < handoff.md`. |

These paths also work for any other bead kind.
Use `tbd show <id> --definition` to retrieve either bead-backed form.
Linked documents can live anywhere in the tracked tree.

### Authoring and resolving the body

Extend `create` and single-bead `update` with mutually exclusive `--definition <input>`
and `--definition-path <path>` options.
Use `--definition-file <path>` to include a local draft.
A `-` input takes Markdown from stdin.
`--definition-branch <branch>` qualifies a path.
`update --clear-definition` removes either form.
Validate combinations, including competing stdin consumers, before reading or writing.
Description text uses the same file and stdin convention on create and update.
Create retains the `-f` and `--file` aliases for descriptions.
`show <id> --definition` writes the resolved Markdown to stdout and uses stderr for a
missing definition, unsupported source, or resolution failure.
Ordinary show and JSON expose the stored metadata without loading linked files.

On authoring a link, use the spec resolver’s matching rules against the selected tree.
Try the repository-relative literal path first, then a unique exact filename or path
suffix anywhere in the selected Git tree.
Report ambiguity with the matching paths.
Store the full repository-relative path.
On subsequent reads, a moved or missing file produces a diagnostic and the caller can
update the link explicitly.

An unqualified link reads from the calling checkout’s committed `HEAD`. A qualified link
looks up the exact local branch, then its configured remote-tracking branch if the local
ref is missing. Resolve the ref once per read and read the exact path from that commit.
Validate paths as repository-relative and accept bounded, regular UTF-8 Markdown blobs.
Use Git plumbing with literal path and explicit ref handling.
The stored link follows changes to the branch without a persisted revision pin.
The Git object store is the cache.
Resolution requires no checkout, fetch, or document-cache update, and a missing branch
or file is reported with its name.

### Workflow and sharing

- Extend `review-code`, `review-github-pr`, `address-pr-review`, and `agent-handoff` to
  recognize explicit requests for standalone, inline, or linked artifacts.
  Route those requests from the bundled skill tiers and keep their default workflows.
- Preserve review head and base SHAs, findings, dispositions, and trusted publication.
  A bead can hold a private review report or point to one.
  A mutable bead or branch link alone supplies no proof of GitHub authorship and cannot
  satisfy the PR merge gate.
  Use the existing trusted channel when the review must count toward that gate.
- For a handoff bead, sync the completed record before handing the recipient its ID when
  the workflow is asked to share it.
  Git branch visibility and the recipient’s access to the referenced document remain
  separate from bead sync.
- Bead definitions follow tbd data-sync permissions.
  Inline Markdown leaves the code checkout clean but becomes visible to readers of the
  bead store. Keep definition text and linked bytes out of external tracker payloads.
  Existing tracker selection still applies to the bead, including a spec inherited from
  its parent. List, web polling, and tracker sync must not resolve linked documents.

## Implementation and Verification

- [ ] Add the two registry entries and the optional definition field.
  Test f09 authoring, f08 write and import fences, preservation by older f09 readers,
  and concurrent edits to the same definition.
- [ ] Add CLI input and explicit resolution.
  Test multiline Markdown, frontmatter, fenced examples, and literal notes headings.
  Cover ambiguous names, branch movement and deletion, invalid paths, symlinks, invalid
  UTF-8, and size limits.
- [ ] Update the review and handoff shortcuts, bundled skill tiers, CLI manual, and
  schema docs. Verify kind filtering and stats, separate review lifecycles, no network
  access during resolution, and no definition content in external tracker payloads.

## Rollout

Build on the decision-beads stack’s f09 reader and writer fences.
Ship authoring when that fence covers all managed write and import paths, and verify
that older f09 clients preserve the optional field on round-trip.
Existing documents and beads need no backfill.
If mixed-client verification fails, keep definition writes disabled until there is a
compatible reader and an explicit activation path.

The initial defaults are explicit bead storage and committed document content.
Allowing uncommitted drafts or changing where a workflow saves new reports can be
evaluated after using both workflows.

## References

- [Decision Beads and Review State](plan-2026-11-30-decision-beads-and-review-state.md)
- [Repository Format Versioning](../../../tbd-format-versioning.md)
- [PR Review Workflows](../../../../packages/tbd/docs/shortcuts/standard/pr-review-workflows.md)
- [Agent Handoff](../../../../packages/tbd/docs/shortcuts/standard/agent-handoff.md)

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
