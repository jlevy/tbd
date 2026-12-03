---
type: is
id: is-01m8yj3zsy14yjtge3x5kbm8v5
title: Update ESLint cross-spawn after the patched release ages
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-03T18:19:27.933Z
updated_at: 2026-12-03T18:19:27.933Z
---
Dev-only ESLint dependency is locked to cross-spawn 7.0.6. GHSA-ghv9-86vm-4v8m is patched in 7.1.0, published 2026-11-28T18:48:48Z and eligible after 2026-12-12T18:48:48Z under the 14-day install policy. Validate lint on Node 22.12 and Windows before landing. Production audit is clean.
