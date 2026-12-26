---
title: CI and Quality Gate Rules
description: How to wire a quality gate that actually holds—one entry point in two modes, thin workflows backed by tested project-native programs, negative probes, platform and feature coverage, packaged-artifact evidence, performance-only caches, superseded-run cancellation, measured job timeouts, and least-privilege job authority
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
---
# CI and Quality Gate Rules

A quality gate is a claim: *if this passes, the change is safe to hand off.* These rules
are about keeping that claim true.
They are language-neutral; the language floor document (`typescript-lint-format-rules`,
`rust-lint-format-rules`) says which rules the gate enforces, and this document says how
the gate is wired and how you prove it is live.

Most gate defects are not a missing check.
They are a check that runs, reports success, and establishes nothing.
That failure is silent by construction, so the sections below name the specific
mechanisms rather than advising vigilance.

**Related**:

- `typescript-lint-format-rules`, `rust-lint-format-rules` (the per-language floors this
  gate enforces)
- `supply-chain-hardening` (pinning, cool-off, and install-script policy for the tools
  the gate runs)
- `general-testing-rules` (what the tests inside the gate should assert)
- `release-engineering-rules` (the pre-release gate and publishing authority)

## Use One Quality Command in Fix and Verify Modes

A contributor and CI run the same named command.
If they differ, CI failures are discoveries rather than confirmations.

- **One named entry point.** `pnpm ci:quality`, `make check`, `just check`—the name is a
  project convention, the singularity is not.
  It is the handoff gate: if it passes, CI should.
- **Fix mode and verify mode are separate commands.** `lint` fixes; `lint:check`
  verifies. CI runs only the verify one and never commits.
  A project with only fix-mode commands has no way to detect drift: the formatter
  rewrites the file, the command exits zero, and nobody learns the file was wrong.
- **Order the gate so it fails fastest.** Cheap, high-signal checks (version floors,
  formatting, lint) precede expensive ones (multi-platform tests, wheel builds).
  The ordering is a real property to maintain, not incidental.
- **Fail when a required check did not run.** A gate that skips a job on a missing tool,
  an unset variable, or an empty file list reports success for work it never did.

## Keep Shell at the Invocation Boundary

GitHub Actions workflows, Makefile recipes, package scripts, and task-runner files
should describe dependencies and invoke stable project commands.
Do not put parsing, loops, branching on computed state, aggregation, validation, or
release-plan decisions in their inline shell.
Bash failure behavior is easy to misread around `set -e`, pipelines, command
substitutions, and loop bodies; embedded shell also lacks an ordinary unit-test boundary
and couples the gate to a runner shell.

Shell is appropriate for a single command or transparent plumbing whose failures remain
visible.
Once a step computes a result or decides whether the gate passes, move it into a
checked-in program with explicit inputs, outputs, and exit behavior.
The local build target and CI must call the same program through the same stable
command; do not copy its logic into a Makefile and a workflow.

Choose the implementation language from the project’s pinned toolchain:

- Use JavaScript or TypeScript when the repository already pins Node and has an
  established JavaScript or TypeScript test path.
- Use Python when the repository pins a Python version and environment and already tests
  Python code.
- Otherwise prefer the project’s existing implementation language or build tooling.
  In a polyglot repository, choose a runtime installed on every supported runner and
  owned by the team responsible for the gate.

Do not choose Node because GitHub Actions itself uses JavaScript, or Python because the
current runner image happens to contain `python3`. An ambient interpreter is not a
pinned build input, and adding a second runtime solely for CI glue creates another
bootstrap and supply-chain surface.
Prefer the standard library when it is sufficient.

Separate reusable decision logic from the thin command-line adapter.
Do not recreate the shell inside the program: spawn tools with argument arrays, inspect
each status, and reject missing or partial output explicitly.
Test successful input, expected rejection, child-process failure, and any empty or
partial state that the gate must reject.
Diagnostics go to stderr; machine-consumed results use a structured output or file; and
only complete success returns zero.

## Keep a Known Violation for Every Required Gate

