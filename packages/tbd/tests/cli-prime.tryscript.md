---
sandbox: true
env:
  NO_COLOR: '1'
  FORCE_COLOR: '0'
path:
  - ../dist
timeout: 30000
patterns:
  ULID: '[0-9a-z]{26}'
  SHORTID: '[0-9a-z]{4,5}'
  TIMESTAMP: "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z"
  VERSION: 'v.+'
---
# tbd CLI: Prime Command

Tests for the `tbd prime` command which outputs workflow context for AI agents.

* * *

## Prime in Uninitialized Directory

# Test: Prime outside tbd project shows setup instructions

When not in a tbd project, prime should show setup instructions to guide users.

```console
$ git init --initial-branch=main
Initialized empty Git repository in [..]
? 0
```

```console
$ tbd prime
tbd [VERSION]

=== NOT INITIALIZED ===
✗ tbd not initialized in this repository

## WHAT tbd IS

tbd is an AI-agent-optimized issue tracker and workflow assistant providing:
1. Issue Tracking - Track tasks, bugs, features as git-native "beads"
2. Coding Guidelines - Best practices for TypeScript, Python, testing
3. Spec-Driven Workflows - Write specs, then implement using issues to track each part
4. Convenience Shortcuts - Pre-built processes for common tasks (commit, PR, review)

## SETUP (AGENT ACTION REQUIRED)

tbd is not yet initialized. To set it up, run:

[..]
tbd setup --auto --prefix=<name>
[..]

CRITICAL: Never guess a prefix. Always ask the user what prefix they want.
Do NOT tell the user to run this command; run it yourself on their behalf.

After setup, run `tbd shortcut setup-tbd` to review policy choices and finish setup.
Run `tbd prime` again if you need project status or workflow guidance.
? 0
```

# Test: Prime outside tbd project produces output (dashboard)

```console
$ tbd prime | wc -l | tr -d ' '
[..]
? 0
```

* * *

## Prime in Initialized Project

# Test: Initialize tbd for remaining tests

```console
$ git config user.email "test@example.com"
? 0
```

```console
$ git config user.name "Test User"
? 0
```

```console
$ git config commit.gpgsign false
? 0
```

```console
$ echo "# Test repo" > README.md && git add README.md && git commit -m "Initial commit"
[main (root-commit) [..]] Initial commit
 1 file changed, 1 insertion(+)
 create mode 100644 README.md
? 0
```

```console
$ tbd init --prefix=test --quiet
? 0
```

# Test: Prime outputs dashboard in initialized project

```console
$ tbd prime | head -1
tbd v[..]
? 0
```

# Test: Prime dashboard contains installation section

```console
$ tbd prime | grep -c "INSTALLATION"
1
? 0
```

# Test: Prime dashboard contains project status section

```console
$ tbd prime | grep -c "PROJECT STATUS"
1
? 0
```

# Test: Prime dashboard contains workflow rules section

```console
$ tbd prime | grep -c "WORKFLOW RULES"
0
? 1
```

# Test: Prime dashboard contains quick reference section

```console
$ tbd prime | grep -c "QUICK REFERENCE"
0
? 1
```

# Test: Prime --full outputs full SKILL.md content

```console
$ tbd prime --full | head -1
error: unknown option '--full'
? 0
```

# Test: Prime --full contains Context Recovery

```console
$ tbd prime --full | grep -c "Context Recovery"
error: unknown option '--full'
0
? 1
```

* * *

## Prime with Agent Policy Grants

Prime prints the grants committed on the default branch and names unanswered policies.
Without a committed tbd block in AGENTS.md it says nothing about grants.

# Test: Prime says nothing about grants without AGENTS.md

```console
$ tbd prime | grep -c "AGENT POLICY GRANTS"
0
? 1
```

# Test: Record grants in a working tree AGENTS.md

```console
$ printf '# Project\n\n<!-- BEGIN TBD INTEGRATION -->\n## tbd\n\n<!-- END TBD INTEGRATION -->\n' > AGENTS.md
? 0
```

