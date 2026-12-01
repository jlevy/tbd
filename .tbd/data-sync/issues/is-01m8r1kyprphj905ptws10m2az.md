---
type: is
id: is-01m8r1kyprphj905ptws10m2az
title: Keep generated tbd agent Markdown compliant with Common Docs
kind: bug
status: closed
priority: 2
version: 4
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-12-01T05:35:38.711Z
updated_at: 2026-12-01T06:44:21.171Z
started_at: 2026-12-01T05:37:08.958Z
closed_at: 2026-12-01T06:44:21.170Z
close_reason: "Merged in #341 at ad0f2e0d after exact Astra Review D, seven hosted checks, all package gates, the targeted formatter regression, and full downstream verification. Generated skills and Claude definitions have one terminal Common Docs footer. Installed Markdown stays byte-identical under the pinned formatter and repeated setup."
resolution: null
duplicate_of: null
---
Final v0.12.0 archive at 1ab9eb29 upgraded unmodified KPress 297a251 but its native make verify flagged four generated .claude/agents/tbd-*.md files without the Common Documentation Guidelines footer. Add the canonical footer to Claude Markdown generation, verify exactly one footer and preserved f100/f101 rollout boundaries, and rerun the exact audited first-party downstream gate. Track through release PR #341.

## Notes

The exact 58be248e package fixed the missing Claude footer. A clean, freshly audited Softschema b999f83 upgrade then reproduced a native format-check failure in the tbd skill and four Claude agent Markdown files. Preserve the wording and management stamps while correcting the source. Then rerun review, CI, packaging, and downstream checks at the new exact head.
