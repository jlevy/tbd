---
type: is
id: is-01m96j38h6bde1dzw0s9rb79r1
title: "PR #375 B6: Uninstall needs ownership rule for shared settings"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96hv1eve3dfy7vv7w75db91
hold: null
hold_until: null
review: null
created_at: 2026-12-06T20:52:59.543Z
updated_at: 2026-12-06T21:22:32.740Z
started_at: 2026-12-06T20:57:52.037Z
closed_at: 2026-12-06T21:22:32.739Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: High. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). plan.md:298-307, 408-412. Scope uninstall cleanup explicitly for shared settings (.agents/hooks.json, .gemini/settings.json including string/array context.fileName), preserving ambiguous/user-modified entries and recording ownership.