A gate that is not itself tested is not a gate.
Two mechanisms, both cheap:

**Config-contract checks.** Assert the *effective* configuration, not the config file’s
text.
Compute the resolved severity for a probe file and require the floor rules to be at
error:

```javascript
// scripts/check-eslint-contract.mjs — asserts the floor is live for one TS and one JS probe.
const TS_CONTRACT = {
  curly: { options: ['all'] },                          // survived eslint-config-prettier
  '@typescript-eslint/no-floating-promises': {},        // promise safety
  // A rule that is in the strict preset and configured nowhere explicitly, so its
  // presence proves the preset itself is still applied.
  '@typescript-eslint/use-unknown-in-catch-callback-variable': {},
};
```

This catches the regression class where the lint command stays green while the floor is
off—an entry added after the config that disables it, a preset that silently stopped
applying, a glob that stopped matching.
Layered configs make this the normal failure, not an exotic one.

**Probe fixtures.** Commit a file the gate must reject, and assert that it does.
A lint floor that cannot demonstrate a rejection is indistinguishable from a lint floor
that is off.

Run both in CI. Verifying by hand after a config edit works exactly until the one time
somebody forgets.

**A check nobody has watched fail is not a gate.** This applies with particular force to
the shell fragment written inline in a workflow or a Makefile, because that is where
exit status is easiest to lose: a loop that prints complaints and reaches its last
statement exits zero; a pipeline reports only its final command; a `grep` guard
disappears when the command feeding it errors.
Before a check is allowed to be required, run it against an input it must reject and
watch the nonzero status.
Then keep that input.
Checks that matter belong in a file with a positive and a negative test beside them, the
same as any other code; the guideline or workflow calls the script rather than restating
it, so there is one copy to fix when it is wrong.

## Prevent Gates From Passing Without Running Their Checks

Each of these has shipped a green build that checked nothing.

**A pipeline’s exit status is its last command’s.** `cmd | grep -q pattern` reports on
`grep`, not on `cmd`. When `cmd` fails—renamed package, manifest error, resolver
failure—`grep` gets empty input and returns 1, a leading `!` inverts that to 0, and the
check that proves an invariant reports success having read nothing.
Capture first, then test the captured value:

```bash
# Bad: a failing `cargo tree` makes this check pass.
! cargo tree -p core --prefix none | grep -qE '^(clap|anyhow) '

# Explicit `shell: bash` in GitHub Actions enables `set -o pipefail`. If the pipe fills,
# `grep -q` can exit on a match, leaving `printf` with SIGPIPE (141), which `!` inverts to 0.
# tree="$(cargo tree -p core --prefix none)" || exit 1
# ! printf '%s\n' "$tree" | grep -qE '^(clap|anyhow) ' || exit 1

# Good: the command's own failure is fatal, and grep reads from a here-string (no pipe,
# no SIGPIPE). In POSIX sh without here-strings, omit `-q` and redirect stdout to
# `/dev/null` so `grep` drains stdin instead of exiting early.
tree="$(cargo tree -p core --prefix none)" || exit 1
if grep -qE '^(clap|anyhow) ' <<< "$tree"; then
  echo 'core must not depend on clap or anyhow' >&2
  exit 1
fi
```

Capturing first and avoiding `grep -q` in a negated pipeline is explicit and safe under
both default shells and `set -o pipefail`.

**Evidence a machine records about itself proves nothing.** When a check compares output
to a committed recording, and the same machine can regenerate the recording, it compares
its own output to its own output and agrees by construction.
This passes forever on the recording machine and nowhere else.
Give the recording one authority: have CI re-record and fail on any difference, so the
authoritative platform decides and the fix is a download rather than a guess.
The same reasoning applies to committed data that encodes machine-specific values—a
snapshot that is 797 bytes on macOS and 745 on Linux, an absolute path, a username.
Test committed fixtures for machine-specific content explicitly; an update flag writes
what it saw, which quietly converts a portable pattern into a local literal.

