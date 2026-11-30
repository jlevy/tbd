---
type: is
id: is-01m8q9z6by24farczccfm2r2x7
title: "PR #347 F2: Keep ambiguous review reblocks durable across stale workspace replay"
kind: bug
status: closed
priority: 1
version: 3
delegate: codex@spud10
labels: []
dependencies: []
parent_id: is-01m8q7c0mvezxjpv910p1nwbre
hold: null
hold_until: null
review: null
created_at: 2026-11-30T22:42:21.181Z
updated_at: 2026-11-30T23:56:34.480Z
started_at: 2026-11-30T22:42:56.127Z
closed_at: 2026-11-30T23:56:34.480Z
close_reason: "Fixed on PR #347 at bb57534a. The GitHub dispositions record the individual fix commits and verification, and the closing Astra review cleared this head. https://github.com/jlevy/tbd/pull/347#pullrequestreview-6122628033"
resolution: null
duplicate_of: null
---
Astra review at e8397d0b. Prevent a later ordinary edit on an archived legacy approval from re-releasing work after conservative reblock.
