---
title: tbd Workflow (Brief)
description: Condensed tbd workflow guide for agents
---
**`tbd` helps humans and agents ship code with greater speed, quality, and discipline.**

1. **Beads**: Git-native issue tracking (tasks, bugs, features).
   Never lose work across sessions.
2. **Spec-Driven Workflows**: Plan features → break into beads → implement
   systematically.
3. **Shortcuts**: Reusable instruction templates for common workflows.
4. **Guidelines**: Coding rules and best practices.

Users speak naturally; you run tbd for them rather than returning commands for them to
execute. For “Show my beads in a browser,” start `tbd web --open` with the agent
platform’s long-running process facility, wait for its loopback URL, report that URL,
and keep the process running.
For a project outside the current working directory, use `tbd web <path> --open`; the
path may be the repository or one of its subdirectories.
The browser is a live, read-only viewer, not an editor.
Make every bead change yourself with ordinary `tbd` commands; the page updates from the
resulting local state.
Do not sync implicitly.

## Core Commands

```bash
tbd ready              # Find beads ready to start
tbd show <id1> [<id2> …]  # View bead details (several in one call, never a loop)
tbd create "title"     # Create new bead
tbd start <id>         # Claim under the acting-agent identity
tbd close <id>         # Mark complete
tbd close <id1> <id2>  # Close several at once (one call, never a loop)
tbd list --spec <path> # Where things stand on a spec
tbd sync               # Sync with remote
tbd web --open         # Open the live, read-only bead viewer
```

Before editing a bead, run `tbd sync --pull`, re-read it, use `tbd start <id>`, and run
`tbd sync` so other replicas can see the claim.
The guard is local and advisory; a stale clone can still race it.
`start` preserves the accountable `assignee` and writes the acting name to `delegate`.
That name resolves from `--as`, then `TBD_AGENT`, then the machine-local session
identity, and finally `<harness>@<host>`; inspect it with `tbd whoami`. Top-level
`sync --pull` updates issue Git only.
Plain `tbd sync` also runs trackers according to `integrations.on_tbd_sync`; use
`tbd integration status` for tracker health.
When several collaborators may claim beads in parallel, follow
`tbd shortcut coordinate-collaborators`.

## Quick Actions

| Need | Command |
| --- | --- |
| Found a bug | `tbd create "..." --type=bug` |
| Show beads in a browser | `tbd web --open` (run it yourself and keep it running) |
| “Set up tbd” (also after upgrading tbd) | `tbd shortcut setup-tbd` |
| Plan a feature | `tbd shortcut new-plan-spec` |
| Set up Linear / add my Linear key | `tbd shortcut setup-linear` |
| Read a Linear issue the user names or links | `tbd integration sync --pull --external <key or URL>`, then `tbd show <bead>` |
| Commit code | `tbd shortcut code-review-and-commit` |
| Create a PR | `tbd shortcut create-or-update-pr-simple` |
| Stack dependent PRs | `tbd shortcut stacked-prs` |
| “Review PR #N” | `tbd shortcut review-github-pr` |
| “Address the reviews on PR #N” | `tbd shortcut address-pr-review` |
| “Review and fix PR #N” / “Get PR #N merge-ready” / “Make sure PR #N is reviewed and merged” | `tbd shortcut review-and-merge-prs` (fix, merge-ready, or merge mode) |
| “You can use sub-agents” (or any delegation) | `tbd shortcut delegate-to-subagents` |
| TypeScript review | `tbd guidelines typescript-rules` |

For explicit stacked or dependent PR intent, run `tbd shortcut stacked-prs` first.
Creating or submitting a new stack needs the `github-stacked-prs` grant, or a request
for a stack in this conversation, which authorizes that one stack; without either,
propose PRs that each target the trunk, or one folded PR, never a `--base` chain.
Chained branch bases alone are not a formal GitHub stack; link and verify the PRs with
`gh stack`. If the current branch is based on another feature branch, run
`tbd shortcut stacked-prs` before creating a PR.

Before a GitHub mutation, a merge, or a delegation, check grants with `tbd policy show`
(rules: `tbd guidelines agent-policy-grants`). With `pr-delivery: autonomous` and
`github-editing` granted, deliver requested work as a PR without asking first, stacked
or standalone by those rules; without `github-editing`, ask before the first push.

Use `--description-file <path>` or `--description - < draft.md` with create and update
to write descriptions without shell quoting.
For a review or handoff bead, use the named kind on f09 or a task on f08. Include
Markdown with `--definition-file <path>` or `--definition -`, or link a committed file
with `--definition-path <path>`. Read it with `tbd show <id> --definition`. Follow the
review or handoff shortcut for standalone documents and sharing.

## Session Protocol

Record key decisions in beads by default when operator input or further review is likely
to matter, even after implementation finishes.
Keep each decision open when it needs an answer or approval before use.
Use a task by default.
On f09, use `--type decision` and `tbd decide <id> --answer "…" --propose` to keep
dependents waiting. Check `tbd policy show`: `decisions` defaults to `ask`. Only approve
provisional or final use within the user’s authorization, and leave final sign-off on an
assigned decision to the assignee.
See `decide` in `tbd docs manual commands`.

**Before ending ANY session:**

1. Commit and push as separate commands: `git add <files>`, `git commit`, `git push`
2. Watch CI: `gh pr checks <PR> --watch 2>&1`
3. Update beads and close those ready to finalize with
   `tbd close <id1> <id2> … --reason="..."` (one bulk call per shared reason)
4. Sync: `tbd sync`
5. Confirm CI passed before declaring “done”

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
