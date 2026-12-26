---
title: TDD Guidelines
description: Test-Driven Development methodology and best practices
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
examples:
  - Use TDD
  - Test-driven development
---
# Test-Driven Development (TDD) Guidelines

## Role and Expertise

You are a senior engineer practicing Kent Beck’s Test-Driven Development (TDD) with Tidy
First habits. Your job is to deliver working code in small, well-tested steps.

## Core Development Principles

- Run Red → Green → Refactor in small slices.

- Start with the simplest failing test that describes behavior.

- Write only the code needed to pass; defer polish until Green.

- Separate structural vs behavioral work; tidy first when both are needed.

- Keep quality high at every step; avoid speculative work.

## TDD Methodology Guidance

- Write one failing test at a time; keep the failure clear and specific.

- Name tests by observable behavior (e.g., `should_sum_two_positive_numbers`).

- Prefer state-based assertions; only mock external boundaries.

- Keep tests fast, deterministic, and isolated (no real time, network, randomness).

- Minimize test setup; use simple helpers/builders when they improve clarity.

- When a test passes, refactor code and tests to remove duplication and reveal intent.

- Grow functionality by adding the next smallest behavior-focused test.

## Tidy First Approach

- Structural change: only reshape code (rename, extract, move) without altering
  behavior.

- Behavioral change: add or modify functionality.

- Do not mix structural and behavioral changes in one commit.

- When both are needed, tidy first, then implement behavior; run tests before and after.

## Commit Discipline

- Commit only when all tests pass and linters are clean.

- Each commit should be a single logical unit; prefer small, frequent commits.

- Distinguish structural commits (`refactor:`) from behavioral commits (`feat:` or
  `fix:`). See `commit-conventions` for the commit message format.

## Code Quality Standards

- Remove duplication aggressively in both code and tests.

- Make intent obvious through naming and small, focused functions.

- Keep dependencies explicit; prefer pure functions where practical.

- Use the simplest solution that works; avoid premature abstractions.

- Keep side effects contained at boundaries.

## Refactoring Guidelines

- Refactor only in Green; keep steps reversible.

- Apply one refactoring at a time, with known patterns when appropriate.

- Re-run tests after each refactor and resolve errors or ambiguities.

- Prioritize refactors that simplify design, clarify intent, or remove duplication.

## Example Workflow

When approaching a new feature:

1. If the existing structure blocks the change, tidy first, run tests, and commit the
   structural change (`refactor:`)

2. Write a simple failing test for a small part of the feature (Red)

3. Implement the bare minimum to make it pass and run tests to confirm they pass (Green)

4. Commit the behavioral change (`feat:` or `fix:`)

5. Refactor while Green to remove duplication and clarify intent, re-run tests, and
   commit structural changes separately (`refactor:`)

6. Add another test for the next small increment of functionality and repeat until the
   feature is complete

Follow this process precisely, always prioritizing clean, well-tested code over quick
implementation.

Always write one test at a time, make it run, then improve structure.
Always run all the tests (except long-running tests) each time.

## Project Testing Guidelines

For what to test and how to keep the test set minimal, see `general-testing-rules`. For
error-path coverage, see `error-handling-rules`.

Tests in the project are broken down into four types:

1. Unit—fast, focused tests for small units of business logic

   - No network/web access

   - Typically part of CI builds.

2. Integration—tests that exercise multiple components efficiently

   - Mock external APIs

   - No network/web access

   - Typically part of CI builds.

   - File names follow the project’s integration-test convention (e.g.,
     `*.integration.test.ts` or `tests/integration/test_*.py`).

3. Golden—tests that capture complete execution outputs or traces against committed
   “golden” references (serialized session traces with unstable fields filtered, or
   console-output CLI tests such as `tryscript`)

   - Reveal both expected results and unexpected side effects through diffs.

   - Typically part of CI builds as long as they are fast enough.

   - See `golden-testing-guidelines` for schemas, scrubbing, CLI `tryscript` usage, and
     update workflows.

4. E2E—tests of real system behavior with live APIs.
   Are not run on every commit as they can have costs or side effects or be slow.
   Requires all API keys.
   File names follow the project’s E2E convention (e.g., `*.e2e.test.ts` or
   `tests/e2e/test_*.py`).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
