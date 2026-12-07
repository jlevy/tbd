---
type: is
id: is-01m98stx6m9t4yf9vqvx4wj0wd
title: Preserve customized Antigravity and Gemini hooks during setup and uninstall
kind: bug
status: in_progress
priority: 1
version: 3
spec_path: docs/project/specs/active/plan-2026-12-06-antigravity-gemini-and-agent-ergonomics.md
delegate: claude-code@spud10.local
labels: []
dependencies:
  - type: blocks
    target: is-01m98sv4df5k592efydm0xc9pa
hold: null
hold_until: null
created_at: 2026-12-07T17:46:43.283Z
updated_at: 2026-12-07T17:46:50.666Z
started_at: 2026-12-07T17:46:50.065Z
---
Release review of 24badcc7 reproduced setup resetting user-edited Antigravity timeouts and matchers and Gemini CLI timeouts. Uninstall removed the customized hook entries and a locally edited launcher retaining the generated header. Detect exact generated wiring and preserve ambiguous or customized settings and referenced launchers while still upgrading and uninstalling untouched managed files.
