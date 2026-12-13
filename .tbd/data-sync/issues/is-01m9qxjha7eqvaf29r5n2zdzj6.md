---
type: is
id: is-01m9qxjha7eqvaf29r5n2zdzj6
title: Age-bound stale lock tombstone pruning in doctor clearableLockSidecars
kind: bug
status: open
priority: 2
version: 1
spec_path: docs/project/specs/active/plan-2026-08-28-sync-convergence-and-stability.md
labels: []
dependencies: []
parent_id: is-01m14yzbwwg92e5k7z7d4kyn00
created_at: 2026-12-13T14:40:39.738Z
updated_at: 2026-12-13T14:40:39.738Z
---
`clearableLockSidecars` and `checkAbandonedLockRecords` (`packages/tbd/src/cli/commands/doctor.ts:839-843, :3153-3155`) delete any `.stale-<token>` quarantine directory whose owner is dead on this host with no age bound.

Inferred ABA interleaving (from #386 review https://github.com/jlevy/tbd/issues/386#issuecomment-7673842082 R3):
1. Waiter W1 and waiter W2 both observe dead owner token `T`.
2. W2 stalls right before `rename(lockPath, .stale-T)`.
3. W1 quarantines the dead lock to `.stale-T`; successor S acquires `lockPath`.
4. `tbd doctor --fix` removes `.stale-T` immediately because `T`'s PID is dead.
5. W2 resumes and executes `rename(lockPath, .stale-T)`, which now succeeds and displaces live holder S.

Fix:
- Retain `.stale-*` tombstones (and `.owner-*` sidecars) until their age exceeds the maximum acquisition timeout by a wide safety margin before `clearableLockSidecars` marks them removable.
- Document in `lockfile.ts` and `doctor.ts` that pruned-tombstone ABA safety is time-bounded by that retention window.
- Add unit tests in `tests/doctor-clearable-lock-sidecars.test.ts` verifying young dead-owner `.stale-*` sidecars are retained and expired ones are cleared.
