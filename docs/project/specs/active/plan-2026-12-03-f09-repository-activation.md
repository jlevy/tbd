---
title: Optional f09 Repository Activation
description: Activate new bead kinds in one release while preserving existing records and coordinated upgrades.
date: 2026-12-03
status: active
---
# Optional f09 Repository Activation

`get-tbd` v0.13.0 reads f08 and f09. Independent repositories initialize on f08 and
ordinary setup does not opt them into f09. They can use inline and linked definitions
with the existing bead kinds.

After the people, agents and automation that use a repository’s bead store have
installed an f09-capable binary, run `tbd config activate-format f09`. The command owns
the local cutover under the shared writer lock.
It validates the checkout and shared layout, stamps the layout first, then writes the
tracked config with an exact compatible fallback.
It preserves every existing bead file.
A retry completes an interrupted activation, and a repeat on the same checkout is a
no-op.

Commit and share the tracked config before publishing new-kind data to `tbd-sync`. An
older client that observes either stamp stops with upgrade advice.
A separate old clone on a branch that predates the stamp still needs coordination.
The installed compatible CLI works on release day.
The registry fallback follows the existing package-age policy.
In a linked checkout, generated hooks reject an older pin if the shared layout needs a
newer CLI. Doctor repairs preserve any recoverable higher format stamp.

## Compatibility for Future Changes

An open-valued kind label with ordinary lifecycle behavior and optional descriptive
fields can use f09. Test that older supported writers preserve new fields and kinds
through edits, merge, imports and sync.
Keep authoring against a registry of supported labels.

Treat changes to readiness, approval, dependency semantics and data preservation
separately. Use a guard already enforced by older clients when ignoring a feature would
produce an unsafe result.
Otherwise define an explicit compatibility boundary before publishing the data.
A future capability mechanism would need to be checked on synchronized data before
interpreting or merging it.

## Verification

- Prove normal setup stays f08. Check dry run, activation, exact no-op replay and
  layout-first interruption recovery.
- Compare existing bead bytes across activation and check that the new writer can create
  a new kind after activation.
- Use a published f08 client to reproduce the failure and actionable upgrade advice in a
  fresh checkout of the activation commit.
- Check that overlapping config writers preserve the activation and that a linked f08
  checkout retains its own authoring gate.
  Exercise stale launcher fallbacks and verify that repairing a damaged shared layout
  keeps the higher format.
- Run the normal release stack checks on Linux, macOS and Windows, including the
  packed-package compatibility suite.

Tracked in `tbd-kcds`.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
