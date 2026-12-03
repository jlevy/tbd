---
type: is
id: is-01m8x9tb766vqv0q46e9qgn72q
title: Upgrade the development-only Tryscript golden runner past the Zod advisory
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T06:35:08.901Z
updated_at: 2026-12-03T06:35:08.901Z
---
The tbd lockfile still selects dev-only tryscript 0.1.6 with Zod 3.25.76. GHSA-mrhx-c7xc-m3w5 affects Zod before 4.6.6. The production get-tbd dependency is Zod 4.6.7 and passes the production audit. Validate a dedicated upgrade to age-eligible tryscript 0.4.0 or newer across Node platforms and c8/goldens. The release proof independently uses an audited scratch-only runner.
