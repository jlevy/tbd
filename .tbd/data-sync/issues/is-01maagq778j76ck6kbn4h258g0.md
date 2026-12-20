---
type: is
id: is-01maagq778j76ck6kbn4h258g0
title: Align flock vs mkdir_lock policy across tbd#387 and strif docs (remove split-brain disclaimer)
kind: task
status: open
priority: 1
version: 2
labels: []
dependencies:
  - type: blocks
    target: is-01maagq8214q3vnn2rhvwrrsrf
parent_id: is-01maagq6stkr5p29w9fcjfqttp
created_at: 2026-12-20T20:01:35.975Z
updated_at: 2026-12-20T20:01:36.832Z
---
HOLD until strif v4.0.0 stabilizes. Resolve the policy reversal in commits b6457c2c/f38c1d9a and delete the cross-repo contradiction (guideline:38-39, research:16-18) telling readers to ignore strif Part 1. Align tbd#387 (guideline, research brief, python-rules.md) with the stabilized strif v4.0.0 docs so both jlevy repos give one consistent recommendation.