**A check that can pass while doing nothing.** If the expected result of a check is
“empty”, an unrun check and a passing check are the same observation.
Where the correct output is non-empty by construction, assert non-emptiness too, so a
harness that never executed fails instead of passing.

**Single-platform blindness.** Code behind `cfg(target_os = ...)`, `process.platform`
checks, or equivalent conditionals is invisible to a linter and a type checker running
on one platform.
If CI lints only on Linux, platform-gated modules have never been linted
anywhere. Lint-check the other targets explicitly—checking, not building, so no
cross-linker is needed for pure-Rust crates.
(Crates whose `build.rs` compiles C/C++ via `cc`, probes target headers, or links native
extension libraries such as `pyo3` still need target toolchains/sysroots or
native-runner lint jobs for those targets.)

This needs **two** targets, and collapsing them into one is how the check quietly stops
checking. Locally, a missing target should be a skip: developers should not have to
install every cross target to run `make lint`. In CI, a missing target must be a
failure, because a runner with none of them installed skips every target, lints none of
the platform-gated code, and reports the same green as a full pass.
Copy tbd’s reference helper (`check-rust-gate.mjs`) into a committed project path such
as `scripts/check-rust-gate.mjs`—do **not** invoke it from `.tbd/docs/`, which is
gitignored and absent on clean CI checkouts:

```bash
# Local discovery: lint installed targets and name every skip.
node scripts/check-rust-gate.mjs cross-targets \
  --mode local \
  --target x86_64-apple-darwin \
  --target x86_64-pc-windows-msvc

# Required CI gate: fail before linting if any declared target is unavailable.
node scripts/check-rust-gate.mjs cross-targets \
  --mode strict \
  --target x86_64-apple-darwin \
  --target x86_64-pc-windows-msvc
```

The expected targets come from the project’s support contract, not from what happens to
be installed on the current runner.
The command above uses tbd’s Node reference helper because tbd already pins Node.
If a project does not pin Node, implement the same contract in its existing toolchain.
Do not add Node solely to run this check.
The reference helper has negative tests for an empty workspace and a missing strict
target. It also leaves `rustup target list` errors visible; silencing that command can
turn “rustup is not on this runner” into a successful local no-op.
It uses Cargo’s default feature set unless passed `--all-features`,
`--no-default-features`, or `--features`. Repeat the strict invocation for each
supported feature combination; do not substitute `--all-features` when features are
mutually exclusive or that combination is not part of the project’s contract.

Tests have the mirror-image version: where platform behavior differs (filesystem event
backends, path semantics, line endings), a matrix across the supported platforms is the
only thing that catches per-platform semantics before a user does.

**Scope holes.** A floor scoped to `*.ts` exempts every `.js` file in the project.
Config globs must cover every extension the project actually contains.
Two scope exclusions are legitimate and both need stating:

- Nested working copies—agent worktrees, vendored checkouts, `attic/` reference
  clones—hold a mid-edit copy of the repo outside the type-checker project.
  Linting them reports someone else’s work as your failures.
- Generated files whose generator already emits formatted output (see below).

## Split Jobs So Failures Answer Different Questions

Separate jobs for formatting, lint, unit tests, platform compatibility, minimum
supported toolchain, docs, and dependency policy.
A single job that does all of them answers only “something is wrong.”

Two job-design rules that are routinely missed:

- **A compatibility job must run tests, not only compile.** `cargo check` on the minimum
  supported Rust version, or a typecheck against the minimum TypeScript version, proves
  the code parses. It misses behavioral and test-only regressions.
  Compile *and* test on the floor version.
- **Feature and entry-point combinations users actually build need their own job.** The
  path a library consumer takes (`--no-default-features`, a subpath export, the
  published package rather than the source tree) is otherwise compiled only by them.
  Pair it with a guard that asserts the boundary held—a dependency that reappears in a
  minimal build is the split silently coming undone.

## Make Caches Performance-Only

A gate whose correctness depends on cache state is not reproducible, and a poisoned
cache turns into a mystery rather than a failure.
A complete key selects compatible contents.
Establish their trust before restoring by checking every workflow and job that can write
to the shared cache scope and the inputs those writers consume.
Keep lockfile and dependency-integrity verification enabled on cache hits too.

