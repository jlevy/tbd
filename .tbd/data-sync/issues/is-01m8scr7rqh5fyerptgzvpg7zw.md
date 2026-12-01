---
type: is
id: is-01m8scr7rqh5fyerptgzvpg7zw
title: "PR #351 C1: shipped platform guidelines restore caches in credentialed release jobs"
kind: bug
status: closed
priority: 2
version: 3
delegate: claude-code@vm
labels: []
dependencies: []
parent_id: is-01m8scr328ecwk8fqt4w8e1809
hold: null
hold_until: null
review: null
created_at: 2026-12-01T18:09:27.831Z
updated_at: 2026-12-01T19:14:32.577Z
started_at: 2026-12-01T18:10:11.986Z
closed_at: 2026-12-01T19:14:32.577Z
close_reason: "PR #351 C1: my fix 3410652e (cache-mode none and no cache in the pnpm, Electron, Tauri, and Bun release examples) is an ancestor of b80633f5; f970295b extended it to the pnpm CI samples. Another session addressed the same finding in parallel; its bead tbd-x9w6 tracks the text at head b80633f5, dispositioned at https://github.com/jlevy/tbd/pull/351#issuecomment-7321707141. CI at b80633f5: Actions run 46719358870, 6/6 success."
resolution: duplicate
duplicate_of: is-01m8sdnhyqaxksd44zh5bbr2rf
---
Medium finding C1 on PR #351 (https://github.com/jlevy/tbd/pull/351#issuecomment-7320317843). pnpm-monorepo-patterns.md:792-830 and :1341-1378, electron-app-development-patterns.md:2446-2505, tauri-app-development-patterns.md:1114 and :1401 contradict packages/tbd/docs/guidelines/ci-and-gates-rules.md:270-274. pnpm CI examples at :1255, :1282, :1296 save from pull requests.
