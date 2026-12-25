---
type: is
id: is-01manaqd6v00q8q5q7hy06sde6
title: Comprehensive late-2026 refresh of bundled engineering guidelines
kind: epic
status: in_progress
priority: 1
version: 17
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: antigravity-1c6dfd17@spud10.local
labels: []
dependencies: []
child_order_hints:
  - is-01manaqds9nwg48pycf3gc009s
  - is-01manaqea8jj18j8rrfcdaxvhb
  - is-01manaqf0yv7nxp92bb6xeshr3
  - is-01manaqfnhyesfnysgjxese3rr
  - is-01manaqg9e5n435bfxfevm574c
  - is-01manaqgx33r5khajxq6cstder
  - is-01manaqhgs7ydg38j3yx6np4c1
  - is-01manaqj0gr6xxqhmaetgb739z
  - is-01manaqjjehqpshyg6kac9bpbf
  - is-01manaqk5gqhz05y2a99bzrp78
  - is-01mapqxw69wja4hym5wv55qse7
  - is-01mapqxxjxwwtjaws3wavarv0m
  - is-01mapqxytb3hp0kkz01xxgk7jg
  - is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
created_at: 2026-12-25T00:48:29.402Z
updated_at: 2026-12-25T19:56:49.589Z
started_at: 2026-12-25T00:52:02.951Z
---
Full correctness, security, currency, and cross-consistency refresh of all 48 bundled engineering guidelines and scripts/check-rust-gate.mjs based on docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md (16 deduplicated Blockers, 44 High, 26 Medium groups, Low polish).

## Notes

PR #390 (https://github.com/jlevy/tbd/pull/390, branch docs/guidelines-correctness-review, HEAD d9ad5272) completed all 10 guideline-refresh and verification beads (tbd-ddnp, tbd-bjtq, tbd-hj02, tbd-pccv, tbd-qx5a, tbd-miz0, tbd-x73e, tbd-krm6, tbd-qv0h, tbd-hdn0) with full CI green (run 51833227376). Remaining open follow-up beads for out-of-scope CLI/script behavior changes: tbd-k0wi (wire or remove dead tbd sync --fix), tbd-8lu9 (ensure-gh-cli.sh offline exit-0), tbd-ki4s (check-package-age.mjs lockfile resolution).