- **Cache third-party dependencies and their build outputs only.** Leave out the
  workspace’s own crates or packages: they are stale by the next commit, so they cost
  space and restore time for little gain, and a build tool that judges freshness by
  timestamp can accept a restored output in place of the change under test.
  Leave out installed tools.
  A restored tool binary skips the pinned, verified install that should have produced
  it. Compiled dependency outputs can themselves execute as build scripts, compiler
  plugins, or native addons.
  Their trust depends on every run that writes them and the inputs it consumes, which is
  why saves belong to trusted default-branch runs.
  Exclude credentials, tokens, authentication configuration, and confidential data from
  cache paths. Eligible pull requests can read base-branch caches.
- **Key each cache by every input its build depends on.** Lockfile hash, operating
  system, architecture, toolchain, and feature set: every matrix value that changes the
  build. Cache entries are immutable, so legs that share a key race to save it, the first
  wins, and the others restore artifacts built for another configuration.
- **Save from the default branch; pull requests only restore.** On GitHub a pull
  request’s cache is visible only to that pull request, yet it counts against the
  repository’s quota (10 GB by default, evicted least recently used first) and can push
  out the default-branch entries every other run restores.
  Gate the save on the trigger as well as the branch: the ref alone also matches
  `pull_request_target` and `workflow_run` runs, which can consume inputs from outside
  the default branch. Both `cache-mode: write` and `cache-mode: write-only` grant writes,
  overriding those triggers’ default read-only access.
  Caching built into a setup action saves when its own post step decides to; use
  separate restore and save steps where the save must be gated.
- **Never restore a cache when producing a release artifact.** A cached dependency can
  change the bytes promoted to a registry even when the build job has no publication
  credentials. Apply this rule to reusable workflows and upstream jobs whose artifacts
  are promoted too. Keep build and validation jobs separate from publication authority,
  as required by `release-engineering-rules`. On GitHub, require effective
  `cache-mode: none` for release jobs, including artifact producers.
  Scoped cache tokens enforce access to GitHub Actions cache storage, including setup
  actions that use it.
  Check other cache backends separately.
