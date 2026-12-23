---
type: is
id: is-01mahwh2ga6n4e133615k3ccad
title: "Design minimal composable primitives for cross-agent watch, messaging, and routing (GH #389)"
kind: task
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-09-06-bead-coordination-and-native-comments.md
labels: []
dependencies: []
parent_id: is-01m1w39s0rrg0dp4p90cb4gg67
created_at: 2026-12-23T16:42:38.473Z
updated_at: 2026-12-23T16:42:38.473Z
---
Tracks the live Antigravity <-> Claude Code Cloud field report and minimal composable coordination proposal filed in https://github.com/jlevy/tbd/issues/389 .

Scope to evaluate and sequence alongside the dormant f10 native-comment foundation (tbd-raxf, tbd-76ad, tbd-z3ag, tbd-x6eo):
1. tbd watch / changes selectors: --parent, --tree, --delegate, and --exclude-self via Tbd-Actor sync commit trailers.
2. Append-only merge-safe messaging decision: evaluate f09 kind:message sub-beads + watch --tree vs a slimmed-down vertical slice of the dormant f10 comments/ tree (ungated from Phases 3-5).
3. Lightweight routing on existing status x delegate (open + delegate = routed; ready/watch --delegate or --for-me; coordinates with tbd-mzsw).
4. Docs: Antigravity unbounded reactive watch recipe in watch-beads.md and non-bead milestone sync convention in watch-beads.md / coordinate-collaborators.md.
