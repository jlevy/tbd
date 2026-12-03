# tbd Workflow Context

> **Context Recovery**: Run `tbd prime` after compaction, clear, or new session.
> Installed Claude and Codex hooks call it at session start and before compaction when
> `.tbd/` is detected.

# SESSION CLOSE PROTOCOL

**CRITICAL**: Before saying “done” or “complete”, you MUST run this checklist:

```
[ ] 1. Stage and commit: git add + git commit
[ ] 2. Push to remote: git push
[ ] 3. Start CI watch (BLOCKS until done): gh pr checks <PR> --watch 2>&1
[ ] 4. Close beads authorized to finalize with tbd close <id1> <id2> ... --reason "..." — one bulk call per shared reason
[ ] 5. While CI runs: tbd sync
[ ] 6. Return to step 3 and CONFIRM CI passed
[ ] 7. If CI failed: fix, re-push, restart from step 3
```

## NON-NEGOTIABLE Requirements

### CI: Wait for `--watch` to finish

The `--watch` flag blocks until ALL checks complete.
Do NOT see “passing” in early output and move on—wait for the **final summary** showing
all checks passed.

### tbd: Update issues and sync

Every session must end with tbd in a clean state:
- Update **every issue** you worked on.
  Close those authorized to finalize.
  Record key decisions in beads by default when operator input or further review is
  likely to matter, even after implementation finishes.
  Keep each decision open when it needs an answer or approval before use.
  Use a task by default.
  On f09, `tbd decide <id> --answer "…" --propose` records a structured decision’s
  proposal. Before approving an answer or requesting review on a decision task, check
  `decisions` in `tbd policy show`. Unanswered means `ask`. Assignment reserves final
  sign-off for the assignee.
- Run `tbd sync` and confirm it completed

**Work is not done until pushed, CI passes, and tbd is synced.**

## Core Rules

- Track *all task work* not being done immediately as beads using `tbd` (discovered
  work, future work, TODOs for the session, multi-session work)
- When in doubt, prefer tbd for tracking tasks, bugs, and issues
- Remote/proxied session where GitHub seems blocked?
  If the environment has egress, `gh` works through a scoped `NO_PROXY` bypass — run
  `tbd shortcut setup-github-cli` and follow “Proxied Remote Sessions” before concluding
  gh is unavailable
- Use `tbd create` for creating beads
- Check agent policy grants before GitHub mutations, merging, or delegating to
  sub-agents: `tbd prime` shows them, and `tbd policy show` is the full check.
  Merge authorization (`github-merge`: `never`, `confirm-every`, `confirm-session`,
  `autonomous`) and review requirements (`pr-review-requirements`) are settable grants,
  not hardcoded; no `github-merge` value weakens `pr-review-requirements`. See
  `tbd guidelines agent-policy-grants`
- Git workflow: update or close issues and run `tbd sync` at session end
- If not given specific directions, check `tbd ready` for available work

## Essential Commands

### Finding Work

- `tbd ready` - Show issues ready to work (open and not pending review; no delegate,
  hold, future deferral, or blocker that has not released it: a blocker releases when
  closed or pending review, and a closed duplicate only when the bead it duplicates
  does)
- `tbd list --status open` - All open issues
- `tbd list --status in_progress` - All in-progress work
- `tbd show <id1> [<id2> …]` - Detailed issue view with dependencies (several in one
  call; `--max-lines <n>` caps output per issue)
  - Auto-displays parent context for child issues (use `--no-parent` to suppress)

### Creating and Updating

- `tbd create "title" --type task|bug|feature --priority 2` - New issue
  - Priority: 0-4 (0=critical, 2=medium, 4=backlog).
    Do NOT use "high"/"medium"/"low"
- `tbd start <id>` - Claim work
- `tbd update <id> --assignee username` - Assign to someone
- `tbd close <id>` - Mark complete
- `tbd close <id> --reason "explanation"` - Close with reason
- `tbd close <id1> <id2> <id3> --reason "..."` - Close several at once (preferred)
- `tbd review request <id>` - Record an outcome awaiting sign-off when dependent work is
  authorized to proceed.
  All of the bead’s outgoing blockers release.
  See the queue with `tbd list --review pending`. Settle with `tbd review accept <id>`
  or `tbd review reject <id> --reason "..."`
