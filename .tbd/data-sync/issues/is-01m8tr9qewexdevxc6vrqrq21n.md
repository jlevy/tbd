---
type: is
id: is-01m8tr9qewexdevxc6vrqrq21n
title: Phase 2 docs and the decisions consent grant
kind: task
status: closed
priority: 2
version: 5
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9ycdzwz6gc12qpbb410z
  - type: blocks
    target: is-01m8x79r992nf9pt6xph21hxg4
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
hold: null
hold_until: null
review: null
created_at: 2026-12-02T06:50:29.724Z
updated_at: 2026-12-04T03:16:51.708Z
started_at: 2026-12-02T22:07:30.386Z
closed_at: 2026-12-04T03:16:51.708Z
close_reason: Shipped in v0.13.0 at 521fc3b. Verified the public npm release and the matching GitHub Release.
resolution: null
duplicate_of: null
---
Stack layer 5. Add decisions to POLICY_NAMES as agent consent only (values ask, tentative, final; unanswered means ask), never read by the engine, per the contract at lib/policy-grants.ts:11-12; older clients preserve unknown grant names (policy-grants.ts:1075). Update agent-policy-grants, plan-implementation-with-beads, the Record Key Decisions section of the skill baseline, the CLI manual, the design doc, and the prime reference; regenerate the distributed and installed skill copies. Document the decision description template (Context, Options, Recommendation, Rationale) as a convention rather than writing it from code.
