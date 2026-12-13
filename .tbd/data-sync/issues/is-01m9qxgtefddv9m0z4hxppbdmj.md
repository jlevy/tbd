---
type: is
id: is-01m9qxgtefddv9m0z4hxppbdmj
title: Add research brief and bundled guideline file-locking-and-concurrency-guidelines (#386)
kind: task
status: closed
priority: 2
version: 10
delegate: antigravity-72e84a5c@spud10.local
labels: []
dependencies: []
child_order_hints:
  - is-01m9r182t1553b48vzhy9dg3d7
  - is-01m9r191b7bsp6hkkwffk6gv3n
  - is-01m9r1a4hqdmgv622d4ka6dfxc
  - is-01m9r1at13xafc2a9z908kjbt5
  - is-01m9r1b7g128416nnq8k6047dh
  - is-01m9rmdacap1zw8d1skf3tf9bz
hold: null
hold_until: null
review: null
created_at: 2026-12-13T14:39:43.549Z
updated_at: 2026-12-13T21:39:47.656Z
started_at: 2026-12-13T15:44:08.251Z
closed_at: 2026-12-13T21:39:47.656Z
close_reason: "Fixed in PR #387 (head a8eaaca2, CI 11/11 passed in run 49166159038, Review A addressed with marked dispositions, guided review verified ready)"
resolution: null
duplicate_of: null
---
Move the reconciled and source-verified #386 plan into `tbd` as a two-document pair:

1. In-repo research brief: `docs/project/research/current/research-2026-12-13-file-locking-and-concurrency.md` (linked from `docs/docs-overview.md`).
2. Bundled coding guideline: `packages/tbd/docs/guidelines/file-locking-and-concurrency-rules.md`.

Registration and verification required:
- Add `'file-locking-and-concurrency-rules'` to `CROSS_CUTTING_NAMES` in `packages/tbd/src/file/doc-cache.ts`.
- Add routing assertions in `packages/tbd/tests/guideline-groups.test.ts` and `packages/tbd/tests/guideline-budget.test.ts`.
- Regenerate `README.md` via `pnpm --filter get-tbd generate:readme`.
- Add cross-references in `filesystem-rules.md`, `code-review-rules.md` (surface table and quick-scan row), `review-code-correctness.md`, `python-modern-guidelines.md`, `python-rules.md`, `typescript-rules.md`, and `rust-filesystem-rules.md`.
- Build and validate through the local build (`pnpm build`, `node packages/tbd/dist/bin.mjs docs sync`, `node packages/tbd/dist/bin.mjs setup --auto`, `guidelines` lookup) and run full quality gates.

Reference: https://github.com/jlevy/tbd/issues/386

## Notes

Renamed from file-locking-and-concurrency-rules to file-locking-and-concurrency-guidelines per user request.
