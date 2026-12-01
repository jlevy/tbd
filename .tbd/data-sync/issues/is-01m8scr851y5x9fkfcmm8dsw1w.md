---
type: is
id: is-01m8scr851y5x9fkfcmm8dsw1w
title: "PR #351 C2: 'leave out executables' contradicts caching third-party build outputs"
kind: bug
status: closed
priority: 2
version: 3
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:09:28.224Z
updated_at: 2026-12-01T19:14:32.922Z
started_at: 2026-12-01T18:10:11.990Z
closed_at: 2026-12-01T19:14:32.921Z
close_reason: "PR #351 C2: my fix fe7b87f9 was merged into b80633f5, whose resolution keeps the other session's wording. Another session addressed the same finding in parallel; its bead tbd-f0vi tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnkfg236m12a0fsms9gft
---
Medium finding C2 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). packages/tbd/docs/guidelines/ci-and-gates-rules.md:250-255. Compiled third-party outputs (build scripts, proc macros, native addons) are code the build runs; the cache is as trustworthy as its writers.
