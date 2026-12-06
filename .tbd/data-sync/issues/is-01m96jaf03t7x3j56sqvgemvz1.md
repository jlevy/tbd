---
type: is
id: is-01m96jaf03t7x3j56sqvgemvz1
title: "PR #375 B13: Blanket CLI-only rule blocks documented setup-linear path"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96hv1eve3dfy7vv7w75db91
hold: null
hold_until: null
review: null
created_at: 2026-12-06T20:56:55.554Z
updated_at: 2026-12-06T21:22:32.918Z
started_at: 2026-12-06T20:57:52.444Z
closed_at: 2026-12-06T21:22:32.918Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: Medium. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). plan.md:244-248. Narrow CLI-only rule to distinguish internal bead storage and machine state from documented tracked config (.tbd/config.yml when setup-linear directs editing), generated diffs, and recovery work.
