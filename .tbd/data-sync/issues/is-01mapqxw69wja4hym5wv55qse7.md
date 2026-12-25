---
type: is
id: is-01mapqxw69wja4hym5wv55qse7
title: Wire or remove dead tbd sync --fix CLI flag in sync.ts and tbd-design.md
kind: task
status: open
priority: 2
version: 1
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
labels: []
dependencies: []
parent_id: is-01manaqd6v00q8q5q7hy06sde6
created_at: 2026-12-25T13:58:27.272Z
updated_at: 2026-12-25T13:58:27.272Z
---
Review finding H13: packages/tbd/src/cli/commands/sync.ts declares --fix on SyncOptions (L108, L1932) but options.fix is never read anywhere in SyncHandler; data-context.ts auto-repairs missing/prunable unconditionally and throws on corrupted worktrees. Decide whether to wire options.fix to invoke doctor repair or deprecate/remove the dead flag, and update packages/tbd/docs/tbd-design.md:3985.
