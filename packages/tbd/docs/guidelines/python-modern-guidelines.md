---
title: Python Modern Guidelines
description: Guidelines for modern Python projects using uv, with a few more opinionated practices
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: python
---
# Python Modern Guidelines

**Related**: `python-rules` (general Python coding rules), `python-cli-patterns` (for
CLI tools), `filesystem-rules` (atomic file publication), `supply-chain-hardening`
(package cool-off, pinning, and audit policy), `ci-and-gates-rules` (CI verification and
job boundaries), `release-engineering-rules` (build-once promotion and trusted
publishing), and `release-notes-guidelines` (release note format).

These are rules for a modern Python project using uv.

## Support Only Modern Python Versions

Write for Python 3.11–3.15 (Python 3.10 reached end of life in October 2026). Do NOT
write code to support earlier versions of Python.
Always use modern Python practices appropriate for Python 3.11–3.15.

Always use full type annotations, generics, and other modern practices.

## Very Strongly Prefer `uv`!

Unless there is a compelling reason for backward compatibility, use `uv`. Use `uv` for
all Python package management and project workflows.
Use modern `uv` commands: `uv sync`, `uv run ...`, `uv add ...`. Prefer `uv add` over
`uv pip install`.

DO NOT use `pip`, `pipx`, `pyenv`, `twine`, `virtualenv`, or `poetry` or any other older
Python packaging tools unless absolutely necessary.

Follow `supply-chain-hardening` for dependency and tool execution:

- **No unpinned `uvx`:** Prefer project-pinned tools installed in PEP 735
  `[dependency-groups]` and invoked with `uv run <tool>`. For external one-off CLIs that
  are not project dependencies, never run bare unpinned `uvx <tool>` or `@latest`; pass
  an exact version, isolation, and the cool-off:
  `uvx --isolated --exclude-newer "14 days" tool@X.Y.Z` (or for persistent installs,
  `uv tool install --exclude-newer "14 days" tool==X.Y.Z`).
- **PEP 735 `[dependency-groups]`:** Put test, lint, and type-checking tools (such as
  `pytest`, `ruff`, `basedpyright`, and `pip-audit`) in `[dependency-groups]` (e.g.,
  `dev = [...]`) rather than legacy `[tool.uv] dev-dependencies`.
- **Committed `uv.lock` and `--locked` in CI:** Always commit `uv.lock` and install with
  `uv sync --locked` (and `uv run --locked`) in CI so builds fail closed on lockfile
  drift instead of silently re-resolving dependencies.
- **14-day cool-off, wheel-only builds, and auditing:** Configure
  `exclude-newer = "14 days"` in `[tool.uv]` in `pyproject.toml` (or `uv.toml`) and set
  `UV_EXCLUDE_NEWER="14 days"` in developer and CI environments (relative durations
  require `uv >= 0.9.17`). Set `UV_NO_BUILD=1` by default to refuse untrusted PyPI sdist
  build execution (with narrow per-package overrides only where building from source is
  required), and run `pip-audit` after dependency changes and in CI.
- **Modern Ruff config:** Put Ruff lint rules under `[tool.ruff.lint]` in
  `pyproject.toml` rather than deprecated top-level `[tool.ruff]` lint keys.

