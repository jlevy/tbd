---
type: is
id: is-01m8tr9rmkzfva13vdc0btw8gn
title: "Release B: move the migration target to f09 and re-pin the fallback"
kind: task
status: open
priority: 2
version: 3
spec_path: docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md
labels: []
dependencies:
  - type: blocks
    target: is-01m8tr9ycdzwz6gc12qpbb410z
parent_id: is-01m8q32gv88t4vm3c2gskxbnrv
created_at: 2026-12-02T06:50:30.931Z
updated_at: 2026-12-02T19:46:52.990Z
---
Only after the release containing tbd-q0od (Release A) has been published at least 14 days (SUPPLY-CHAIN-SECURITY.md cool-off). Set CURRENT_FORMAT to f09, set package.json config.tbdFallbackVersion to Release A's version, add the old-client-fails-closed case to tests/cli-format-compatibility.tryscript.md, and stamp this repository with tbd setup --auto. Requires explicit release approval per docs/development.md.

## Notes

From PR #355 review B (B6, B10): (1) set FORMAT_HISTORY.f09.introduced to Release A's actual published version and confirm supportedFormatForVersion(<that version>) returns f09, since the pin test depends on it; (2) once CURRENT_FORMAT is f09, add migration tests for f08 to f09 (and f07 to f09) and their idempotence; review B confirmed in a scratch copy that flipping only CURRENT_FORMAT migrates correctly.
