---
title: tbd Sync and Workspace Troubleshooting
description: Common issues and solutions for tbd sync and workspace operations
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
---
## Common Sync Issues

### Push Fails with HTTP 403

**Symptoms:**
- `tbd sync` reports HTTP 403 error
- Local commits exist but aren’t pushed to remote

**Causes:**
- Branch restrictions (e.g., Claude Code session branch requirements)
- Push permissions not granted for tbd-sync branch

**Automatic Recovery (Default):** tbd now automatically saves to outbox on permanent
failures like HTTP 403:
```bash
tbd sync
# ⚠️  Push failed: HTTP 403
# ✓ Saved 2 issue(s) to outbox (automatic backup)
```

**Solutions:**
1. ~~Save unsynced work: `tbd save --outbox`~~ (now automatic)
2. Commit outbox to working branch:
   `git add .tbd/workspaces && git commit -m "tbd: save outbox"`
3. Push working branch (which typically succeeds)
4. Import happens automatically when you later run `tbd sync` in an environment that can
   push

### Push Fails Because Histories Are Unrelated

**Symptoms:**
- `tbd sync` aborts with “`origin/tbd-sync` has an unrelated history (no common
  ancestor)”
- `tbd doctor` reports the remote sync branch histories are unrelated
- Push cannot fast-forward and a merge refuses

**Causes:**
- The local `tbd-sync` branch and `origin/tbd-sync` were created independently—for
  example, two clones each initialized their own sync branch, or the remote branch was
  replaced—so the two have no common ancestor

**Solutions:**
1. Run `tbd doctor --fix` to reconcile the unrelated histories.
   This is non-destructive: a backup branch is created first.
2. Run `tbd sync` again to confirm the push succeeds.

### “Already in sync” but data not on remote

**Symptoms:**
- `tbd sync` says “Already in sync”
- Checking remote shows data is missing

**Causes:**
- Previous push silently failed
- Local branch is ahead of remote but error was missed

**Solutions:**
1. Run `tbd sync --status` to check actual state
2. Check `git log tbd-sync --oneline` vs `git log origin/tbd-sync --oneline`
3. If local is ahead, push manually: `git push origin tbd-sync`
4. If that fails, use workspace recovery workflow

### Network Timeouts

**Symptoms:**
- `tbd sync` hangs or times out
- “Connection refused” or timeout errors

**Note:** Network errors are classified as “transient” - tbd suggests retry instead of
auto-saving, since the issue is likely temporary.

**Solutions:**
1. Check network connectivity
2. Verify remote URL: `git remote -v`
3. Retry: `tbd sync`
4. If persistent, save for later: `tbd save --outbox` (auto-imports on the next
   successful sync)

### Bulk Trivial Changes in Outbox (Version/Timestamp Only)

**Symptoms:**
- Outbox contains hundreds or thousands of issues
- `git diff` shows only `updated_at` and `version` changes, no real content changes
- Sync commit shows thousands of files changed

**Causes (fixed in v0.1.21+):**
- The merge algorithm previously bumped `version` and `updated_at` on every merged
  issue, even when the merge produced no substantive content change
- The outbox save compared issues using full equality (including version/timestamp),
  treating all merged issues as “modified”
- When network was down, the outbox fallback saved ALL issues instead of using cached
  remote state

**What tbd now does:**
- `mergeIssues()` detects no-op merges and skips the version/timestamp bump
- `getUpdatedIssues()` ignores `version` and `updated_at` when filtering—only issues
  with actual content changes (title, status, labels, description, etc.)
  are saved
- When fetch fails, the cached `origin/tbd-sync` ref is used for comparison instead of
  falling back to saving all issues

**If you encounter this with an older version:**
1. Update tbd:
   `npm install -g --ignore-scripts --before="$(node -p 'new Date(Date.now() - 14 * 86400000).toISOString()')" get-tbd`
2. If you already have a large outbox, you can safely import it—the import will merge
   using field-level LWW and the trivial changes will be harmless
3. Run `tbd sync` to clear the outbox

### Missing ID Mappings After Branch Merge

