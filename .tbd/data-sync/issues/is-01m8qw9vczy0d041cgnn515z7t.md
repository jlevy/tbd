---
type: is
id: is-01m8qw9vczy0d041cgnn515z7t
title: Apply ci-and-gates-rules concurrency, cache, and timeout rules to tbd's own workflows
kind: task
status: open
priority: 2
version: 2
labels:
  - ci
dependencies: []
created_at: 2026-12-01T04:02:44.767Z
updated_at: 2026-12-01T04:02:54.943Z
---
Follow-up to tbd-bvt4. As of main 03d3274: .github/workflows/ci.yml has no concurrency group, so superseded pull-request runs keep running; no job sets timeout-minutes, so a hung job runs to GitHub's 360-minute default; actions/setup-node 'cache: pnpm' has no event gate, so a pull request that misses the default-branch key (a lockfile change) saves its own entry. .github/workflows/release.yml restores the setup-node pnpm cache in the same job that holds NPM_TOKEN and id-token: write, the cache-poisoning pattern the new 'Never restore a cache in a release build' rule names; declare cache-mode: none there. Timeouts need recorded durations from recent runs before values are chosen.
