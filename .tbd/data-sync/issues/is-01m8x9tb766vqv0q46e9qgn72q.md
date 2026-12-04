---
type: is
id: is-01m8x9tb766vqv0q46e9qgn72q
title: Upgrade the development-only Tryscript golden runner past the Zod advisory
kind: bug
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-03T06:35:08.901Z
updated_at: 2026-12-04T03:13:55.798Z
started_at: 2026-12-03T18:14:42.321Z
closed_at: 2026-12-04T03:13:55.798Z
close_reason: "Landed in the reviewed v0.13.0 stack #368 at main 521fc3b. Exact-commit main CI passed in run 47255784652."
resolution: null
duplicate_of: null
---
The tbd lockfile still selects dev-only tryscript 0.1.6 with Zod 3.25.76. GHSA-mrhx-c7xc-m3w5 affects Zod before 4.6.6. The production get-tbd dependency is Zod 4.6.7 and passes the production audit. Validate a dedicated upgrade to age-eligible tryscript 0.4.0 or newer across Node platforms and c8/goldens. The release proof independently uses an audited scratch-only runner.

## Notes

PR #370 in release stack #368. Tryscript 0.4.0 and esbuild 0.28.2 cleared the scoped audit and independent Astra review. Exact-head Linux, macOS, and Windows CI passed, including the isolated Windows watch rerun. https://github.com/jlevy/tbd/actions/runs/47174007040
