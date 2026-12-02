---
type: is
id: is-01m8tr7wj8gv208grp2tbwxfj0
title: Beads pending review are offered as ready work
kind: bug
status: in_progress
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
delegate: claude-code@vm
labels:
  - pr:354
dependencies: []
parent_id: is-01m8q32aemvqzc7z4kdbm5j6pd
hold: null
hold_until: null
created_at: 2026-12-02T06:49:29.416Z
updated_at: 2026-12-02T07:15:19.020Z
started_at: 2026-12-02T06:50:45.556Z
---
readyIssueIds filters on status/delegate/hold/deferral only (lib/issue-selection.ts:112). review: pending releases the bead's dependents, so a bead whose outcome awaits sign-off must not also be offered as available work. Reachable whenever review is set without moving status: tbd update --review pending sets only the field (update.ts:230), tbd update --status open on a pending bead leaves review set (update.ts:201-212), and a tracker pull to a started-but-not-review slot leaves it set because applyBeadPatch clears review only on closed (sync-engine.ts:344-349). tbd review request is unaffected: it moves status to in_progress. Fix: exclude review === 'pending' in readyIssueIds, beside the hold and deferral exclusions.