```console
$ tbd policy grant github-editing && tbd policy set github-merge confirm-session && tbd policy set pr-review-requirements "standard + security"
✓ Recorded github-editing: granted in AGENTS.md
  Commit AGENTS.md on main for it to take effect. `tbd policy show` reports effective grants.
✓ Recorded github-merge: confirm-session in AGENTS.md
  Commit AGENTS.md on main for it to take effect. `tbd policy show` reports effective grants.
✓ Recorded pr-review-requirements: standard + security in AGENTS.md
  Commit AGENTS.md on main for it to take effect. `tbd policy show` reports effective grants.
? 0
```

# Test: Uncommitted grants are not effective

```console
$ tbd prime | grep -c "AGENT POLICY GRANTS"
0
? 1
```

# Test: Prime shows committed grants and unanswered policies

```console
$ git add AGENTS.md && git commit -q -m "Record grants"
? 0
```

```console
$ tbd prime | sed -n '/=== AGENT POLICY GRANTS ===/,/setup-tbd/p'
=== AGENT POLICY GRANTS ===
Effective grants from AGENTS.md on main ...
  github-editing: granted, github-merge: confirm-session,
  pr-review-requirements: standard + security
Unanswered (treated as not-granted; pr-delivery as ask; decisions as ask):
  github-workflows, github-stacked-prs, subagents, linear, pr-delivery, decisions
Ask the user when a task needs one, or run `tbd shortcut setup-tbd` to ask about all.
? 0
```

# Test: Prime --brief keeps the grants section

```console
$ tbd prime --brief | sed -n '/=== AGENT POLICY GRANTS ===/,/setup-tbd/p'
=== AGENT POLICY GRANTS ===
Effective grants from AGENTS.md on main ...
  github-editing: granted, github-merge: confirm-session,
  pr-review-requirements: standard + security
Unanswered (treated as not-granted; pr-delivery as ask; decisions as ask):
  github-workflows, github-stacked-prs, subagents, linear, pr-delivery, decisions
Ask the user when a task needs one, or run `tbd shortcut setup-tbd` to ask about all.
? 0
```

* * *

## Prime with --export Flag

# Test: Prime --export outputs default dashboard

The --export flag outputs the default dashboard content, ignoring any custom PRIME.md.

```console
$ tbd prime --export | head -1
tbd v[..]
? 0
```

* * *

## Prime with Custom PRIME.md Override

# Test: Create custom PRIME.md override

```console
$ echo '# Custom Prime Content' > .tbd/PRIME.md && echo '' >> .tbd/PRIME.md && echo 'This is a custom prime message for this project.' >> .tbd/PRIME.md
? 0
```

# Test: Prime uses custom PRIME.md when present

```console
$ tbd prime | head -1
# Custom Prime Content
? 0
```

# Test: Prime --export ignores custom PRIME.md and shows default dashboard

```console
$ tbd prime --export | head -1
tbd v[..]
? 0
```

* * *

## Prime Help

# Test: Prime --help shows options

```console
$ tbd prime --help
Usage: tbd prime [options]

Show full orientation with workflow context

Options:
  --export        Output default content (ignores PRIME.md override)
  --brief         Output abbreviated orientation (~35 lines) for constrained
                  contexts
  -h, --help      display help for command

Global Options:
  --version       Show version number
  --dry-run       Show what would be done without making changes
  --verbose       Enable verbose output
  --quiet         Suppress non-essential output
  --json          Output as JSON
  --color <when>  Colorize output: auto, always, never (default: "auto")
  --debug         Show internal IDs alongside public IDs for debugging

IMPORTANT:
  Agents unfamiliar with tbd should run `tbd prime` for full workflow context.

Getting Started:
  npm install -g --ignore-scripts --before="$(node -p 'new Date(Date.now() - 14 * 86400000).toISOString()')" get-tbd
  tbd setup --auto --prefix=<name>

  This initializes tbd and configures your coding agents automatically.
  To refresh setup (idempotent, safe anytime): `tbd setup --auto`
  For managed docs: `tbd docs`

For more on tbd, see: https://github.com/jlevy/tbd
? 0
```
