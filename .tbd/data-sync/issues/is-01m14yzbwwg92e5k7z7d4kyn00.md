---
type: is
id: is-01m14yzbwwg92e5k7z7d4kyn00
title: "Stability release: sync convergence, lock recovery, and gate integrity"
kind: epic
status: open
priority: 1
version: 15
spec_path: docs/project/specs/active/plan-2026-08-28-sync-convergence-and-stability.md
labels: []
dependencies: []
child_order_hints:
  - is-01m14z05cqkapvfaydtyv9gb26
  - is-01m14z0nr8gaygh727ysr134qc
  - is-01m14z1bp3gncnvfv7vyxm9c5w
  - is-01m14z1d0xxdm4fcvckhpatdh4
  - is-01m14z1eb308b5fa1284md3fw9
  - is-01m14z4ryc6h68kah2csqf6g0y
  - is-01m14z4taq1e361z0ep19ckvtt
  - is-01m150zwqthjh5ft4wykpjrdw5
  - is-01m1512sk5atraw6pf7nshsgrx
  - is-01m1512v1c8z7kbx0q2t07rstv
  - is-01m9qxhq13278wbgrch6axm4fe
  - is-01m9qxjha7eqvaf29r5n2zdzj6
created_at: 2026-08-28T19:53:59.963Z
updated_at: 2026-12-13T14:40:39.738Z
extensions:
  linear:
    id: 1adba480-fa92-4840-bf07-7a520a6a9c91
    linked_at: 2026-09-16T08:26:42.329Z
---
Umbrella for the 2026-08-28 stability plan. Closes GH #265 (Linear mirror never reaches a fixed point; tbd sync reports success with tracker work pending), the data-sync lock cluster that blocks all bead writes after a crashed sync, and the test-gate defects that hide both. Spec: docs/project/specs/active/plan-2026-08-28-sync-convergence-and-stability.md
