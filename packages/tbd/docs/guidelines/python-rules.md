---
title: Python Rules
description: General Python coding rules and best practices
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: python
examples:
  - Use Python best practices
---
# Python Rules

**Related**: `python-modern-guidelines` (uv and modern Python practices),
`python-cli-patterns` (for CLI tools), `general-testing-rules` (test concision and
coverage), `general-comment-rules` (comment policy), `supply-chain-hardening` (package
pinning and cool-off), and `ci-and-gates-rules` (CI verification and quality gates).

These are general rules that *must* be followed on this project for Python code.

## Project Setup and Developer Workflows

- Important: BE SURE you read and understand the project setup by reading the
  pyproject.toml file and (if present) the Makefile.

- If uv is available, use uv for running all code and managing dependencies, not `pip`
  or `python` commands.

- You must verify there are zero linter warnings/errors or test failures before
  considering any task complete.

## General Development Practices

- Be sure to resolve BasedPyright (`basedpyright`) type-checker errors as you develop
  and make changes. BasedPyright (configured under `[tool.basedpyright]` in
  `pyproject.toml`) is the default strict checker here; projects that explicitly adopt a
  newer Rust-based checker such as Astral’s `ty` or Meta’s `pyrefly` should apply the
  same zero-error discipline with that tool’s equivalent configuration.

- If a type-checker error is hard to resolve, use a rule-scoped ignore with a brief
  reason—`# pyright: ignore[reportSpecificRule] # reason`—and ONLY when you have
  verified it is not a real bug and cannot be typed cleanly.
  Never add a bare `# pyright: ignore` without a rule code (BasedPyright flags bare
  ignores under `reportIgnoreCommentWithoutRule` and
  `reportUnnecessaryTypeIgnoreComment`).

- In special cases you may consider disabling a rule globally in `pyproject.toml` (under
  `[tool.basedpyright]` or `[tool.ruff.lint]`), but YOU MUST ASK FOR CONFIRMATION from
  the user before globally disabling lint or type-checker rules.

- Never change an existing comment, pydoc, or a log statement, unless it is directly
  fixing the issue you are changing, or the user has asked you to clean up the code.
  Do not drop existing comments when editing code!
  And do not delete or change logging statements.

## General Clean Coding Practices

- Avoid writing trivial wrapper functions.
  For example, when writing a class DO NOT blindly make delegation methods around public
  member variables. DO NOT write methods like this:

  ```python
  def reassemble(self) -> str:
      """Call the original reassemble method."""
      return self.paragraph.reassemble()
  ```

  In general, the user can just call the enclosed object’s methods, reducing code bloat.

- If a function does not use a parameter, but it must still be present (for example, to
  satisfy a callback protocol or overridden signature), use a rule-scoped ignore with a
  reason such as `# pyright: ignore[reportUnusedParameter] # required by protocol`.

## Guidelines for Backward Compatibility

- When changing code in a library or general function, if a change to an API or library
  will break backward compatibility, MENTION THIS to the user.

- DO NOT implement additional code for backward compatibility (such as extra methods or
  variable aliases or comments about backward compatibility) UNLESS the user has
  confirmed that it is necessary.

- For the full policy on what compatibility to preserve, see
  `backward-compatibility-rules`.

## Coding Conventions and Imports

- Always use full, absolute imports for paths.
  Do NOT use `from .module1.module2 import ...`. Such relative paths make it hard to
  refactor. Use `from toplevel_pkg.module1.module2 import ...` instead.

- Be sure to import things like `Callable` and other types from the right modules,
  remembering that many are now in `collections.abc` or `typing_extensions`. For
  example: `from collections.abc import Callable, Coroutine`

- Use `typing_extensions` for things like `@override` when supporting Python 3.11
  (`typing.override` was added in Python 3.12).

- Use `from __future__ import annotations` only on Python <3.14 when needed for forward
  references or `TYPE_CHECKING`-only imports.
  Avoid it in modules that rely on runtime annotation evaluation—especially Typer CLI
  command definitions and Pydantic runtime-validated models on Python 3.11–3.13, where
  stringified annotations can break resolution or require `model_rebuild()`. On Python
  3.14+, PEP 649 defers annotation evaluation natively without stringifying them, so the
  future import is generally unnecessary.

- Use pathlib `Path` instead of strings.
  Use `Path(filename).read_text(encoding="utf-8")` instead of two-line `with open(...)`
  blocks (always specify `encoding="utf-8"` so behavior is consistent across platforms,
  including Windows).

- When one operation creates and completes an output file, strongly prefer Strif’s
  `atomic_output_file`, `atomic_write_text`, or `atomic_write_bytes` instead of writing
  directly to the final path.
  See `python-modern-guidelines` for examples and `filesystem-rules` for the full
  decision boundary.

