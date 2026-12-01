---
type: is
id: is-01m7km40ryq0w0yeajmcy2vbvd
title: Mention the first-party cool-off exemption in pnpm-monorepo-patterns and docs/development.md
kind: task
status: closed
priority: 3
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-11-17T02:07:05.501Z
updated_at: 2026-12-01T04:11:48.235Z
started_at: 2026-12-01T03:32:55.572Z
closed_at: 2026-12-01T04:11:48.235Z
close_reason: "Merged PR #340 as 13258829 after senior and dedicated security review and CI 46570053047. Bounded first-party opt-in and explicit approved third-party exceptions are documented across guides. Explicit uv config preserves the age cutoff, and the repository policy stays at the existing 14-day default."
resolution: null
duplicate_of: null
---
PR #340 adds a First-Party Packages section to supply-chain-hardening. pnpm-monorepo-patterns and docs/development.md still state the 14-day rule with no first-party exemption; add a pointer to the new section once #340 merges.
