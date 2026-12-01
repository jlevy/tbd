---
type: is
id: is-01m8sdnkfg236m12a0fsms9gft
title: "PR #351 C2: Distinguish installed tools from executable dependencies"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01m8s3842jx082jd6qk5fqr7nw
hold: null
hold_until: null
created_at: 2026-12-01T18:25:30.095Z
updated_at: 2026-12-01T18:25:40.267Z
started_at: 2026-12-01T18:25:40.264Z
---
PR #351 review C. ci-and-gates-rules.md:250. Keep installed tools outside caches. Explain that compiled third-party dependency outputs may execute and inherit writer/input trust. https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843
