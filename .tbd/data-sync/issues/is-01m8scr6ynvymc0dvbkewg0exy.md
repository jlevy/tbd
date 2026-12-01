---
type: is
id: is-01m8scr6ynvymc0dvbkewg0exy
title: "PR #351 B3: apply the release cache rule to artifact production, not only the credentialed job"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
created_at: 2026-12-01T18:09:26.997Z
updated_at: 2026-12-01T18:10:11.980Z
started_at: 2026-12-01T18:10:11.980Z
---
Medium finding B3 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). packages/tbd/docs/guidelines/ci-and-gates-rules.md:270-274. Release guidance keeps credentials out of build jobs; a cached dependency in a credential-free build still reaches the promoted artifact. Include reusable and upstream producers.
