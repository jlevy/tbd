---
title: Setup tbd
description: Set up tbd in a new project, and review the setup after every tbd upgrade. Install or upgrade the CLI, run setup, ask the user once about each unanswered agent policy grant (offering all recommended, with PR delivery and Linear asked separately), record the answers in AGENTS.md, set up the gh authentication, stack tooling, and Linear sync the grants need, then verify and report
category: session
author: Joshua Levy (github.com/jlevy) with LLM assistance
examples:
  - Set up tbd
  - Review tbd setup after upgrade
---
Use this to set up tbd in a new project, and again after every tbd upgrade in a project
that already uses it.
The output of `tbd setup` ends by pointing here, and “Set up tbd” is the request that
runs it. Re-running it is safe: setup is idempotent, and each run asks only about
policies that are still unanswered.

The CLI shortcut requires an initialized tbd repository.
For a fresh project, run `tbd prime` first: it tells you to ask for an issue prefix and
run `tbd setup --auto --prefix=<prefix>`. Then load this shortcut to review policies and
finish setup.

Operate tbd for the user throughout: run the commands yourself, and ask the user only
for decisions (the prefix and the policy answers) and for authentication that must come
from them (a `gh` login or token, a personal Linear key).

A **policy grant** records the user’s consent for a class of agent actions, for the
project as a whole: every human and agent working on the repository shares it.
`tbd guidelines agent-policy-grants` defines each policy, its values, and its
recommendation. Read its Setup Questions section before step 4, and take each meaning
from there rather than from memory.

## 1. Check the CLI, and Install Only If Needed

Find out what is installed before installing anything:

```bash
tbd --version
```

Install or upgrade only when tbd is missing, or when it refuses with “This repository
requires a newer version of tbd”:

```bash
# Installs or upgrades: the newest release published at least 14 days ago, without
# install scripts (`tbd guidelines supply-chain-hardening`)
npm install -g --ignore-scripts --before="$(node -p 'new Date(Date.now() - 14 * 86400000).toISOString()')" get-tbd
which -a tbd
tbd --version
```

If `which -a tbd` shows an executable earlier on `PATH` than `npm prefix -g` (for
example `~/.local/bin/tbd` shadowing an `fnm` or `nvm` prefix), `npm install -g`
installs a second copy without upgrading the `tbd` you run: pass matching `--prefix` or
remove the shadowed copy so `tbd --version` reflects the upgrade.

When the refusal names the release this repository needs
(`Upgrade tbd to get-tbd <version> or newer`), run the command it prints instead: it
installs that release or a newer one, past the same cool-off.
If npm reports no matching version, or `tbd --version` still names a release that
refuses the repository, the release it needs is under 14 days old.
Tell the user, then wait or ask them to approve an exception
(`tbd guidelines supply-chain-hardening`). Never bypass the cool-off to get a newer
release.
When the user explicitly approves an exception for an exact `get-tbd@<version>`,
note that global npm installs ignore project `.npmrc` (check user/global npm config and
`NPM_CONFIG_MIN_RELEASE_AGE` / `NPM_CONFIG_BEFORE`): keep `--ignore-scripts` and the
cool-off gate intact for transitive dependencies using
`--min-release-age-exclude=get-tbd` on npm 11.17+ (or follow
`tbd guidelines supply-chain-hardening` on older npm); never disable the gate globally
with `--min-release-age=0`.

With a working tbd and no such refusal, ask the user before upgrading and say which
version they have. A global install on every “set up tbd” request fetches whatever the
registry serves at that moment, for no stated reason; `SUPPLY-CHAIN-SECURITY.md` rule 7
and `tbd guidelines supply-chain-hardening` ask for a concrete reason before any bump.

## 2. Run Setup

- **New project** (no `.tbd/config.yml`): ask the user for the issue prefix (2 to 8
  letters recommended), then run `tbd setup --auto --prefix=<prefix>`. Never guess the
  prefix. If the repository has a `.beads/` directory, ask whether to import it with
  `tbd setup --from-beads` instead.
- **Existing project or upgrade:** run `tbd setup --auto` with no prefix.
  It applies any format migration, refreshes the agent files, and writes the policy
  block in `AGENTS.md` back unchanged.

Commit the diff setup reports.
Do not pass `--policies` here: grants are recorded in step 5, after the user answers.
If setup stops on a policy block it cannot read (malformed, or a newer block version),
its message names the fix; resolve that first.

