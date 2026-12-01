---
type: is
id: is-01m7khcz77pc6k75erekrh33f0
title: "PR #332 D3: Decide how setup pins tbd_fallback_version inside the 14-day cool-off"
kind: task
status: closed
priority: 2
version: 5
delegate: codex@spud10
labels: []
dependencies: []
hold: null
hold_until: null
review: null
created_at: 2026-11-17T01:19:33.095Z
updated_at: 2026-12-01T05:15:47.595Z
started_at: 2026-12-01T03:32:55.584Z
closed_at: 2026-12-01T05:15:47.593Z
close_reason: "PR #332 merged as bb32a3a8 after the full senior, security, correctness, and follow-up review ledger, final exact CI 46579578151, and native Windows hook plus package-age fixture verification. Codex re-trust remains a documented per-install operator action. Historical delegates retain credit."
resolution: null
duplicate_of: null
---
Review D (Medium), owner decision. setup.ts:2326-2330 stamps tbd_fallback_version with the running release; the hardened launcher runs it under --before=now-14d, so a pin younger than 14 days fails (ETARGET) until it ages. Options: keep the previous pin while the running release is in the cool-off, or keep stamping and print when the pin becomes installable. Also give the missing-npx hint (setup.ts:541) the TBD_COOL_OFF_NOTE. Review: https://github.com/jlevy/tbd/pull/332#pullrequestreview-5930928560

## Notes

D3 (owner decision: no cool-off for the fallback) on side branch claude/harden-hook-launchers-owner-decisions (local in scratchpad/tbd-332-side, on 09285a72; not yet pushed: the push was denied by the permission system) as 66fa7668, with regenerated scripts in c18ffa93. Owning session closes this bead.

Current release candidate decision: choose a separately pinned, published and aged get-tbd fallback instead of stamping the running release. The package-age gate verifies the 0.11.0 pin against the 14-day cutoff. Use brief orientation with the older client to avoid its full-prime doc refresh rewriting tracked configuration. Tested real 0.11.0 local and fallback paths with stale docs and a pending review, and preserved custom prime text. This proposal awaits exact-head #332 review and release merge approval.
