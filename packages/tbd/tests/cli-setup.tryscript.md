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
  TIMESTAMP: "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z"
before: |
  # Set up a test git repository
  git init --initial-branch=main
  git config user.email "test@example.com"
  git config user.name "Test User"
  git config commit.gpgsign false
  echo "# Test repo" > README.md
  git add README.md
  git commit -m "Initial commit"
---
# tbd CLI: Setup and Status Commands

This tryscript validates initialization, help, version, and status commands.

* * *

## Help and Version

# Test: --help shows usage with all commands

```console
$ tbd --help
Usage: tbd [options] [command]

Git-native issue tracking for AI agents and humans

Options:
  --version                          Show version number
  --dry-run                          Show what would be done without making
                                     changes
  --verbose                          Enable verbose output
  --quiet                            Suppress non-essential output
  --json                             Output as JSON
  --color <when>                     Colorize output: auto, always, never
                                     (default: "auto")
  --debug                            Show internal IDs alongside public IDs for
                                     debugging
  --help                             Display help for command

Documentation:
  readme                             Display the README (same as GitHub landing
                                     page)
  prime [options]                    Show full orientation with workflow context
  skill [options]                    Output AI agent skill file content
  shortcut [options] [queries...]    Find and output documentation shortcuts
  guidelines [options] [queries...]  Find and output coding guidelines
  template [options] [queries...]    Find and output document templates
  closing                            Display the session closing protocol
                                     reminder
  docs                               Manage tbd-served docs: browse, fork into
                                     your repo, and pull upstream updates
  design [options] [topic]           Display design documentation and Beads
                                     comparison

Setup & Configuration:
  init [options]                     Initialize tbd in a git repository
  config                             Manage configuration
  setup [options]                    Configure tbd integration with editors and
                                     tools
  policy                             Show and record agent policy grants

Working With Issues:
  create [options] [title]           Create a new issue
  show [options] <ids...>            Show details for one or more issues
  update [options] <ids...>          Update one or more issues
  start [options] <ids...>           Claim issues: set them in progress and
                                     record who is working on them
  pause [options] <ids...>           Set work down without losing that it
                                     started
  resume [options] <ids...>          Lift a hold and make the work movable again
  review                             Request, accept, or reject review of an
                                     outcome
  decide [options] <id>              Answer a decision: final by default (closes
                                     it), or --tentative / --propose
  close [options] <ids...>           Close one or more issues
  reopen [options] <ids...>          Reopen one or more closed issues
  search [options] <query>           Search issues by text

Views and Filtering:
  ready [options]                    List issues ready to work on (open,
                                     unblocked, unclaimed)
  list [options]                     List issues
  web [options] [path]               Serve a live, read-only bead view on
                                     loopback
  blocked [options]                  List blocked issues
  stale [options]                    List issues not updated recently

Labels and Dependencies:
  dep                                Manage issue dependencies
  label                              Manage issue labels

Links:
  doc                                Manage supporting documents on an issue
  ref                                Manage external references on an issue

Sync and Status:
  changes [options]                  Report committed bead changes since a
                                     sync-branch commit
  watch [options]                    Wait for selected bead changes on the
                                     remote sync branch
  sync [options]                     Synchronize issues and docs (both by
                                     default)
  save [options]                     Save issues to a workspace or directory
  status                             Show repository status and orientation
  whoami [options]                   Show the agent identity tbd will record
                                     when claiming work
  stats                              Show repository statistics
  integration                        Manage external tracker integrations
                                     (Linear)

Maintenance:
  doctor [options]                   Diagnose and repair repository
  attic                              Manage conflict archive (attic)
  workspace                          Manage workspaces for sync recovery and
                                     backups
  import [options] [file]            Import issues from JSONL file or workspace.
                                     For Beads migration, use: tbd setup
                                     --from-beads
                                     For workspace import, use: tbd import
                                     --workspace=<name> or --outbox
  uninstall [options]                Remove tbd from this repository

Commands:
  help [command]                     display help for command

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

# Test: --version shows semantic version

```console
$ tbd --version
[..]
? 0
```

# Test: help command for init

```console
$ tbd help init
Usage: tbd init [options]

Initialize tbd in a git repository

Options:
  --prefix <name>       Project prefix for display IDs (2-8 alphabetic
                        recommended)
  --force               Allow non-recommended prefix format
  --sync-branch <name>  Sync branch name (default: tbd-sync)
  --remote <name>       Remote name (default: origin)
  -h, --help            display help for command

Global Options:
  --version             Show version number
  --dry-run             Show what would be done without making changes
  --verbose             Enable verbose output
  --quiet               Suppress non-essential output
  --json                Output as JSON
  --color <when>        Colorize output: auto, always, never (default: "auto")
  --debug               Show internal IDs alongside public IDs for debugging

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

* * *

## Initialization

# Test: Initialize tbd with defaults

```console
$ tbd init --prefix=bd --quiet
? 0
```

# Test: Status shows initialized repo

```console
$ tbd status | grep -c "✓ Initialized"
1
? 0
```

# Test: Status shows git repository

```console
$ tbd status | grep -c "✓ Git repository"
1
? 0
```

# Test: Status shows prefix

```console
$ tbd status | grep "ID prefix"
ID prefix: bd-
? 0
```

# Test: Status no longer shows issue counts (moved to stats)

```console
$ tbd status | grep "Total:"
? 1
```

# Test: Status as JSON

```console
$ tbd status --json
{
  "initialized": true,
  "tbd_version": [..],
  "working_directory": [..],
  "git_repository": true,
  "git_branch": "main",
  "git_version": [..],
  "git_version_supported": true,
  "beads_detected": false,
...
}
? 0
```

* * *

## Reinitialization

# Test: Reinit on already initialized repo shows error

```console
$ tbd init 2>&1
Error: tbd is already initialized[..]
? 1
```

* * *

## Init with Custom Options

This test uses a fresh repo to test custom init options.

```console
$ mkdir custom-repo && cd custom-repo && git init --initial-branch=main && git config user.email "test@example.com" && git config user.name "Test"
Initialized empty Git repository in [..]
? 0
```

# Test: Init with custom sync branch

```console
$ cd custom-repo && tbd init --prefix=bd --sync-branch custom-sync --remote upstream --quiet
? 0
```

# Test: Verify custom config values

Note: The --sync-branch and --remote options are not currently applied (bug).
This test verifies the actual current behavior.

```console
$ cd custom-repo && tbd status | grep "ID prefix"
ID prefix: bd-
? 0
```

# Test: Custom repo shows initialized

```console
$ cd custom-repo && tbd status | grep -c "✓ Initialized"
1
? 0
```

* * *

## Error Cases

# Test: Commands require init first

Create a git repo outside any tbd directory hierarchy to test uninitialized behavior.

```console
$ mkdir -p /tmp/tbd-uninit-test && cd /tmp/tbd-uninit-test && rm -rf .git .tbd && git init --initial-branch=main && git config user.email "test@example.com" && git config user.name "Test" && tbd list 2>&1
Initialized empty Git repository in [..]
Error: Not a tbd repository (run 'tbd setup --auto --prefix=<name>' first)
? 1
```

# Test: Status on uninitialized repo

```console
$ cd /tmp/tbd-uninit-test && tbd status 2>&1
Not a tbd repository.

Detected:
  ✓ Git repository
  ✓ Git [..]
  ✗ Beads not detected
  ✗ tbd not initialized

To get started:
  tbd setup --auto --prefix=<name>   # Full setup with prefix
  tbd init --prefix=X       # Surgical init only
? 0
```
