---
type: is
id: is-01maagq8214q3vnn2rhvwrrsrf
title: Trim bundled file-locking guideline from 4,867 words to ~2,400-2,800 words and shrink SKILL.md description
kind: task
status: open
priority: 1
version: 2
labels: []
dependencies:
  - type: blocks
    target: is-01maagq8f6br7rw48amr81mfm6
parent_id: is-01maagq6stkr5p29w9fcjfqttp
created_at: 2026-12-20T20:01:36.832Z
updated_at: 2026-12-20T20:01:37.253Z
---
HOLD until strif v4.0.0 stabilizes. Cut ~45% bloat and strif-specific API minutiae from packages/tbd/docs/guidelines/file-locking-and-concurrency-guidelines.md (currently 4,867 words = 2.2x filesystem-rules.md, vs Issue #386 1,500-2,000-word target) while keeping every safety invariant intact. Halve the 78-word frontmatter description (copied into all 3 always-loaded SKILL.md files) to ~35-40 words and regenerate synced skill/README artifacts. Deduplicate general file-locking research in research-2026-12-13-file-locking-and-concurrency.md (~8,464 -> ~5,000-5,500 words, completing tbd-rm6u).
