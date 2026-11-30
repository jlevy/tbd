---
type: is
id: is-01m8qbpnsrxd4n9s5kzrdafd7y
title: "PR #348 C1: `packages/tbd/src/cli/commands/doctor.ts:2319`. Generate the portable and Claude skills with an existing cached copy of a configured, unavailable shortcut. Both report `c"
kind: bug
status: in_progress
priority: 2
version: 2
delegate: codex@f251a08bfebe
labels: []
dependencies: []
parent_id: is-01m8qbp30xf9nqra7mxb8z5n3h
hold: null
hold_until: null
created_at: 2026-11-30T23:12:39.224Z
updated_at: 2026-11-30T23:12:39.980Z
started_at: 2026-11-30T23:12:39.979Z
---
C1 (Medium), PR #348, https://github.com/jlevy/tbd/pull/348#pullrequestreview-6122207467

`packages/tbd/src/cli/commands/doctor.ts:2319`. Generate the portable and Claude skills with an existing cached copy of a configured, unavailable shortcut. Both report `current`. Remove that ignored copy to simulate a fresh checkout and refresh all locally available docs. Both unchanged skills now report `stale managed file` and recommend setup. Regeneration on this client drops the other version’s shortcut from both tracked directories. **Fix:** When the rendered directory differs, account for configured shortcut or guideline inputs that the running client cannot reconstruct. Report unknown freshness for a difference attributable to those missing inputs. Keep the current verdict for an exact match and detect unrelated edits. Test the same tracked skills with warm and cold caches.