## Types and Type Annotations

- ALWAYS use `@override` decorators to override methods from base classes.
  This is a modern Python practice and helps avoid bugs.

- Use PEP 604 union syntax (`str | None` instead of `Optional[str]`, `int | str` instead
  of `Union[int, str]`) and PEP 585 built-in generics (`dict[str, Any]` instead of
  `Dict[str, Any]`, `list[str]` instead of `List[str]`, `tuple[int, ...]` instead of
  `Tuple[int, ...]`). Remember that `dict` always takes two type arguments
  (`dict[K, V]`).

- Never use/import `Optional` for new code.

- Use modern enums like `StrEnum` when enum members represent string values.

- One exception to common practice on enums: If an enum has many values that are
  strings, and they have a literal value as a string (like in a JSON protocol), it’s
  fine to use `lower_snake_case` for enum values to match the actual value.
  This is more readable than `LONG_ALL_CAPS_VALUES`, and you can simply set the value to
  be the same as the name for each.
  For example:

  ```python
  from enum import StrEnum


  class MediaType(StrEnum):
      """
      Media types. For broad categories only, to determine what processing
      is possible.
      """

      text = "text"
      image = "image"
      audio = "audio"
      video = "video"
      webpage = "webpage"
      binary = "binary"
  ```

## Literal Strings

- For multi-line strings NEVER put multi-line strings flush against the left margin.
  ALWAYS use a `dedent()` function to make it more readable.
  You may wish to add a `strip()` as well.
  Example:
  ```python
  from textwrap import dedent
  markdown_content = dedent("""
      # Title 1
      Some text.
      ## Subtitle 1.1
      More text.
      """).strip()
  ```

## Comments

See `general-comment-rules` for the full language-neutral comment policy.

- Comments should be EXPLANATORY: Explain *WHY* something is done a certain way and not
  just *what* is done.

- Comments should be CONCISE: Remove all extraneous words.

- DO NOT use comments to state obvious things or repeat what is evident from the code.
  Here is an example of a comment that SHOULD BE REMOVED because it simply repeats the
  code, which is distracting and adds no value:
  ```python
  if self.failed == 0:
      # All successful
      return "All tasks finished successfully"
  ```

## Testing

See `general-testing-rules` for test concision, avoiding vacuous tests, and choosing
between unit and portable black-box tests.

- Put tests in `tests/test_*.py` or `tests/.../*_test.py` (for example,
  `tests/module_name/test_somename.py` for a submodule) so default pytest discovery
  collects them automatically and test code is never shipped inside built wheels.
  Do NOT put inline `def test_*` functions inside `src/` modules—default pytest
  collection silently skips them.

- DO NOT write one-off test code in extra files that are throwaway.

- DO NOT put `if __name__ == "__main__":` just for quick testing.
  Write a test under `tests/` and run it directly with
  `uv run pytest tests/test_module.py -k test_name`.

- Don’t add docs to assertions unless it’s not obvious what they’re checking - the
  assertion appears in the stack trace.
  Do NOT write `assert x == 5, "x should be 5"`. Do NOT write
  `assert x == 5 # Check if x is 5`. That is redundant.
  Just write `assert x == 5`.

- DO NOT write trivial or obvious tests that are evident directly from code, such as
  assertions that confirm the value of a constant setting.

- NEVER write `assert False`. If a test reaches an unexpected branch and must fail
  explicitly, `raise AssertionError("Some explanation")` instead.
  This is typical best practice in Python since assertions can be removed with
  optimization.

- Use pytest’s built-in tools accurately: `@pytest.mark.parametrize` is a mark and
  `pytest.raises` is a context manager (neither is a fixture).
  Use `@pytest.mark.parametrize` when collapsing repeated input/output cases keeps the
  suite concise while still identifying which case failed (per `general-testing-rules`),
  and use `pytest.raises(SomeError, match=...)` for expected exceptions rather than
  manual `try`/`except` blocks.
  Avoid unnecessary custom fixtures or test-helper indirection when straightforward
  assertions inside the test body are clearer.

- DO NOT write trivial tests that test something we know already works, like
  instantiating a Pydantic object.

  ```python
  class Link(BaseModel):
      url: str
      title: str | None = None


  # DO NOT write tests like this. They are trivial and only create clutter!
  def test_link_model() -> None:
      link = Link(url="https://example.com", title="Example")
      assert link.url == "https://example.com"
      assert link.title == "Example"
  ```

## Pytest Temporary Directories

By default pytest keeps every test’s `tmp_path` for the last three sessions under each
temp root it is given.
Each agent task usually gets its own `TMPDIR`, so on a machine that runs many tasks
these directories are never reused and can fill the disk.

