---
type: is
id: is-01m8r1kyprphj905ptws10m2az
title: Generated Claude tier-agent Markdown needs the Common Docs footer
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
created_at: 2026-12-01T05:35:38.711Z
updated_at: 2026-12-01T05:37:08.964Z
started_at: 2026-12-01T05:37:08.958Z
---
Final v0.12.0 archive at 1ab9eb29 upgraded unmodified KPress 297a251 but its native make verify flagged four generated .claude/agents/tbd-*.md files without the Common Documentation Guidelines footer. Add the canonical footer to Claude Markdown generation, verify exactly one footer and preserved f100/f101 rollout boundaries, and rerun the exact audited first-party downstream gate. Track through release PR #341.