- **Enforce the effective configuration with an allowlist.** Parse YAML event
  declarations in scalar, sequence, and mapping forms.
  Follow local composite actions and nested reusable workflows to discover every
  relevant step and job.
  Resolve workflow defaults, job overrides, and reusable-workflow caller limits and
  requested modes. Give low-trust reusable callers an explicit `cache-mode: read` or
  `none` cap on the calling job.
  Without an explicit cap, a callee can request writes despite the caller’s trigger
  default. Compare read and write capabilities independently, including the disjoint
  `read` and `write-only` modes.
  Check implicit caching in setup actions as well as explicit cache steps, paths, keys,
  and save conditions.
  Accept only known keys and values and fail on configuration the checker cannot
  resolve. A test for a forbidden literal misses the same value written as an expression
  (`${{ true }}`). Fail on zero discovered jobs where validation expects them, following
  [Prevent Gates From Passing Without Running Their Checks](#prevent-gates-from-passing-without-running-their-checks).

This dependency-cache excerpt assumes `main` is the default branch, `DEPS_DIR` contains
only verified third-party build data, and a prior step verifies that `Cargo.lock` exists
so `hashFiles('Cargo.lock')` cannot silently evaluate to an empty string and collapse
the cache key:

```yaml
- name: Verify lockfile present for cache key
  run: test -s Cargo.lock
- id: deps
  uses: actions/cache/restore@<40-hex> # v5
  with:
    path: ${{ env.DEPS_DIR }}
    key: deps-${{ runner.os }}-${{ runner.arch }}-${{ matrix.toolchain }}-${{ matrix.features }}-${{ hashFiles('Cargo.lock') }}
# ... verify dependencies, build, and test even on a cache hit ...
- if: github.event_name == 'push' && github.ref == 'refs/heads/main' && steps.deps.outputs.cache-hit != 'true'
  uses: actions/cache/save@<40-hex> # v5
  with:
    path: ${{ env.DEPS_DIR }}
    key: ${{ steps.deps.outputs.cache-primary-key }}
```

See GitHub’s
[dependency caching reference](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)
for cache scopes and reusable-workflow limits, and the
[`cache-mode` syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#cache-mode)
for workflow defaults and job overrides.

## Treat Each Shipped Package as an Entry Point

Source-tree tests do not prove that an archive, wheel, crate, or installer contains the
right files or exposes the expected command.
For every selected release channel, make the ordinary gate build the package in a
non-publishing mode and validate it as a user would receive it:

- install or extract into an empty temporary environment;
- keep the source checkout and any preinstalled command off import paths and `PATH`;
- verify filenames, archive or wheel contents, entry-point or script metadata when
  applicable, and declared dynamic-library or runtime floors;
- run `--version` and at least one representative real command; and
- exercise documented stream and exit behavior when automation depends on it.

Run a natively executable artifact on the corresponding host.
If a cross-built target cannot be run, record the evidence gap and add a native
validation job before calling that target supported.
`release-engineering-rules` owns promotion and channel state; this document owns whether
the validation gate can pass without that evidence.

## Gate Only Attributable and Reproducible Measurements

Adding a check that fails for reasons the change did not cause teaches everyone to
re-run the gate until it is green, which is the same as not having it.
Two checks need evidence beyond an ordinary pass/fail command:

- **Uncontrolled timing.** An absolute wall-clock threshold on a heterogeneous shared
  runner often measures runner contention rather than the change.
  Gate performance only when the environment and noise budget are controlled—for
  example, on a dedicated runner or with a repeated within-run comparison against a
  fixed baseline whose regression margin exceeds observed variance.
  Otherwise keep the benchmark in a documented workflow, record the evidence, and do not
  make a noisy threshold block unrelated changes.
- **Anything racing on shared mutable state.** A check that compares against a branch
  other working copies push to independently will fail a change for something the change
  did not do.

Same principle inside a gate’s output: suppress warnings a project has deliberately
accepted. A dependency audit that warns about allowed-but-unused license entries trains
readers to skim its output, and the next real advisory scrolls past with it.
Noise is not free strictness; it is a slow repeal.

## Track Every Disabled or Relaxed Check

Every off-switch—a disabled lint rule, a relaxed type flag, an ignored advisory, a
skipped test—carries a tracker ID and the condition under which it comes back:

```javascript
// === Ratchet (tracked debt, tbd-s9vn): existing violations predate the
// strictTypeChecked floor; re-enable when the backlog is cleared.
'@typescript-eslint/no-unnecessary-condition': 'off',
```

A suppression with a tracker ID is debt.
One without is decay, and it is permanent, because nothing will ever remind anyone it is
there.

- **Ratchet toward strict; never loosen the default.** Keep the project config strict
  and give the legacy files their own relaxed config over an explicit file list.
  New files land under the strict config; files move out of the legacy list, never into
  it.
- **Narrow the scope before lowering the severity.** A file-scoped override that names
  the exact rule is a bounded exception; a global downgrade is a new floor.
- **Prefer a mechanism that expires on its own** where the toolchain offers one (Rust’s
  `#[expect(lint, reason = "...")]` warns once the suppression is unnecessary).
  Where the tooling cannot expire suppressions, the written rule to remove obsolete ones
  is the only thing that does.
- **Distinguish a deliberate exception from debt in the comment itself.** “Deliberate
  exception, not debt: with `noUncheckedIndexedAccess` on, a postfix `!` after a
  bounds-checked index is the sanctioned idiom” is a decision.
  It should not read like a ratchet, or someone will eventually “fix” it.

## Generated Files Have Exactly One Owner

A formatter and a generator must never both own a file: each run of one makes work for
the other, and the diff never settles.

- Exclude generated files from the formatter, and have the generator emit output in the
  formatter’s normal form.
- Drift-test them: regenerate in CI and fail on any difference.
  A generated file that is only ever written by hand-run tooling is out of date the
  first time someone forgets.
- The same applies to committed derived artifacts—reports, schemas, ledgers rendered
  from source data. A committed page that keeps asserting numbers its source no longer
  supports is worse than no page, because it carries the record’s authority.

## Use Hooks for Local Feedback, Not as CI Authority

Hooks are the fast local pass, not the gate.
Pre-commit auto-fixes staged files; pre-push runs the full verify gate; CI repeats it so
a `--no-verify` commit cannot land unchecked.

- **Run auto-fixing hooks sequentially.** Jobs that stage their fixes each run
  `git add`, and concurrent adds contend on `.git/index.lock`. In lefthook, `priority`
  is honored only when `parallel: false` (or `piped: true`), so a parallel hook block
  with priorities is *not* serialized—it just looks like it is.
- **Call a pinned local binary, never a download-capable runner.** `pnpm exec`,
  `bun run`, or a package script resolves the pinned binary and fails if it is missing;
  `npx`, `pnpm dlx`, and `bunx` will fetch and execute an unreviewed latest version when
  the dependency is absent—inside the gate, with the repository checked out.
- **Match the run target to the exclusion mechanism.** A tool that resolves its ignore
  file relative to its target argument does not apply that ignore list when handed a
  staged subset. Pick one mechanism—hook-level `exclude:` with staged files, or the
  tool’s own ignore file with a whole-tree run—and do not mix them, or the ignore list
  silently stops protecting fixtures and generated docs.

## Scrub Ambient State Before Gates Spawn Subprocesses

A gate’s subprocesses inherit an environment nobody chose.

Git exports `GIT_DIR` and friends into hook environments—always when pushing from a
linked worktree—which redirects any git subprocess the suite spawns onto the *real*
repository. Test fixtures then rewrite real refs.
Scrub the inherited environment in both the hook wrapper and the test setup; neither
layer alone is sufficient, because tests also run outside hooks and hooks also run
things that are not tests.

```yaml
pre-push:
  commands:
    check:
      # Node-project example; use the project’s pinned runtime.
      run: node scripts/scrub-git-env.mjs pnpm run ci:quality
```

Generalize the rule: any ambient variable that redirects a tool’s target—`GIT_DIR`,
`HOME`, registry and cache overrides, `NODE_OPTIONS`—is an input the gate must control
rather than inherit.

## Cancel Superseded Pull-Request Runs, Never Default-Branch or Release Runs

A push to a pull request makes the previous push’s validation run obsolete: nobody acts
on a verdict for a commit that is no longer the head.
Unless the workflow says otherwise, that run keeps going, and under a concurrent-job
limit it delays the run people are waiting for.
As an illustration, a cross-platform matrix with 12 minutes of runner work could take 64
minutes from push to verdict when earlier, superseded runs occupy the runners.

Let the outer validation workflow own supersession.
When validation also runs on `pull_request`, restrict `push` to the default branch and
any explicitly needed refs.
Otherwise a push to a PR branch starts a separate, uncancelled push run alongside its PR
validation run. At workflow scope in `.github/workflows/ci.yml`, for validation only:

```yaml
on:
  pull_request:
  push:
    branches: [main]

concurrency:
  # Give each outer workflow file its own fixed namespace.
  group: ci-yml-validation-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || format('run-{0}', github.run_id) }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

- **Key by a unique workflow namespace and pull-request number.** GitHub’s groups are
  repository-wide and case-insensitive.
  Use a different fixed namespace for each outer workflow file.
  Display names (`github.workflow`) can collide.
  A branch-name key lets fork pull requests that share a name such as `patch-1` cancel
  each other. Use the same event predicate for grouping and cancellation: only
  `pull_request` validation enters `pr-*`. Every other event, including
  `pull_request_target`, enters the separate `run-*` namespace.
- **Keep reusable callees out of the caller’s group.** A reusable workflow inherits the
  caller’s `github.workflow`. Repeating its concurrency key can cancel its own caller.
  Let the outer caller control supersession.
  Any independent concurrency control in a callee or job needs its own namespace,
  including distinct invocation or matrix identities where calls must run independently.
  See GitHub’s
  [reusable-workflow reference](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations#supported-keywords-for-jobs-that-call-a-reusable-workflow).
- **Never cancel or replace a default-branch validation run.** It is the only verdict
  its commit gets, and release gates read it.
  A shared group is unsafe even with `cancel-in-progress: false`: under GitHub’s default
  `queue: single`, a group holds one pending run, so each new run replaces the pending
  one, and a scheduled run and a manual run displace each other.
  A group per run (`github.run_id`) avoids both.
- **Serialize publication separately by immutable release identity.** Do not apply the
  per-run validation example to release orchestration.
  Attempts for the same resolved release identity must share a non-cancelling lock or
  group, separate from CI, as required by
  [`release-engineering-rules`](release-engineering-rules.md).
  On GitHub, use `cancel-in-progress: false` with `queue: max` so pending attempts wait
  instead of replacing one another.
  GitHub rejects `queue: max` combined with `cancel-in-progress: true`. Apply that queue
  policy to groups spanning release identities too, such as one group per registry.
  The queue holds at most 100 pending runs or jobs and cancels excess arrivals.
  When every attempt must survive that capacity limit, use a durable release queue or
  reconciliation from persisted release plans and observed publication state.
  A publish stopped partway can leave half a release on a registry, under a version
  number that cannot be reused.
- **Push when a branch is ready to test.** Cancellation recovers what a superseded run
  had left to do, not the runner time it already spent.
  On a stack, batch the edits so each layer runs once per state worth testing.
- **Judge CI health by time from push to verdict and by the share of superseded runs.**
  Record the observation window and run count, and report queue time and time spent
  after supersession separately from job execution time.
  Job durations measure the work.
  Report queueing separately to explain verdict delays.

See GitHub’s
[concurrency reference](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
for group and pending-queue behavior.

## Give Every Runner Job a Measured Timeout

A runner job without a timeout defaults to 360 minutes on GitHub Actions.
A hung test or a stalled download can then hold a runner, and the runs queued behind it,
for six hours before anyone sees a failure.

Give every runner-executed job a timeout derived from its recorded durations and record
the derivation beside the value.
A multiple of a high percentile over a stated window, rounded up, gives measured
headroom to reduce false timeouts on healthy runs.
The finite bound limits time spent on a hang.
Give short jobs a floor, since their setup time varies more than their work.

```yaml
test:
  runs-on: ubuntu-latest
  # Illustrative: 120 complete healthy cold-path runs per leg in the 30 days ending
  # 2026-12-01; slowest leg p95 = 14 min; 3x rounded up to the next 5 min.
  timeout-minutes: 45
  steps:
    - run: make test
```

- **Measure the healthy cache-miss path.** Record the sample count, window, runner,
  toolchain, and matrix configuration for complete healthy jobs with caching disabled or
  confirmed misses. Keep different configurations separate and cover the slowest
  supported leg. Exclude queue time, cancelled or superseded jobs, hangs, and
  infrastructure failures from the healthy-duration percentile.
  Report those separately.
  A cache miss can exceed a limit fitted to cache hits, making cache state affect the
  result.
- **Budget publication and deployment waits explicitly.** A publish or deploy cap must
  cover the cumulative worst-case budget of bounded external waits, including retries
  and backoff, plus measured healthy work and headroom.
  Verify that every internal wait is bounded and that their cumulative budget fits
  within the job cap. History-derived limits apply directly to validation jobs before
  publication.
- **Use a provisional bound for a new job.** Base it on cold-path trials or comparable
  jobs, label the evidence and uncertainty, and replace it once a representative sample
  exists. A small sample leaves uncertainty about rare healthy runs.
- **Check every runner job, including those inside reusable workflows.** Have the
  workflow checker fail any runner job without a timeout, so a new job lands with one.
  GitHub does not accept `timeout-minutes` on a job that calls a reusable workflow with
  `uses`. The workflow checker must follow the pinned callee and require timeouts on its
  runner-executed jobs, including nested calls.
  Record an evidence gap for any external definition the checker cannot verify.
  Read parsed job maps regardless of indentation and fail on zero discovered runner jobs
  where validation expects them, following
  [Prevent Gates From Passing Without Running Their Checks](#prevent-gates-from-passing-without-running-their-checks).
  See the
  [supported caller-job keywords](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations#supported-keywords-for-jobs-that-call-a-reusable-workflow)
  and
  [job timeout syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes).

Raise a timeout only where it is genuinely tight, scope the raise to where it applies,
and record the measurement that forced it.
A global raise masks hangs everywhere else, which is the failure mode timeouts exist to
catch. `general-testing-rules` carries the rule for test timeouts and a worked example.

## Minimize Workflow Permissions and Pin Actions by Commit SHA

- Start with read-only permissions at the workflow level and grant additional
  permissions per job.
  A test job never needs `contents: write`.
- Keep plan, gate, build, and artifact-validation jobs at `contents: read` with no OIDC
  or publication authority.
  A protected environment is not a reason to give an earlier build job credentials.
- Grant `id-token: write` only to a job that exchanges OIDC identity for a registry
  token or creates an attestation.
  Grant `contents: write` only to the job that creates or updates the repository
  release, and `attestations: write` only to the attestation job.
  Do not put these permissions at workflow scope.
- Put publication jobs behind an environment whose tag restrictions and approval rules
  match the release policy.
  Environment secrets become available only to jobs that reference the environment and,
  when approval is required, only after approval.
  See GitHub’s
  [environment documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
  and
  [least-privilege `GITHUB_TOKEN` guidance](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token).
- Check out without persisting credentials (`persist-credentials: false`) so later steps
  cannot use the checkout token.
- Pin third-party actions to reviewed immutable commit SHAs, with the release tag in a
  trailing comment for readability: `uses: owner/action@<40-hex> # v6`. There is no tag
  exception. An exact tag is not more immutable than a floating one—a tag is a mutable
  reference either way, and `v8.3.2` can be repointed at different code without any diff
  in your repository. The SHA is what fixes the code you reviewed.
  Let an update bot propose SHA bumps so pinning does not mean freezing.
- Parse workflow YAML when enforcing pins.
  A line regex misses valid flow-style maps, quoted or spaced keys, and can mistake
  `uses:` inside a block-scalar script for an action reference.
- Disable install scripts in CI (`--ignore-scripts`, `NPM_CONFIG_IGNORE_SCRIPTS`), and
  run the dependency audit inside the gate.
- Treat a changed runner image or label as an input change, not as infrastructure.

Full cross-ecosystem installation policy is `supply-chain-hardening`; release-only
authority is `release-engineering-rules`.

## Precheck Tool Versions With Known Misleading Failures

When a dependency’s failure mode is misleading, add a precondition check that says the
real cause. A tool version below the floor that fails with
`failed to parse year in date "14 days"` reads like a corrupt config file rather than a
stale tool, and it takes out every target that uses the tool at once.
A five-line version check at the front of the gate converts a confusing multi-target
failure into one sentence and an install command.

This is worth doing exactly once per known trap, when the failure has already cost
someone an hour. It is not a reason to precheck every tool.

## Verify Every Gate With a Known Failure

After wiring or reordering any gate, prove it holds:

1. Introduce a violation of a floor rule; the gate fails on it.
2. The config-contract check reports the floor rules at error severity.
3. CI logs show verify-mode commands (`--check`, `--max-warnings 0`, `-D warnings`), not
   fix-mode commands.
4. A file of every extension the project contains is covered—run the checks on one of
   each, not only the primary language.
5. Break a generated file by hand; the drift test fails.
6. Each check that can pass vacuously (empty input, skipped job, missing tool) fails
   loudly when its input disappears.
7. Local build targets and CI invoke the same tested gate program; their workflow,
   Makefile, or task-runner definitions contain orchestration rather than duplicated
   decision logic.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