- Every project that uses pytest must set the retention policy:

  ```toml
  [tool.pytest.ini_options]
  tmp_path_retention_policy = "failed"
  ```

  Unless `--basetemp` is set, a passing run then deletes its whole base temp directory.
  A failing run keeps only the failing tests’ `tmp_path` directories, plus directories
  made with `tmp_path_factory`. Do not use `"none"`: it also deletes the failing tests’
  directories you need for debugging.

- Leave `tmp_path_retention_count` at its default.
  Each session prunes all but that many of the newest session directories in
  `pytest-of-$USER`, which every project run with the same `TMPDIR` shares, so a count
  of 1 can delete another project’s last failed run.

- `"failed"` has two known limits.
  It judges a test by its call phase alone, so a test whose setup or teardown failed
  loses its directory.
  And pytest numbers a test’s directory one past the highest existing one with the same
  first 30 characters of its name, so once a passing test’s directory is removed, the
  next parametrized case can get the same path.
  A suite that hits either can keep `"all"` instead, empty (not remove) each passing
  test’s `tmp_path` in a `pytest_runtest_makereport` wrapper, and remove a passing
  session’s base temp directory in a tryfirst `pytest_sessionfinish` when no
  `--basetemp` was given, as `tests/conftest.py` in
  [Metabrowser](https://github.com/jlevy/metabrowser) does.

- `conftest.py` hooks must not read files from the base temp directory in
  `pytest_terminal_summary` or later.
  After a passing run pytest deletes that directory in its own `pytest_sessionfinish`,
  before the summary hook runs.
  Read the files in a `@pytest.hookimpl(tryfirst=True)` `pytest_sessionfinish(session)`,
  keep the results in `session.config.stash`, and print them in
  `pytest_terminal_summary`. Write files such a report needs under a `tmp_path_factory`
  directory; a passing test’s `tmp_path` is already removed or emptied by then.

- Set `--basetemp` only when you must, such as to keep temp output off a small disk, and
  then use one fixed path per checkout or task.
  pytest empties a given `--basetemp` at the start of each run but does not delete it
  afterward, so a fixed path holds at most one run.
  Never generate a new basetemp name per run, and never put it under a directory that no
  cleanup removes. Delete an agent task’s scratch directory, basetemp included, when the
  task ends.

## Docstrings

- Here is an example of the correct style for docstrings:

  ```python
  def check_if_url(
      text: UnresolvedLocator, only_schemes: list[str] | None = None
  ) -> ParseResult | None:
      """
      Convenience function to check if a string or Path is a URL and if so return
      the `urllib.parse.ParseResult`.

      Also returns `None` for `Path` values, so that it's easy to use local paths
      and URLs (`Locator`s) interchangeably. Can provide `HTTP_ONLY` or
      `HTTP_OR_FILE` to restrict to only certain schemes.
      """
      # Function body


  def is_url(text: UnresolvedLocator, only_schemes: list[str] | None = None) -> bool:
      """
      Check if a string is a URL. For convenience, also returns `False` for
      `Path` values, so that it's easy to use local paths and URLs interchangeably.
      """
      return check_if_url(text, only_schemes) is not None
  ```

- Use concise pydoc strings with triple quotes on their own lines.
  If a project enables Ruff docstring rules (`D`), note that placing the summary on the
  line after `"""` corresponds to `D213` (`multi-line-summary-second-line`), so
  configure Ruff (`D213` enabled and `D212` ignored, or pick one convention
  project-wide) so the linter matches the docstring style.

- Use `backticks` around variable names and inline code excerpts.

- Use plain fences (`` ``` ``) around code blocks inside of pydocs.

- For classes with many methods, use a concise docstring on the class that explains all
  the common information, and avoid repeating the same information on every method.

- Docstrings should provide context or as concisely as possible explain “why”, not
  obvious details evident from the class names, function names, parameter names, and
  type annotations.

- Docstrings *should* mention any key rationale or pitfalls when using the class or
  function.

- Avoid obvious or repetitive docstrings.
  Do NOT add pydocs that just repeat in English facts that are obvious from the function
  name, variable name, or types.
  That is silly and obvious and makes the code longer for no reason.

- Do NOT list args and return values if they’re obvious.
  In the above examples, you do not need an `Arguments:` or `Returns:` section, since it
  is obvious from context.
  Do list these if there are many arguments and their meaning isn’t clear.
  If it returns a less obvious type like a tuple, do explain in the pydoc.

- Exported/public variables, functions, or methods SHOULD have concise docstrings.
  Internal/local variables, functions, and methods DO NOT need docstrings unless their
  purpose is not obvious.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
