---
type: is
id: is-01m96j66a5tdkg6b7esnzph3f4
title: "PR #375 B9: Gemini PreCompress cannot restore model context"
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
created_at: 2026-12-06T20:54:35.586Z
updated_at: 2026-12-06T21:22:32.827Z
started_at: 2026-12-06T20:57:52.090Z
closed_at: 2026-12-06T21:22:32.827Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: Medium. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). plan.md:274-280, 303-307, 439-442. Drop PreCompress from context restoration, validate context delivery in Gemini CLI, and include agents-md in fresh-repo opt-in selection.
