---
type: is
id: is-01m8qm7y8rw4sx4hca2yqcgpad
title: Prepare and validate the get-tbd v0.12.0 release candidate
kind: task
status: closed
priority: 1
version: 7
delegate: codex@spud10
labels: []
dependencies: []
child_order_hints:
  - is-01m8qm9gd60zbxjjqgdmnke6ar
  - is-01m8qmm9c53r5yy4jy81wgqqfm
hold: null
hold_until: null
review: null
created_at: 2026-12-01T01:41:53.558Z
updated_at: 2026-12-01T03:15:05.273Z
started_at: 2026-12-01T01:41:54.158Z
closed_at: 2026-12-01T03:15:05.272Z
close_reason: "Prepared published release PR #341 at c0d6798c on integrated main 03d32742. Formal senior review and all exact-head CI passed (main 46560813720; candidate 46561484588), with all packed scenarios and downstream evidence recorded. The release PR is open for approval."
resolution: null
duplicate_of: null
---
Refresh release PR #341 on main after the reviewed Phase 1 implementation in PR #347 and the doc-cache fix in PR #348. Review and explicitly triage remaining PRs and real release-blocking regressions. Update release notes and prove the packed upgrade gates for the candidate. PR: https://github.com/jlevy/tbd/pull/341. Integrated main: 03d32742cffe20ee84b970912c216bd2126195f0.

## Notes

Include #347, #348, and the reviewed fixes from #349 and #345. #349 addresses the reproducible lock recovery CI failure on main. #345 completes the named Linear issue read workflow in #344. Resolve both before freezing package and downstream evidence.

Defer #332 while mixed-version hook setup duplicates handlers and the fallback can be unavailable inside the cool-off window. Follow-ups tbd-s6ff and tbd-2i2b remain open. Treat #340 as a separate supply-chain policy decision in tbd-zo2l. Keep #21 in its design track. The broader Linear key/URL presentation in #343 remains a separate UX follow-up. The reported concurrent-fetch lag and workaround are tracked in tbd-h3ou.

Published candidate c0d6798c269b58fdbe67a0852824425663636a91 passed the exact-head CI run 46561484588 and senior review 6124140696. Release build, metadata, packaged web proof, eight packaged upgrade scenarios, production audit, and 31 package-age checks passed. The exact tarball SHA-256 is 444d08e47f6306a86f08db6488ac7c3ceae744cacf64b971721558941008e817. Downstream tryscript at 469a2b4bec8e3f0dbe17177f3eeeb762588cf606 passed 481 tests and repeat setup changed no files. Final integrated main CI is run 46560813720. The release PR remains open; publishing requires green CI on its merge commit before tagging.