[Read the uv docs overview here](https://docs.astral.sh/uv/llms.txt) to find the
appropriate docs.

## Always Atomically Publish Files Completed in One Operation

Always use atomic publication when one operation creates and completes an output file,
whether the destination is new or replaced and whether the file is durable state, a
report, an export, a cache entry, or a temporary artifact.
A direct `Path.write_text`, `Path.write_bytes`, or truncating `open(..., "w")` can leave
that path empty or partial if the process stops during the write.

Strongly prefer [Strif](https://github.com/jlevy/strif) for this contract.
Its `atomic_output_file` context manager gives any pathname-based producer a private
path in the destination directory and installs that path only after the context exits
successfully. For whole strings or byte buffers, use its `atomic_write_text` or
`atomic_write_bytes` convenience function.

```python
from strif import atomic_output_file, atomic_write_text

atomic_write_text("state/report.json", report_json, make_parents=True)

# Use the context manager when the producer needs an output pathname.
with atomic_output_file("state/report.pdf", make_parents=True) as staged_path:
    render_pdf(staged_path)
```

Append and live streams intentionally expose incremental output and need their own
primitives. A private staging file is not itself published output.
Create-only output still needs staged publication, but its final commit must atomically
refuse an existing destination rather than replace it.
See `filesystem-rules` for these contracts.

Do not pass `backup_suffix` when readers require uninterrupted destination visibility:
Strif moves the old destination to the backup before installing the new one, so the
destination is briefly absent.
Strif provides atomic visibility but does not promise that the replacement survives
power loss; use a durability-specific implementation when that is part of the contract.

## String Abbreviations, Plurals, and Date, Time, and Time Delta Formats

Use [prettyfmt](https://github.com/jlevy/prettyfmt) to format human friendly log outputs
of more complex date, time, ages of items, or objects.
It is small, recent, and has fewer dependencies than other libraries.

```python
# Docs from https://github.com/jlevy/prettyfmt:
from dataclasses import dataclass
from pathlib import Path

from prettyfmt import (
    abbrev_obj,
    abbrev_on_words,
    abbrev_phrase_in_middle,
    abbrev_str,
    fmt_age,
    fmt_count_items,
    fmt_paras,
    fmt_size_dual,
    fmt_size_human,
    fmt_timedelta,
    fmt_words,
    plural,
    sanitize_title,
    slugify_kebab,
    slugify_snake,
)

# Simple abbreviations of objects:
abbrev_obj({"a": "very " * 100 + "long", "b": 23})
# -> "{a='very very very very very very very very very very very very ver…', b=23}"

abbrev_obj(["word " * i for i in range(10)], field_max_len=10, list_max_len=4)
# -> "['', 'word ', 'word word ', 'word word…', …]"

# Abbreviate by character length.
abbrev_str("very " * 100 + "long", 32)
# -> 'very very very very very very v…'

# Abbreviate by character length but don't break words.
abbrev_on_words("very " * 100 + "long", 30)
# -> 'very very very very very very…'

# My favorite, abbreviate but don't break words and keep a few words
# on the end since they might be useful.
abbrev_phrase_in_middle("very " * 100 + "long", 40)
# -> 'very very very very … very very very long'

# Clean up and abbreviate long document titles:
ugly_title = (
    "A  Very\tVery Very Needlessly Long  {Strange} Document Title"
    " [final edited draft23]"
)
sanitized = sanitize_title(ugly_title)
# -> 'A Very Very Very Needlessly Long Strange Document Title final edited draft23'
abbrev_phrase_in_middle(sanitized)
# -> 'A Very Very Very Needlessly Long Strange … final edited draft23'

# Underscore and dash slugify based on this:
slugify_snake("Crème Brûlée Recipe & Notes")
# -> 'crème_brûlée_recipe_notes'

slugify_snake("Crème Brûlée Recipe & Notes", ascii=True)
# -> 'creme_brulee_recipe_notes'

slugify_kebab("你好世界 Hello World")
# -> '你好世界-hello-world'

slugify_kebab("你好世界 Hello World", ascii=True)
# -> 'ni-hao-shi-jie-hello-world'

# Formatting durations. Good for logging runtimes:
fmt_timedelta(3.33333)
# -> '3s'
fmt_timedelta(0.33333)
# -> '333ms'
fmt_timedelta(0.033333)
# -> '33.33ms'
fmt_timedelta(0.0033333)
# -> '3.33ms'
fmt_timedelta(0.00033333)
# -> '333µs'
fmt_timedelta(0.000033333)
# -> '33µs'
fmt_timedelta(3333333)
# -> '39d'

# Ages in seconds or deltas.
# Note we use a sensible single numeral to keep things brief, e.g.
# "33 days ago" and not the messier "1 month and 3 days ago".
# This is important in file listings, etc, where we want to optimize
# for space and legibility.
fmt_age(60 * 60 * 24 * 33)
# -> '33 days ago'

fmt_age(60 * 60 * 24 * 33, brief=True)
# -> '33d ago'

# Use fast lazy import of the minimal pluralizer library.
plural(2, "banana")
# -> 'bananas'

# Simple plurals.
fmt_count_items(23, "banana")
# -> '23 bananas'

fmt_count_items(1, "banana")
# -> '1 banana'

# Sizes
fmt_size_human(12000000)
# -> '11.4M'

fmt_size_dual(12000000)
# -> '11.4M (12000000 bytes)'

# Helpful making __str__() methods or printing output:
fmt_words("Hello", None, "", "world!")
# -> 'Hello world!'

fmt_paras(fmt_words("Hello", "world!"), "", "Goodbye.")
# -> 'Hello world!\n\nGoodbye.'


# Example of `abbrev_obj` to customize __str__().
# Allows sorting and truncating based on key and value.
@dataclass
class MyThing:
    file_path: Path
    title: str
    url: str
    body: str

    def __str__(self) -> str:
        return abbrev_obj(
            self,
            # Put an abbreviated title first, then the file path, then the url.
            # The `body` field will be omitted.
            key_filter={
                "title": 64,
                "file_path": 0,
                "url": 128,
            },
        )


str(
    MyThing(
        file_path=Path("/tmp/file.txt"),
        title="Something " + "blah " * 50,
        url="https://www.example.com",
        body="...",
    )
)
# -> "MyThing(title='Something blah blah blah blah blah blah blah blah blah blah blah…', file_path=/tmp/file.txt, url=https://www.example.com)"
```

## Releasing (Tag-Triggered, No Changesets)

For publishing Python packages to PyPI, follow the
[`simple-modern-uv`](https://github.com/jlevy/simple-modern-uv) template’s model—it is
the standard for tbd’s Python projects—along with `release-engineering-rules`,
`ci-and-gates-rules`, and `supply-chain-hardening`. The same clean principles as the
TypeScript guidance apply: no changesets, releases cut from clean conventional commits.

- **Dynamic versioning from the git tag** via
  [`uv-dynamic-versioning`](https://github.com/ninoseki/uv-dynamic-versioning)—the tag
  *is* the version (no manual `version =` bump in `pyproject.toml`, no version commit).
  Note that `uv-dynamic-versioning` requires `build-backend = "hatchling.build"` (it is
  incompatible with `uv init`’s default `uv_build` backend) and requires
  `fetch-depth: 0` when checking out in CI so git tags are available.
- **Two-job release workflow (build-once, least-privilege publish):** Follow
  `release-engineering-rules` and `ci-and-gates-rules` by pinning every third-party
  GitHub Action to a full 40-character commit SHA (`<sha> # vN`), setting top-level
  `permissions: {}` (granting each job only what it needs), setting `cache-mode: none`,
  defining `concurrency` and `timeout-minutes` on every job, and splitting build from
  publish:
  1. **`build` job (`permissions: { contents: read }`).** Check out the tagged commit
     with `fetch-depth: 0` and `persist-credentials: false` and disable action caches
     (`enable-cache: false` / `cache-mode: none`). Sync the locked quality tools and
     build backend, run the project’s verification commands in that environment, and
     build the sdist and wheel once after the checks pass.
     This example uses `dev` and `build` dependency groups.

     ```bash
     set -e
     uv sync --locked --group dev --group build
     uv run --no-sync ruff format --check .
     uv run --no-sync ruff check .
     uv run --no-sync basedpyright
     uv run --no-sync pytest
     uv build --clear --no-build-isolation --offline
     ```

     Install the built wheel in an isolated environment, smoke-test `--version` and the
     primary entry points, then upload `dist/*` as a workflow artifact.

  2. **`publish` job (checkout-free, protected `pypi` environment):** depends on
     `build`, does **not** check out repository code, downloads only the validated
     `dist` artifact by ID, sets `UV_NO_CONFIG: "1"`, runs inside a protected
     `environment: pypi` with job-scoped `permissions: { id-token: write }`, and
     publishes those exact artifacts with
     `uv publish --trusted-publishing always`—**PyPI Trusted Publishing (OIDC), no API
     token**.
- **Supply-chain cool-off and lockfile enforcement in CI:** set
  `exclude-newer = "14 days"` in `pyproject.toml`/`uv.toml` and
  `UV_EXCLUDE_NEWER="14 days"` in CI (per `supply-chain-hardening`), and use
  `uv sync --locked` so release builds never silently resolve unreviewed packages.
- **Release notes** are written per `release-notes-guidelines` from the commits since
  the last tag—there is no per-PR changeset file.
- Expose the version at runtime with `importlib.metadata.version("<pkg>")`.

So a release is just: clean commits → create the GitHub release/tag `vX.Y.Z` → CI
builds, smoke-tests the wheel, and publishes the validated artifact.
Projects generated from `simple-modern-uv` include a rendered `docs/publishing.md`
(generated from the template’s publishing doc) covering first-time Trusted Publisher
setup.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
