---
type: is
id: is-01m9qxgtefddv9m0z4hxppbdmj
title: Add research brief and bundled guideline file-locking-and-concurrency-rules (#386)
kind: task
status: open
priority: 2
version: 1
labels: []
dependencies: []
created_at: 2026-12-13T14:39:43.549Z
updated_at: 2026-12-13T14:39:43.549Z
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
