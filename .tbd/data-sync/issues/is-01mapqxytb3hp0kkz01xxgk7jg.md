---
type: is
id: is-01mapqxytb3hp0kkz01xxgk7jg
title: Upgrade scripts/check-package-age.mjs to inspect resolved lockfile versions
kind: task
status: open
priority: 2
version: 1
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
labels: []
dependencies: []
parent_id: is-01manaqd6v00q8q5q7hy06sde6
created_at: 2026-12-25T13:58:29.962Z
updated_at: 2026-12-25T13:58:29.962Z
---
Review finding H1: scripts/check-package-age.mjs checks package.json declared range floors rather than resolved versions in pnpm-lock.yaml (so a ^1.0.0 range resolving to a 1-hour-old 1.9.9 slips past the 14-day cool-off, and transitive deps are skipped). Upgrade it to parse resolved lockfile versions and fail closed on registry lookup errors.