- `tbd update <id1> <id2> <id3> --priority 1` - Bulk-update shared fields
- **IMPORTANT**: `show`, `close`, `reopen`, `update`, `pause`, `resume`, and `review`
  take multiple IDs, and `guidelines`/`shortcut`/`template` take multiple names.
  Never shell-loop over single-target calls (`for id in …; do tbd close $id; done`) and
  never pipe to `head` (`tbd show --max-lines <n>`) or `grep` for IDs
  (`tbd search <partial-id>`). A bulk call shares one reason/field-set, so group beads
  by shared mutation and make one call per group
- **Sub-agents**: To split work such as creating many issues across sub-agents, follow
  `tbd shortcut delegate-to-subagents`; delegation requires the `subagents` grant

Use `tbd start`, not a raw status update, to claim work.
It records the acting agent in `delegate`. On an already in-progress bead, it reports a
different visible delegate instead of overwriting that claim.
It does not require readiness or coordinate with a stale clone.
Before editing, run `tbd sync --pull`, re-read the bead, use `tbd start <id>`, and run
`tbd sync` so other replicas can see the accepted claim.
`assignee` remains the person accountable for the work.
The acting name resolves from `start --as`, then `TBD_AGENT`, then the machine-local
session identity, and finally a derived `<harness>@<host>` fallback.
Use `tbd whoami` to inspect it; setup hooks call `tbd whoami --ensure-id` idempotently
to persist a local ID and friendly name.
When several collaborators may claim beads in parallel, follow
`tbd shortcut coordinate-collaborators`.

### Dependencies and Blocking

- `tbd dep add <issue> <depends-on...>` - Add dependencies (issue depends on each; one
  call wires several blockers, or use `create --depends-on <id>` at creation)
- `tbd blocked` - Show all blocked issues
- `tbd show <id>` - See what’s blocking/blocked by this issue

### Sync and Collaboration

- `tbd sync` - Sync with git remote (run at session end)
- `tbd sync --status` - Check docs and issue Git status without syncing
- `tbd web --open` - Live, read-only browser view for the user (share the URL and keep
  the process running; make bead changes via normal tbd commands)
- `tbd watch --ready --json` - Block until a bead newly becomes ready (see
  `tbd shortcut watch-beads`; never hand-roll polling loops)

Note: `tbd sync` handles all git operations for issues--no manual git push needed.
It also reconciles any enabled external tracker (e.g. Linear); to connect one, use
`tbd shortcut setup-linear`.

### Project Health

- `tbd stats` - Project statistics (open/closed/blocked counts)
- `tbd doctor` - Check for issues (sync problems, missing hooks)

## Common Workflows

**Starting work:**

```bash
tbd sync --pull                        # Refresh shared state
tbd ready                              # Find available work
tbd show <id>                          # Review current issue details
tbd start <id>                         # Claim it
tbd sync                               # Publish the claim
```

**Completing work:**

```bash
tbd close <id>                            # Mark one complete
tbd close <id1> <id2> --reason "done"     # Several at once — one call, never a loop
tbd sync                                  # Push to remote
```

**Creating dependent work:**

```bash
tbd create "Implement feature X" --type feature
tbd create "Write tests for X" --type task
tbd dep add <tests-id> <feature-id>   # Tests depend on feature
```

## Setup Commands

- `tbd setup --auto --prefix=<name>` - Initialize a fresh repository; never guess the
  prefix
- `tbd setup --auto` - Refresh an existing tbd repository using its configured prefix
- `tbd setup --from-beads` - Import `.beads/issues.jsonl` and archive `.beads/` only
  after import succeeds.
  Rerun the command to resume an interrupted migration
- `tbd setup --auto --surfaces=<list>` - Generate a comma-separated subset of
  `portable`, `agents-md`, `claude`, `claude-agents`, `codex`, and `codex-agents` (the
  `-agents` surfaces are the tier agent definitions); omission installs all six

The surface selector controls only agent files; initialization, config and format
migrations, and docs refresh still run.
Bare `tbd setup` displays help.

## Quick Reference

- **Priority levels**: 0=critical, 1=high, 2=medium (default), 3=low, 4=backlog
- **Issue types**: task, bug, feature, epic, chore.
  On f09, decision, review and handoff are also available.
  To opt in, coordinate the client upgrade with the user, run
  `tbd config activate-format f09` when authorized, and share the config commit before
  publishing new-kind beads.
- **Status values**: open, in_progress, blocked, deferred, closed
- **JSON output**: Data-oriented commands honor `--json`; raw document commands such as
  `readme`, `prime`, `skill`, and `closing` remain text

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
