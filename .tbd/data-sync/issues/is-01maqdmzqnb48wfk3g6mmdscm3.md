---
type: is
id: is-01maqdmzqnb48wfk3g6mmdscm3
title: "PR #390 A11: Use a real SDK call in the error example"
kind: bug
status: closed
priority: 2
version: 3
spec_path: docs/project/reviews/review-2026-12-25-engineering-guidelines-correctness-review.md
delegate: codex@spud10.local
labels: []
dependencies: []
parent_id: is-01maqce2hs2mnn2k312x6asxp2
hold: null
hold_until: null
review: null
created_at: 2026-12-25T20:18:04.659Z
updated_at: 2026-12-25T21:17:11.124Z
started_at: 2026-12-25T20:18:20.943Z
closed_at: 2026-12-25T21:17:11.124Z
close_reason: "Fixed in 0d3cf9b4. All 10 CI jobs and the external check passed. Dispositions: https://github.com/jlevy/tbd/pull/390#issuecomment-8076474144"
resolution: null
duplicate_of: null
---
Medium, Review A on PR #390
https://github.com/jlevy/tbd/pull/390#pullrequestreview-6510073137
packages/tbd/docs/guidelines/error-handling-rules.md:458

`openaiClient.chat` is a resource object. The positive example calls it as a function, and the second `catch` below is unattached. [OpenAI Node SDK](https://github.com/openai/openai-node/blob/main/src/resources/chat/completions/completions.ts)

Fix: Use `client.chat.completions.create({...})` or a named application wrapper and show each catch with its own try block.
