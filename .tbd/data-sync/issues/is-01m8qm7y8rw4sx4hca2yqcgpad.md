---
type: is
id: is-01m8qm7y8rw4sx4hca2yqcgpad
title: Prepare and validate the get-tbd v0.12.0 release candidate
kind: task
status: in_progress
priority: 1
version: 10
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
updated_at: 2026-12-01T04:23:24.074Z
started_at: 2026-12-01T01:41:54.158Z
closed_at: null
close_reason: null
resolution: null
duplicate_of: null
---
Refresh release PR #341 on main after the reviewed Phase 1 implementation in PR #347 and the doc-cache fix in PR #348. Review and explicitly triage remaining PRs and real release-blocking regressions. Update release notes and prove the packed upgrade gates for the candidate. PR: https://github.com/jlevy/tbd/pull/341. Integrated main: 03d32742cffe20ee84b970912c216bd2126195f0.

## Notes

Release scope includes #347, #348, #349 and #345 already on main, the approved #340 guidance and #21 design, and the reviewed #332 launcher and #350 sync fixes. #340 landed as 13258829 and #21 as 6e291e3a. Continue with exact independent review, checks, and verified merge for #332 and #350 before freezing #341. The user approved merging #341 and publishing v0.12.0 after green CI on its exact merge commit.

Changelog heading revision 7d18fd1f passed hosted CI. Local trial a5f81424 tests early f101/f08 integration, including 8 packed upgrade scenarios, packed web, build, metadata, production audit and 32 age checks. The actual release candidate needs its own exact package and downstream proof.

Previous candidate evidence: c0d6798c269b58fdbe67a0852824425663636a91 passed the exact-head CI run 46561484588 and senior review 6124140696. Release build, metadata, packaged web proof, eight packaged upgrade scenarios, production audit, and 31 package-age checks passed. The exact tarball SHA-256 is 444d08e47f6306a86f08db6488ac7c3ceae744cacf64b971721558941008e817. Downstream tryscript at 469a2b4bec8e3f0dbe17177f3eeeb762588cf606 passed 481 tests and repeat setup changed no files. Final integrated main CI is run 46560813720. The release PR remains open; publishing requires green CI on its merge commit before tagging.
