---
type: is
id: is-01m8tr8n3zc8a0gb5sxxm2hz1x
title: Review reject leaves the delegate claim set
kind: bug
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8q32aemvqzc7z4kdbm5j6pd
created_at: 2026-12-02T06:49:54.559Z
updated_at: 2026-12-02T06:49:54.559Z
---
review reject sets status back to open (cli/commands/review.ts:103-120) but leaves delegate, so the bead is open yet excluded from tbd ready because readyIssueIds treats a delegate as nobody-else's-work (lib/issue-selection.ts:112). A rejected outcome that nobody can pick up is a quiet stall. Decide whether rejection releases the claim; releasing it is the proposed answer, matching the fact that the rejected work is no longer in anyone's hands.
