---
type: is
id: is-01m8scr6ynvymc0dvbkewg0exy
title: "PR #351 B3: apply the release cache rule to artifact production, not only the credentialed job"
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
created_at: 2026-12-01T18:09:26.997Z
updated_at: 2026-12-01T18:37:35.708Z
started_at: 2026-12-01T18:10:11.980Z
closed_at: 2026-12-01T18:37:35.708Z
close_reason: "PR #351 B3 was addressed in parallel by another session (f40af270, 1b90d7fc) and dispositioned at 1b90d7fc in https://github.com/jlevy/tbd/pull/351#issuecomment-7320762771; that session's bead tbd-y9xm tracks it."
resolution: duplicate
duplicate_of: is-01m8s3r42jqm8qr7g2eq4e0g4x
---
Medium finding B3 on PR #351 (https://github.com/jlevy/tbd/pull/351#pullrequestreview-6134405977). packages/tbd/docs/guidelines/ci-and-gates-rules.md:270-274. Release guidance keeps credentials out of build jobs; a cached dependency in a credential-free build still reaches the promoted artifact. Include reusable and upstream producers.