## 3. Review Policies

```bash
tbd policy show
```

It lists the answered policies with their values, and the unanswered policies with the
value agents assume until one is recorded and the recommendation.
The lists come from `AGENTS.md` on the default branch.
A policy recorded in the working tree but not yet merged appears under “Working tree
AGENTS.md differs”: it is a proposal, not an effective grant.
Show pending values separately and ask the user to confirm them before they authorize
any action. Skip that question only when the same answer is explicit in the current
conversation; a file or earlier session is not evidence of consent.

A new project has every policy unanswered.
An upgraded project may have any number unanswered, for example a policy added by the
new release, or none.
A standalone upgrade PR may cleanly leave newly introduced policies unanswered and defer
opt-in format upgrades (such as `f09`) to a separate coordinated PR rather than blocking
the CLI, hooks, and forked-doc upgrade.

## 4. Ask About Unanswered Policies

Ask in one message, for the project as a whole (all agents on the repository, not only
this session).
Include only the unanswered policies, each with its recommendation and the
one-line meaning from Setup Questions.
On an upgrade, also list the answered policies and their values for review; offer to
change one only when the user asks.
If every policy is answered by an effective grant or an explicit answer in the current
conversation, show those authorized values and go to step 6. Pending working-tree values
alone do not satisfy this condition.

Accept any of these answers:

- **“Yes, all recommended automations and review policies”:** the recommended value for
  every unanswered policy except `linear`.
- **Individual answers**, such as “all but merging” or “two review rounds”.
- **“Not now”**, for any policy: it stays unanswered, and the next run asks again.

Ask about PR delivery as its own question, even when the user accepts all recommended
policies: `pr-delivery` is opt-in and outside the recommended set.
Ask whether, when the user asks for work to be done, agents should deliver it as a PR
without asking first: as a layer on a stack when it builds on an unmerged PR, and
otherwise standalone, by tbd’s PR rules, with merging still under `github-merge`.

Ask about Linear as its own question, even when the user accepts all recommended
policies: Linear is not on by default and is outside the recommended set.
Ask whether the user uses Linear and wants tbd to sync beads with it; if so, the default
syncs open epic beads only, in both directions.
If `tbd integration status --offline` shows Linear already enabled in `.tbd/config.yml`,
it keeps syncing whatever the grant says; ask the user to record the value that matches
the configured selection.

A compact template, in the guideline’s order; keep only the unanswered policies, the PR
delivery question only if `pr-delivery` is unanswered, the Linear question only if
`linear` is unanswered, and the last line only if some policies are answered:

```text
tbd is set up. A few policy questions for this project. The answers are recorded in
AGENTS.md and apply to every agent working on this repository.

1. github-workflows (recommended: granted): <meaning>
2. github-editing (recommended: granted): <meaning>
3. github-merge (recommended: confirm-session): <meaning>
4. github-stacked-prs (recommended: granted): <meaning>
5. subagents (recommended: granted): <meaning>
6. pr-review-requirements (recommended: standard): <meaning>
7. decisions (recommended: tentative): allow provisional use by all dependents; ask for final sign-off

Reply “yes, all recommended automations and review policies”, answer by number, or
say “not now” to any of them and I will ask again next time.

Separately, opt-in: when you ask for work to be done, should agents open its PR without
asking first, stacked when it builds on an unmerged PR and otherwise standalone?
Merging still follows github-merge.

Separately: do you use Linear and want tbd to sync beads with it? If yes, the default
syncs open epic beads only, in both directions.

Already recorded, for your review: <policy: value, ...>
```

## 5. Record the Answers

Record only what the user explicitly answered:

| Answer | Command |
| --- | --- |
| All recommended | `tbd setup --auto --policies=recommended` |
| A policy’s recommended value | `tbd policy grant <policy>` |
| A policy’s revoke value, the value an unanswered policy takes | `tbd policy revoke <policy>` |
| Any other valid value | `tbd policy set <policy> <value>`, for example `tbd policy set pr-review-requirements "standard + 2 rounds"` |
| PR delivery: yes | `tbd policy grant pr-delivery`, which records `autonomous` |
| PR delivery: no | `tbd policy revoke pr-delivery`, which records `ask` |
| Linear: yes | `tbd policy set linear epics`, or the selection the user chose |
| Linear: no | `tbd policy revoke linear` |
| Not now | Nothing |

