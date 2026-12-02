---
type: is
id: is-01m8wcn3z5mr13vcc19nr7h4zq
title: "PR #357 A6: --answer is accepted silently on kinds that ignore it"
kind: task
status: open
priority: 3
version: 1
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies: []
parent_id: is-01m8wcmwzsbqdhc176892a578m
created_at: 2026-12-02T22:05:28.933Z
updated_at: 2026-12-02T22:05:28.933Z
---
update --answer on a non-answerable kind exits 0 and stores an answer nothing reads. Restrict to answerable kinds or say the kind does not use it.
