---
type: is
id: is-01m8wefm90b5p911tky2jrnhxw
title: Replace gray-matter to cut ~316 KB from CLI startup
kind: task
status: open
priority: 3
version: 1
labels: []
dependencies: []
created_at: 2026-12-02T22:37:26.176Z
updated_at: 2026-12-02T22:37:26.176Z
---
After the lazy renderer and full bundling (claude/cli-startup), gray-matter and its deps (js-yaml 3, esprima) are the largest remaining startup bytes, and bundling it needs a rolldown EVAL warning filter in tsdown.config.ts. tbd already replaces its JS engine and rejects non-YAML front matter. Replace with a small front-matter splitter over the yaml package; remove the filter.