`--policies=recommended` records the recommended value for every unanswered policy
except `pr-delivery` and `linear`, and leaves existing working-tree entries unchanged,
including pending proposals.
Reconcile pending values with the user’s answers before `--policies=recommended`: use
`tbd policy grant <policy>` or `tbd policy set <policy> <value>` for each accepted
answer that differs from the pending value.
For example, if the default branch leaves merging unanswered and the working tree
proposes `github-merge: autonomous`, accepting all recommended requires
`tbd policy grant github-merge` to record `confirm-session` before the bulk command.
Do not commit unconfirmed proposals with the accepted answers; leave them out of that
commit. `tbd policy` has no removal, so dropping such a line means deleting it from
`AGENTS.md` by hand: ask the user to delete it, or delete it with their agreement in
this conversation and say which line you removed (Recording Grants in
`tbd guidelines agent-policy-grants`). A “not now” answer stays unanswered, rather than
recording a revoke value.
Record any individual answers first, then run it for the rest; if the user said “not
now” to any policy, use `tbd policy grant` for each accepted policy instead.
Record `github-merge: never`, `github-merge: autonomous`, or
`pr-review-requirements: none` only when the user explicitly asks for that value.
`github-merge` takes four values rather than granted or not: name them when the user
asks what the choices are (`never`, `confirm-every`, `confirm-session`, `autonomous`),
and use `tbd policy set github-merge <value>` for anything other than the recommended
one or the revoke value.

Commit `AGENTS.md` and tell the user what was recorded.
Grants are read from the remote’s copy of the default branch when the repository has one
(`origin/main` as of the last fetch), so a commit on `main` takes effect after
`git push`, and other clones see it after they fetch.

## 6. Set Up What the Grants Need

Use only effective default-branch grants or explicit answers from the user in the
current conversation for the actions below.
A newly confirmed answer authorizes this setup task before its policy commit merges; an
unconfirmed working-tree proposal does not.
Reuse answers already given in this conversation rather than asking again in a linked
setup shortcut.

- **Any GitHub grant** (`github-workflows`, `github-editing`, or `github-stacked-prs`
  with a value other than `not-granted`, or `github-merge` with a value other than
  `never`): run `gh auth status`. If `gh` is missing, too old, or not authenticated,
  follow `tbd shortcut setup-github-cli`. Authentication comes from the user
  (`gh auth login`, or `GH_TOKEN` set before the session); never ask for a token in
  chat.
- **`pr-delivery: autonomous`:** check that `github-editing` is granted too; without it
  agents still ask before the first push, and `tbd doctor` reports the combination.
  Ask the user whether to grant `github-editing` rather than recording it yourself.
- **`github-stacked-prs: granted`:** install the stack tooling as step 3 of Fresh
  Machine Setup in `tbd shortcut setup-github-cli` describes (the agent’s
  `ensure-gh-cli.sh` with `--with-stack`). Skip it without the grant.
- **`linear` granted:** follow `tbd shortcut setup-linear` with the `epics` selection,
  unless the user chose another.
  It configures the repository and walks the user through adding their personal
  `LINEAR_API_KEY` locally.

If the user defers an authentication step, note it for the report and continue.

## 7. Verify and Report

```bash
tbd doctor
tbd policy show
```

Fix or report anything `tbd doctor` flags.
After an upgrade, doctor may report the policy block’s generated guidance as stale,
because a newer release words it differently.
Run `tbd policy refresh`, which rewrites that prose and changes no grant, no recorded
date, and nothing else in the block, then review and commit the diff with the rest of
the setup changes.
Until the policy commit is pushed to the remote’s default branch, both
commands report the working tree grants as pending; that is expected.
A working-tree block that differs from the default branch at a pinned PR head is a
proposed grant change: tell the user before reviewing or merging, and do not treat it as
expected once the question is whether to merge.

Tell the user, briefly:

- What is granted, with each value.
- What remains unanswered, and that the next run of this process, or the first task that
  needs one, asks about it.
- Authentication still to set up: `gh` for GitHub grants, the personal Linear key for
  Linear.
- That grants take effect once `AGENTS.md` is committed and pushed to the remote’s
  default branch (other clones see it after they fetch), and whether that has happened.
- On an upgrade, what setup changed (a format migration or refreshed agent files).

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
