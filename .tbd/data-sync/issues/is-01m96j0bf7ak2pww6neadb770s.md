---
type: is
id: is-01m96j0bf7ak2pww6neadb770s
title: "PR #375 B2: Proposed npm exception can cover every dependency"
kind: bug
status: closed
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: antigravity-neon
labels: []
dependencies: []
parent_id: is-01m96hv1eve3dfy7vv7w75db91
hold: null
hold_until: null
review: null
created_at: 2026-12-06T20:51:24.192Z
updated_at: 2026-12-06T21:22:32.631Z
started_at: 2026-12-06T20:57:51.654Z
closed_at: 2026-12-06T21:22:32.631Z
close_reason: "Fixed in commit 6bffbec0 on PR #375; verified with flowmark-rs@0.3.1 --auto --check and green CI run 47702379479"
resolution: null
duplicate_of: null
---
Severity: High. PR #375 Review B (https://github.com/jlevy/tbd/pull/375#pullrequestreview-6213120740). review.md:296-309, plan.md:255-259. Fix npm global .npmrc and NPM_CONFIG_MIN_RELEASE_AGE details; use --min-release-age-exclude on npm 11.17+ or supply-chain-hardening.md exception rule on older npm.
