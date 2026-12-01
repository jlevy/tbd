---
type: is
id: is-01m8qtretzzd02ykwmxbrk2bht
title: "PR #340 A1: Retain the release-age cutoff in explicit uv config"
kind: task
status: closed
priority: 2
version: 3
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T03:35:46.267Z
updated_at: 2026-12-01T04:11:48.246Z
started_at: 2026-12-01T03:37:32.182Z
closed_at: 2026-12-01T04:11:48.246Z
close_reason: "Merged PR #340 as 13258829 after senior and dedicated security review and CI 46570053047. Bounded first-party opt-in and explicit approved third-party exceptions are documented across guides. Explicit uv config preserves the age cutoff, and the repository policy stays at the existing 14-day default."
resolution: null
duplicate_of: null
---
An explicitly selected uv configuration file replaces discovered configuration. Preserve the global release-age cutoff in the exemption guidance, including any stricter configured cutoff. Review A https://github.com/jlevy/tbd/pull/340#pullrequestreview-6124688032.
