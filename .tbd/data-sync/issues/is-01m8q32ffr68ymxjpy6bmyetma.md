---
type: is
id: is-01m8q32ffr68ymxjpy6bmyetma
title: "Decide: how actor resolution distinguishes a human at the CLI from an agent"
kind: task
status: closed
priority: 2
version: 6
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8q32gv88t4vm3c2gskxbnrv
  - type: blocks
    target: is-01m8q8cs4vnmdhcr330z263r94
parent_id: is-01m8q32a0v47rvdxsdfb03sxzd
review: null
created_at: 2026-11-30T20:41:48.792Z
updated_at: 2026-12-02T06:48:49.078Z
closed_at: 2026-12-02T06:48:49.078Z
close_reason: Answered by the repo owner on 2026-12-02; the answer and its evidence are in each bead's notes.
resolution: null
duplicate_of: null
---
Spec Open Question 4. Check plan-2026-08-18-actor-axis-and-identity.md. Blocks Phase 2.

## Notes

ANSWERED 2026-12-02 by repo owner (via the autonomy scope decision): no human detection and no new actor flag. Record approval.by from resolveAgentIdentity().name and document it as attribution, not proof. tbd is explicitly not a security boundary (spec Non-Goals), and resolveAgentIdentity is total (agent-identity.ts:158-194), so any 'named decider may answer finally' check would compare a self-asserted string. Reserved-for-a-named-agent decisions are deferred with the decision_autonomy field. Note --as is already taken twice: resolution on close (close.ts:247) and actor on start (agent-identity.ts:27).
