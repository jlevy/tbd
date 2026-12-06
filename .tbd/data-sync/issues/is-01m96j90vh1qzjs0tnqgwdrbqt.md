---
type: is
id: is-01m96j90vh1qzjs0tnqgwdrbqt
title: "PR #375 B12: Report effective format on older branch"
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
created_at: 2026-12-06T20:56:08.298Z
updated_at: 2026-12-06T21:22:32.904Z
started_at: 2026-12-06T20:57:52.382Z
closed_at: 2026-12-06T21:22:32.904Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: Medium. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). review.md:331-335, plan.md:262-266. Use readEffectiveFormat / config get tbd_format --effective in status and prime, label any separately displayed checkout value, and test mixed-stamp checkouts.
