---
title: Python CLI Patterns
description: Modern Python CLI architecture, with a clear boundary between Python programs and Rust executables distributed through Python wheels
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: python
---
# Python CLI Patterns

**Related**: `python-rules`, `python-modern-guidelines`, `error-handling-rules`,
`general-testing-rules`, `golden-testing-guidelines`, `ci-and-gates-rules`,
`supply-chain-hardening`, `rust-cli-rules`, and `rust-release-rules`.

## Distinguish a Python CLI From a Rust Binary Wheel

Use this guideline when Python implements the program: argument parsing, business logic,
imports, and runtime behavior all depend on a Python interpreter.

A wheel built by Maturin with `bindings = "bin"` can instead contain a standalone Rust
executable as its installed command.
That is a Rust CLI using PyPI and uv as a convenience distribution channel, not a Python
CLI. It needs no Python downloader, runtime wrapper, importable placeholder module, or
first-run network fetch.
Apply `rust-cli-rules` to its behavior and `rust-release-rules` to its wheel and uv
commands.

An importable PyO3 extension is a third case: it exposes a Python API and therefore has
Python ABI, interpreter, typing, and packaging commitments.
Give that product surface a separate crate, package, or lifecycle when its dependencies
and compatibility policy differ.
Do not publish an empty package to reserve a future name, and do not make a standalone
Rust CLI Python-dependent merely to preserve a possible future binding.

## Recommended Stack

- **uv** for package management, venvs, Python versions
- **Typer**, **argparse** with **rich-argparse** (imported as `rich_argparse`), or
  **Cyclopts** for the CLI framework
- **Rich** for terminal output, tables, progress
- **Ruff** for linting and formatting
- **BasedPyright** for type checking
- **pytest** for testing, with the `tmp_path` retention policy in `python-rules`

## Key Patterns

### Directory Structure

```text
src/myproject/
├── __init__.py             # Package entry, __version__ export
├── cli.py                  # Main entry point, app setup
├── commands/               # Command implementations
├── lib/                    # Shared utilities and base classes
│   ├── base_command.py     # Base class for handlers
│   ├── output_manager.py   # Unified output handling
│   └── formatters.py       # Domain-specific formatters
└── models/
    └── options.py          # TypedDict or dataclass for command options
```

Avoid naming a subpackage or module `types/` (or `types.py`), which shadows Python’s
standard-library `types` module in tooling and unqualified import contexts.

### Agent and CI Compatibility

Support automation with explicit flags:

- `--format text|json|jsonl`: Output format
- `--color=auto|always|never`: Explicit ANSI color control (`auto` checks TTY and
  `NO_COLOR`)
- `--no-progress`: Disable spinners (critical for AI agents)
- `--non-interactive`: Disable prompts (only if the CLI has interactive prompts)
- `--yes` / `-y`: Assume yes to confirmations (only if the CLI has confirmations)

Respect environment variables:

- `CI`: Set by GitHub Actions, GitLab CI, etc.
- [`NO_COLOR`](https://no-color.org/): Disable colors whenever `NO_COLOR` is set and
  non-empty (`bool(os.environ.get("NO_COLOR"))`; an empty value does not disable color)

### Dual Output Mode (Text and JSON)

Use `OutputManager` for format switching:

- Data (results) -> stdout, always
- Success messages -> stdout, text mode only
- Errors/warnings -> stderr, always
- Spinners/progress -> stderr, TTY only

With Rich, instantiate separate consoles—`Console()` for primary stdout output and
`Console(stderr=True)` for diagnostics, warnings, errors, and spinners—so progress and
status messages never corrupt piped stdout or JSON output.

### Base Command Pattern

Centralize common functionality:

- Context extraction from the CLI framework context (for example, a Typer/Click context
  or parsed `argparse.Namespace`)
- Output management initialization
- Error handling with consistent formatting
- Dry-run checking

### Error Handling

Define custom exceptions with exit codes:

- `CLIError`: Base exception (exit code `1`)
- `ValidationError`: Input validation failed (exit code `2`)
- `UserCancelled`: User cancelled (exit code `1`, matching `typer.Abort`/`click.Abort`,
  or `130` for `SIGINT`; never `0`, so chained shell commands like `cmd1 && cmd2` do not
  proceed after cancellation)

Exit codes: `0` success, `1` error or user cancellation, `2` validation/usage error,
`130` interrupted (`SIGINT`).

Handle `BrokenPipeError` (`EPIPE`) narrowly at the primary stdout rendering boundary:
when a downstream consumer closes the pipe early (for example, `mycli list | head`)
after the command’s required work has already succeeded, catch `BrokenPipeError` on
stdout, suppress Python’s shutdown flush warning, and exit `0`. Do **not** install a
blanket top-level `BrokenPipeError` handler that masks broken pipes on child processes,
sockets, or output files, or that turns a failed command into exit `0` if stderr breaks
while reporting an error.

See `error-handling-rules` (especially Principle 6) for the full exit-code and
broken-pipe contract.

### Version Handling

Use `uv-dynamic-versioning` for git-based versions:

- Version derived from git tags (no manual version bumping required)
- Requires `build-backend = "hatchling.build"` in `pyproject.toml` (incompatible with
  `uv init`’s default `uv_build` backend) and `fetch-depth: 0` in CI checkouts so tags
  are present
- Export `__version__` in `__init__.py` via `importlib.metadata.version("<dist-name>")`,
  catching `importlib.metadata.PackageNotFoundError` (for example, falling back to
  `"0.0.0+unknown"` only when running uninstalled from a source tree without metadata)

## Best Practices

1. Disable spinners/progress in non-TTY contexts and route them to
   `Console(stderr=True)`
2. Route output correctly: data to stdout, errors and diagnostics to stderr
3. Support `--dry-run` for safe testing of destructive commands
4. Separate handlers from command definitions for testability
5. Use `TypedDict` or dataclasses for type-safe options
6. Combine fast in-process command tests with packaged-executable golden tests:
   - For fast unit tests with Typer’s/Click’s `CliRunner`, note that Click 8.2+ removed
     the `mix_stderr` parameter (`CliRunner()` separates streams by default; assert on
     `result.stdout`, `result.stderr`, and combined `result.output`).
   - Add subprocess golden tests against the built/installed console entry point (per
     `general-testing-rules`, `golden-testing-guidelines`, and `ci-and-gates-rules`) to
     verify packaging, entry-point wiring, real stream separation, exit codes, and
     `EPIPE`/signal behavior.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
