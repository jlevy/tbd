---
type: is
id: is-01m8qmh09v8gea8tj2awrxaq5q
title: Decide the scope of the first-party package cool-off exemption
kind: task
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T01:46:50.554Z
updated_at: 2026-12-01T04:11:48.225Z
started_at: 2026-12-01T03:32:55.566Z
closed_at: 2026-12-01T04:11:48.224Z
close_reason: "Merged PR #340 as 13258829 after senior and dedicated security review and CI 46570053047. Bounded first-party opt-in and explicit approved third-party exceptions are documented across guides. Explicit uv config preserves the age cutoff, and the repository policy stays at the existing 14-day default."
resolution: null
duplicate_of: null
---
PR #340 proposes exempting a first-party package and its third-party transitive dependencies from the 14-day cool-off. A package/version exclusion can also apply to a direct third-party dependency shared with the transitive graph. Decide whether the policy should cover only first-party packages, allow approved third-party exceptions, or explicitly allow the wider effect. Existing rules apply to the v0.12.0 candidate. See https://github.com/jlevy/tbd/pull/340 and follow-up tbd-xg7y.

## Notes

Current reviewed scope in #340: documented opt-in applies to explicitly named first-party packages. Third-party exceptions need separate approval and an exact expected version, with the resolver’s package-name or name/version scope disclosed even when the same version is a direct dependency. The repository retains its current 14-day policy. Reviews A and B are published. The final candidate 61e263a5 preserves stricter age cutoffs when a uv configuration file replaces discovery.