**Symptoms:**
- `tbd list` crashes with “No short ID mapping found for internal ID: is-...”
- `tbd doctor` reports missing ID mappings
- Happened after merging a feature branch into main

**Causes:**
- Git 3-way merge can delete `.tbd/workspaces/outbox/mappings/ids.yml` when merging a
  feature branch back to main, because main has no outbox directory and the merge treats
  “no file” as the correct state
- This causes issues to exist without corresponding short ID mappings
- See [#99](https://github.com/jlevy/tbd/issues/99) for full details

**Prevention (v0.1.22+):**
- `tbd setup` creates `.tbd/.gitattributes` with `merge=union` for all `ids.yml` files,
  which prevents git from ever deleting rows during merge
- The sync code includes `reconcileMappings()` which detects and repairs missing
  mappings after merge, recovering original short IDs from git history when possible

**If you encounter this:**
1. Run `tbd doctor --fix` to detect and repair missing mappings
2. The fix will attempt to recover original short IDs from git history
3. If history is unavailable, new short IDs are generated
4. Run `tbd setup --auto` to ensure `.tbd/.gitattributes` is in place for future
   prevention

## Workspace Issues

### Don’t gitignore .tbd/workspaces/

When `tbd sync` fails and auto-saves to `.tbd/workspaces/outbox/`, a new untracked
directory appears. Do not add it to `.gitignore`—the outbox must be committed to your
working branch so unsynced data survives across sessions.

**What to do instead:**
```bash
git add .tbd/workspaces
git commit -m "tbd: save outbox"
git push
```

If `.tbd/workspaces/` is gitignored, unsynced issues are silently discarded on checkout
and permanently lost.
The `.tbd/.gitignore` file contains a `!workspaces/` negation pattern to prevent this.

### Workspace not showing in status

**Symptoms:**
- `tbd status` doesn’t show expected workspaces
- `tbd workspace list` returns empty

**Causes:**
- Workspace directory doesn’t exist
- Workspace directory is not a valid directory

**Solutions:**
1. Check directory exists: `ls .tbd/workspaces/`
2. Ensure workspace was created: `tbd save --workspace=test`
3. Verify workspace structure: `ls .tbd/workspaces/test/`

### Import conflicts

**Symptoms:**
- `tbd import` reports conflicts
- Expected data not in worktree

**Causes:**
- Same issue edited in both workspace and worktree
- Conflicting changes at field level

**Solutions:**
1. List what was discarded: `tbd attic list` (add an issue ID to narrow it)
2. Read an entry: `tbd attic show <id> <timestamp>`
3. Put a discarded `title`, `description` or `notes` back:
   `tbd attic restore <id> <timestamp>` — it archives the value it replaces first, so
   the restore is itself undoable
4. For a structured field such as `extensions.<provider>`, `restore` refuses; use
   `tbd attic show` and reapply by hand
5. Re-import with a fresh workspace if appropriate

The same applies to a conflict from `tbd sync`, which archives through the same path: a
sync reporting `N conflicts resolved, archived in the attic` has written one entry per
discarded value, and the entries are on the sync branch, so they are readable from every
clone rather than only the machine that merged.
To see the files directly:
`ls "$(git rev-parse --path-format=absolute --git-common-dir)/tbd/data-sync-worktree/.tbd/data-sync/attic/"`

### Workspace not committed

**Symptoms:**
- Workspace data lost after checkout
- `git status` shows untracked .tbd/workspaces/

**Causes:**
- Workspace was saved but not committed to git

**Solutions:**
1. Always commit after save:
   `git add .tbd/workspaces && git commit -m "tbd: save workspace"`
2. Set up git hooks to remind about uncommitted workspaces
3. Check `git status` before switching branches

## Worktree Issues

### Sandbox Blocks `.git/tbd/` Lock or Write Access (`EPERM`)

**Symptoms:**
- Bead writes (`tbd create`, `tbd start`, `tbd close`) or `tbd sync` fail with
  `Cannot acquire the shared tbd data-sync lock (EPERM)` even though workspace files are
  writable
- `tbd doctor` reports `Shared lock writability - lock path not writable (EPERM)`

**Causes:**
- An agent sandbox protecting `.git/` inside the checkout (such as Antigravity’s default
  macOS Seatbelt sandbox) or a linked-worktree sandbox whose `$GIT_COMMON_DIR/tbd/` sits
  outside the writable root (such as Codex worktrees), alongside ordinary filesystem
  permissions or ACLs

**Solutions:**
1. Steady-state read-only commands (`tbd list`, `tbd show`, `tbd ready`, `tbd status`,
   `tbd prime`) and named dry-run previews (`tbd docs fork/update/unfork --dry-run`,
   `tbd sync --dry-run`, `tbd sync --status`) stay lock-free and continue to work inside
   the sandbox. (Note: auto-repair on a fresh or damaged checkout and `tbd doctor`’s
   intentional shared-lock writability probe touch `$GIT_COMMON_DIR/tbd/locks/`.)
2. Run bead write and `tbd sync` commands with elevated/unsandboxed execution, add
   `$GIT_COMMON_DIR/tbd/` to the sandbox allowlist, or fix OS permissions/ACLs if no
   sandbox is active.
3. Run `tbd doctor` to confirm the lock path and diagnosis.

### Verifying Sub-Agent Workspace Topology (`--git-common-dir`)

When delegating parallel work in isolated workspaces (such as Antigravity `share` or
`branch` workspaces, or manual `git worktree` checkouts), do not assume whether a
sub-agent shares bead storage with the parent.
Compare the canonical Git common directory in both parent and sub-agent:

```bash
git rev-parse --path-format=absolute --git-common-dir
```

- **Same common directory (linked worktree / shared repo storage):** both sessions share
  `$GIT_COMMON_DIR/tbd/data-sync-worktree` directly; use distinct acting names and claim
  checks per `tbd shortcut coordinate-collaborators`.
- **Different common directory (independent clone):** bead writes stay isolated to the
  sub-agent’s clone until exchanged via `tbd sync` (or committed `.tbd/workspaces/`
  outbox) before the workspace is removed.

### Worktree corrupted

**Symptoms:**
- `tbd doctor` reports worktree problems
- Commands fail with worktree errors

**Solutions:**
1. Run `tbd doctor --fix` to auto-repair, or `tbd sync --fix` to repair the worktree as
   part of a sync
2. If that fails, manually repair:
   ```bash
   rm -rf "$(git rev-parse --path-format=absolute --git-common-dir)/tbd/data-sync-worktree"
   git worktree prune
   tbd doctor --fix
   ```
3. Save work to workspace before repair if needed

### Worktree shows “detached HEAD”

**Symptoms:**
- `git -C "$(git rev-parse --path-format=absolute --git-common-dir)/tbd/data-sync-worktree" status`
  shows detached HEAD
- Commits not going to tbd-sync branch

**Solutions:**
1. Run `tbd doctor --fix` to repair
2. This recreates worktree on proper branch

## Diagnostic Commands

```bash
# Check overall health
tbd doctor

# Check sync status without syncing
tbd sync --status

# List workspaces
tbd workspace list

# View worktree branch
git -C "$(git rev-parse --path-format=absolute --git-common-dir)/tbd/data-sync-worktree" branch

# Compare local vs remote
git log tbd-sync --oneline -5
git log origin/tbd-sync --oneline -5

# Check for unpushed commits
git log origin/tbd-sync..tbd-sync --oneline
```

## Recovery Workflow Summary

When sync fails with a permanent error (HTTP 403, permission denied, etc.):

```bash
# 1. Run sync - auto-saves to outbox on permanent failure
tbd sync
# ⚠️  Push failed: HTTP 403
# ✓ Saved 2 issue(s) to outbox (automatic backup)

# 2. Commit outbox to working branch
git add .tbd/workspaces && git commit -m "tbd: save outbox"
git push

# 3. Later (in environment where sync works), just run sync
tbd sync
# ✓ Imported 2 issue(s) from outbox (also synced)
```

**CLI Options:**
- `--no-auto-save`: Skip automatic save to outbox on failure
- `--no-outbox`: Skip automatic import from outbox on success
- `--fix`: Repair an unhealthy worktree before syncing
- `--status`: Show sync status without syncing

See `tbd shortcut sync-failure-recovery` for the full workflow.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
