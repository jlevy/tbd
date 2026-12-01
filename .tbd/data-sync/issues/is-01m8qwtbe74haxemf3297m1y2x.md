---
type: is
id: is-01m8qwtbe74haxemf3297m1y2x
title: ensure-gh-cli-script tests fail when an older gh is in /usr/local/bin
kind: bug
status: open
priority: 3
version: 1
labels:
  - tests
dependencies: []
created_at: 2026-12-01T04:11:45.478Z
updated_at: 2026-12-01T04:11:45.478Z
---
On main 03d3274, two tests in packages/tbd/tests/ensure-gh-cli-script.test.ts ('removes a colliding extension before a checksum failure and cleans staging', 'quarantines a competing canonical target when mv nests the staged directory') exit 1 on a host with gh v2.89.0 at /usr/local/bin/gh. docs/install/ensure-gh-cli.sh line 35 prepends $HOME/.local/bin:$HOME/bin:/usr/local/bin to PATH, so the host gh shadows the test's stub gh (which reports 2.98.0), the script tries to install pinned v2.97.0, and the stubbed download fails its checksum. Seen in a Claude Code cloud container 2026-12-01; GitHub-hosted runners keep gh in /usr/bin, so CI passes. Fix: isolate the fixture from /usr/local/bin (or make the script's PATH prefix injectable for tests).
