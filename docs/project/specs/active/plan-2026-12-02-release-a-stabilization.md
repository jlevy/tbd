---
title: v0.13.0 Stabilization
description: Fix bead data integrity, align the f09-readable rollout, and prove the v0.13.0 candidate.
date: 2026-12-02
status: active
---
# v0.13.0 Stabilization

`v0.13.0` reads `f09` and continues to initialize and migrate repositories on `f08`.
Definitions on ordinary beads are available on f08. The new decision, review and handoff
kinds require an f09 repository.
A repository activates f09 explicitly in the same release.
The cutover is described in
[f09 Repository Activation](plan-2026-12-03-f09-repository-activation.md).

## PR Stack

| Layer | Work | Evidence |
| --- | --- | --- |
| Sync integrity | Keep concurrent close and reopen state valid. Preserve the losing update and prevent unsafe retries. | Reproduce the merge and recovery reported in `tbd-mu2j`. |
| Import safety | Preserve native fields on repeated Beads imports, refuse unreadable state, and keep the source active when cutover fails. | Exercise newer rows, forced reimport, invalid decision data, failed writes, and the f08 kind refusal. Tracks `tbd-0avb`, `tbd-2sz2`, and `tbd-lgtd`. |
| Decision consent and documentation | Implement the documented enum-valued consent grant and align the manual, skills, and designs with the rollout. | Keep the grant agent-facing and verify generated guidance. Tracks `tbd-bhor` and `tbd-i8nn`. |
| Candidate and compatibility | Set version metadata, retire the broken create option, and prove included and linked definitions survive published f08 writers. | Check the packed release and a first-party downstream upgrade and repeat upgrade. Tracks `tbd-k2x2` and `tbd-6q25`. |
| Optional f09 activation | Add the per-repository cutover and document the compatibility rules for future kinds. | Prove byte preservation and published f08 client refusal. Tracks `tbd-kcds`. |

## Verification

Review each layer and the combined stack.
Run the Linux, macOS, and Windows jobs and the package-age and production audit checks.
Compare the packed candidate with both the oldest and current published f08 clients.
Record the downstream starting commit, the generated configuration and skill changes,
and the complete downstream quality gate.
Confirm a repeated upgrade produces the same tracked files.

The release candidate remains untagged until the release is explicitly authorized.
Explicit f09 activation is tracked in `tbd-kcds`.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
