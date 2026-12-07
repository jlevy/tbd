---
type: is
id: is-01m9766yzxr2yrtpkd4tfscgbe
title: "Decision: Open Questions 1-3 for Antigravity/Gemini tier agents, skill catalog, and plugin bundle"
kind: task
status: closed
priority: 2
version: 4
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
labels: []
dependencies:
  - type: blocks
    target: is-01m96rfyvxg0nddxcc50xsbkdr
parent_id: is-01m96r4rzbxjp484tqx1hybp7r
review: null
created_at: 2026-12-07T02:44:32.379Z
updated_at: 2026-12-07T03:14:25.137Z
closed_at: 2026-12-07T03:14:25.137Z
close_reason: User decided Q1-Q3 (recorded on tbd-10n8); plugin layout documented in agent-platform-integration.md and Q2 unification tracked in child beads
resolution: null
duplicate_of: null
---
Operator input needed under decisions: ask on three open questions from plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md: (1) Whether to add opt-in generated .agents/agents/tbd-*.md and .gemini/agents/tbd-*.md tier files vs. brief-based delegation with self/research + define_subagent (recommended: keep brief-based unless requested); (2) Whether to drop the ~175-line appended shortcut/guideline directory from .agents/skills/tbd/SKILL.md or keep a compact index; (3) Whether to ship a checked-in plugin.json bundle alongside skills/tbd/ and .agents/hooks.json.

## Notes

Decided by user on 2026-12-06: Q1 = skip generated .agents/agents/tbd-*.md (use brief-based delegation + self/research + invoke_subagent tiers + define_subagent; defer optional gemini-agents); Q2 = unify User Request -> Agent Action into Commands + frontmatter examples: rendered in generateShortcutDirectory() and composed into skills/tbd/SKILL.md; Q3 = defer checked-in Antigravity plugin.json bundle (keep project-local .agents/skills/tbd/SKILL.md + .agents/hooks.json as primary surface).
