---
type: is
id: is-01m8q4mnzt0pwsx7zgsk36txv5
title: Tests fail when run as root or with a host gh on PATH (doctor chmod, ensure-gh-cli)
kind: bug
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-11-30T21:09:13.850Z
updated_at: 2026-11-30T21:09:13.850Z
---
Fail on unmodified main (64cf93d8) in a cloud container, so pre-push rejects every push there. (1) doctor-orphaned-dependencies 'reports every write failure and leaves the store repairable' simulates a write failure with chmod 0o555 on the issues dir; root ignores directory permissions, so doctor --fix succeeds. (2) ensure-gh-cli-script 'removes a colliding extension before a checksum failure' and 'quarantines a competing canonical target when mv nests the staged directory' pick up the host /usr/local/bin/gh (v2.89.0, below required v2.97.0) through the test PATH. Fix the tests to be independent of uid and host binaries (e.g. a write-failure seam instead of chmod; a hermetic PATH), not by skipping.
