---
type: is
id: is-01mapqxxjxwwtjaws3wavarv0m
title: Make ensure-gh-cli.sh exit 0 with warning on offline download failure
kind: task
status: open
priority: 3
version: 1
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
labels: []
dependencies: []
parent_id: is-01manaqd6v00q8q5q7hy06sde6
created_at: 2026-12-25T13:58:28.699Z
updated_at: 2026-12-25T13:58:28.699Z
---
Review finding H17: packages/tbd/docs/install/ensure-gh-cli.sh runs under set -euo pipefail with an unguarded fallback curl, exiting nonzero in offline sandboxes instead of warning and exiting 0 per agent-session-bootstrap Rule 3. Separate download-unreachable failures (warn + exit 0) from checksum mismatches (hard fail nonzero), keeping setup-flows.test.ts passing.
