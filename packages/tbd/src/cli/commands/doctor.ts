/**
 * `tbd doctor` - Diagnose and repair repository.
 *
 * A comprehensive health check that includes status, stats, and health checks.
 *
 * See: tbd-design.md §4.9 Doctor
 */

import { Command } from 'commander';
import { access, mkdir, readdir, readFile, realpath, rm, stat, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit } from '../lib/errors.js';
import { EXIT_OPERATIONAL_ERROR } from '../lib/exit-codes.js';
import { listIssues, type InvalidIssueFile } from '../../file/storage.js';
import {
  droppedConfigKeys,
  IncompatibleFormatError,
  readConfig,
  readConfigWithMigration,
} from '../../file/config.js';
import { resolveEffectiveDocs } from '../../file/doc-sync.js';
import { withoutUnavailableDocRows } from '../../file/doc-cache.js';
import { prepareDataSyncContext, withDataSyncContext } from '../lib/data-context.js';
import { applyDependencyWrites } from '../lib/bulk.js';
import type { CommonDirLayout, Config, Issue, IssueStatusType } from '../../lib/types.js';
import {
  isCommonDirOutsideProject,
  resolveSharedTbdPaths,
  TBD_DIR,
  TBD_DOCS_DIR,
  DATA_SYNC_DIR,
  FORK_DIR,
  CACHE_GUIDELINES_PATHS,
  CACHE_REFERENCE_PATHS,
  CACHE_SHORTCUT_PATHS,
  CACHE_TEMPLATE_PATHS,
} from '../../lib/paths.js';
import type { ForkEntry } from '../../file/fork-manifest.js';
import { detectDuplicateYamlKeys } from '../../utils/yaml-utils.js';
import {
  getClaudePaths,
  getAgentsMdPath,
  getAgentSkillPaths,
  CLAUDE_SKILL_REL,
  AGENTS_MD_REL,
  AGENTS_SKILL_REL,
  CODEX_HOOKS_REL,
  ANTIGRAVITY_HOOKS_REL,
  GEMINI_SETTINGS_REL,
  AGENT_INTEGRATION_FORMAT,
  TIER_AGENTS_DISPLAY,
  type TierAgentPlatform,
} from '../../lib/integration-paths.js';
import { inspectAntigravityHooksSurface, inspectGeminiHooksSurface } from '../lib/harness-hooks.js';
import { validateIssueId, extractUlidFromInternalId, formatDisplayId } from '../../lib/ids.js';
import {
  findShadowedTbdBinDir,
  isDirOnPath,
  npmGlobalBinDir,
  readNpmGlobalPrefix,
} from '../../lib/npm-global-bin.js';
import { isAgentId } from '../../lib/agent-identity.js';
import { KNOWN_STATE_TYPES, CONVENTIONAL_STATE_NAMES } from '../../integrations/linear/mapping.js';
import { findHierarchyProblems } from '../../lib/issue-hierarchy.js';
import { findDependencyCycles } from '../../lib/issue-dependency-graph.js';
import { decisionState } from '../../lib/issue-review.js';
import type { IdMapping } from '../../file/id-mapping.js';
import { duplicateExternalLinks, readLink } from '../../integrations/core/link-store.js';
import { integrationsInert } from '../../integrations/core/registry.js';
import { integrationStatus } from '../../integrations/core/status.js';
import { git } from '../../file/git.js';
import {
  checkGitVersion,
  MIN_GIT_VERSION,
  getCurrentBranch,
  checkWorktreeHealth,
  checkLocalBranchHealth,
  checkRemoteBranchHealth,
  checkSyncConsistency,
  repairWorktree,
  migrateDataToWorktree,
  initWorktree,
  countRemoteIssues,
  rescueUnrelatedHistory,
  type RemoteBranchHealth,
} from '../../file/git.js';
import {
  CommonDirLayoutError,
  isLayoutUpgradeable,
  isLikelyInCheckoutGitSandbox,
  readEffectiveFormat,
  readCommonDirLayout,
  recoverCommonDirLayoutFormat,
  validateCommonDirLayout,
  withSharedDataSyncLock,
  writeCommonDirLayout,
} from '../../file/common-dir-layout.js';
import {
  isCompatibleFormat,
  isFormatCompatibleWithSupported,
  versionReadsFormat,
} from '../../lib/tbd-format.js';
import { type DiagnosticResult, renderDiagnostics } from '../lib/diagnostics.js';
import { VERSION } from '../lib/version.js';
import { now } from '../../utils/time-utils.js';
import {
  ManagedArtifactTargetError,
  assertSafeManagedArtifactTarget,
  extractManagedBlock,
  inspectManagedArtifact,
  locateManagedBlock,
  type ManagedArtifactInspection,
} from '../lib/managed-artifact.js';
import {
  buildSkillPayload,
  CODEX_BEGIN_MARKER,
  CODEX_END_MARKER,
  getCodexTbdSection,
  getCodexTbdSectionPreservingGrants,
  inspectCodexHooksSurface,
  inspectTierAgentSurface,
  TIER_AGENT_SURFACE_ID,
  type TierAgentFileState,
} from './setup.js';
import {
  POLICY_BLOCK_VERSION,
  POLICY_NAMES,
  checkPolicyValue,
  diffPolicyStatuses,
  displayPolicyValue,
  inertPolicyCombinations,
  isKnownPolicy,
  parsePolicyBlock,
  readEffectiveGrants,
  readWorkingTreeGrants,
  type DefaultBranchRef,
  type EffectiveGrants,
  type PolicyStatus,
  type WorkingTreeGrants,
} from '../../lib/policy-grants.js';
import { hasCurrentPolicyBlockProse } from '../../lib/policy-block-prose.js';
import { TBD_INSTALL_COMMAND, tbdUpgradeAdvice } from '../../lib/install-advice.js';
import {
  listLockSidecars,
  lockOwnerIsDefinitelyDead,
  type LockSidecar,
  withLockfile,
} from '../../utils/lockfile.js';

/**
 * Diagnose the one dropped top-level key that proves integration config loss.
 * Other absent keys may be unrelated edits and must not be mislabeled as integrations.
 */
export function droppedIntegrationConfigFinding(
  droppedKeys: readonly string[],
): DiagnosticResult | null {
  if (!droppedKeys.includes('integrations')) {
    return null;
  }

  return {
    name: 'Integrations',
    status: 'warn',
    message:
      '.tbd/config.yml is missing `integrations`, which is present in the committed ' +
      'version. A tbd older than f07 drops config it does not know when it rewrites the file.',
    suggestion:
      `Restore: git checkout .tbd/config.yml (then upgrade tbd: ${TBD_INSTALL_COMMAND}). ` +
      'If you removed it deliberately, commit the change.',
  };
}

/**
 * Build the best-effort public-ID formatter for dependency diagnostics.
 *
 * Formatting must never hide or blur the finding it names. A bead missing from the
 * mapping, or a mapping that could not be loaded (`null`, for example a conflicted
 * ids.yml), falls back to the internal ID, which stays distinct per bead and which
 * `tbd dep remove` accepts. Doctor reports the mapping problem in its own checks.
 */
export function dependencyIdFormatter(
  mapping: IdMapping | null,
  prefix: string,
): (issueId: string) => string {
  return (issueId) =>
    mapping?.ulidToShort.has(extractUlidFromInternalId(issueId))
      ? formatDisplayId(issueId, mapping, prefix)
      : issueId;
}

/**
 * Diagnose missing dependency targets and directed depends-on cycles.
 *
 * Orphans alone are a fixable warning. A cycle is an error because it makes the work
 * plan self-contradictory and can leave every participating open bead blocked. Cycle
 * repair remains manual because doctor cannot infer which dependency edge was
 * unintended, but orphans reported alongside a cycle keep their repair guidance.
 *
 * A target whose file is present but could not be read or parsed is a third case: the
 * issue is broken, not deleted, so its inbound edges are reported separately and are
 * never offered for repair, because removing them would lose an edge that the file's
 * own repair (`Issue validity`) is about to make whole again.
 */
export function dependencyFinding(
  issues: readonly Issue[],
  formatIssueId: (issueId: string) => string = (issueId) => issueId,
  invalidIssueFiles: readonly InvalidIssueFile[] = [],
): DiagnosticResult {
  const issueIds = new Set(issues.map((issue) => issue.id));
  const invalidIds = invalidIssueFileIds(invalidIssueFiles);
  const orphans: string[] = [];
  const blocked: string[] = [];
  const duplicateTargets: string[] = [];

  for (const issue of issues) {
    const target = issue.duplicate_of;
    if (
      issue.status === 'closed' &&
      issue.resolution === 'duplicate' &&
      target &&
      !issueIds.has(target)
    ) {
      const problem = invalidIds.has(target) ? 'target file present but invalid' : 'missing';
      duplicateTargets.push(
        `${formatIssueId(issue.id)} duplicates ${formatIssueId(target)} (${problem})`,
      );
    }
    for (const dependency of issue.dependencies) {
      if (issueIds.has(dependency.target)) {
        continue;
      }
      const edge = `${formatIssueId(issue.id)} -> ${formatIssueId(dependency.target)}`;
      if (invalidIds.has(dependency.target)) {
        blocked.push(`${edge} (target file present but invalid)`);
      } else {
        orphans.push(`${edge} (missing)`);
      }
    }
  }

  const blockedClause = blocked.length === 0 ? '' : `, ${blocked.length} into invalid file(s)`;
  const cycles = findDependencyCycles(issues);
  const duplicateSuggestion =
    'Restore each duplicate target, or reopen the duplicate to record a different outcome.';
  if (duplicateTargets.length > 0 && cycles.length === 0 && orphans.length === 0) {
    return {
      name: 'Dependencies',
      status: 'warn',
      message: `${duplicateTargets.length} unavailable duplicate target(s)${blockedClause}`,
      details: [...duplicateTargets, ...blocked],
      suggestion: duplicateSuggestion,
    };
  }
  if (cycles.length === 0 && orphans.length === 0 && blocked.length === 0) {
    return { name: 'Dependencies', status: 'ok' };
  }
  if (cycles.length === 0 && orphans.length === 0) {
    return {
      name: 'Dependencies',
      status: 'warn',
      message: `${blocked.length} reference(s) into invalid issue file(s)`,
      details: blocked,
      suggestion: 'Repair the files listed under Issue validity; these edges are kept until then.',
    };
  }
  if (cycles.length === 0) {
    return {
      name: 'Dependencies',
      status: 'warn',
      message: `${orphans.length} orphaned reference(s)${blockedClause}`,
      details: [...orphans, ...blocked, ...duplicateTargets],
      fixable: true,
      suggestion:
        duplicateTargets.length > 0
          ? `Run: tbd doctor --fix to repair orphaned references. ${duplicateSuggestion}`
          : 'Run: tbd doctor --fix',
    };
  }

  const cycleDetails = cycles.map(
    (cycle) => `depends-on cycle: ${cycle.map(formatIssueId).join(' -> ')}`,
  );
  // A closed duplicate waits on its canonical bead, so it can close a cycle too.
  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const throughDuplicate = cycles.some((cycle) =>
    cycle.some((id) => issueById.get(id)?.resolution === 'duplicate'),
  );
  const cycleSuggestion =
    'Break each cycle with: tbd dep remove <issue> <depends-on>.' +
    (throughDuplicate
      ? ' A bead closed as a duplicate waits on the bead it duplicates; reopen it or close it --as canceled.'
      : '');
  if (orphans.length === 0) {
    return {
      name: 'Dependencies',
      status: 'error',
      message: `${cycles.length} directed cycle(s)${blockedClause}`,
      details: [...cycleDetails, ...blocked, ...duplicateTargets],
      suggestion:
        duplicateTargets.length > 0 ? `${cycleSuggestion} ${duplicateSuggestion}` : cycleSuggestion,
    };
  }
  return {
    name: 'Dependencies',
    status: 'error',
    message: `${cycles.length} directed cycle(s) and ${orphans.length} orphaned reference(s)${blockedClause}`,
    details: [...cycleDetails, ...orphans, ...blocked, ...duplicateTargets],
    fixable: true,
    suggestion:
      `${cycleSuggestion} Run: tbd doctor --fix to repair the orphaned reference(s).` +
      (duplicateTargets.length > 0 ? ` ${duplicateSuggestion}` : ''),
  };
}

function managedArtifactFinding(
  name: string,
  path: string,
  surface: 'portable' | 'agents-md' | 'claude' | 'codex',
  inspection: ManagedArtifactInspection,
): DiagnosticResult {
  const setupCommand = `tbd setup --auto --surfaces=${surface}`;
  switch (inspection.state) {
    case 'current':
      return { name, status: 'ok', message: 'current', path };
    case 'stale':
      return {
        name,
        status: 'warn',
        message: 'stale managed file',
        path,
        suggestion: `Run: ${setupCommand}`,
      };
    case 'missing':
      return {
        name,
        status: 'warn',
        message: 'missing',
        path,
        suggestion: `Run: ${setupCommand}`,
      };
    case 'user-owned':
      if (surface === 'agents-md' || surface === 'codex') {
        return {
          name,
          status: 'warn',
          message: 'user-owned file (tbd integration missing)',
          path,
          suggestion: `Run: ${setupCommand}`,
        };
      }
      return {
        name,
        status: 'warn',
        message: 'user-owned file (not managed by tbd)',
        path,
        suggestion: `Move the file, then run: ${setupCommand}`,
      };
    case 'too-new':
      return {
        name,
        status: 'error',
        message: `managed file uses newer integration format ${inspection.format} (supported: ${AGENT_INTEGRATION_FORMAT})`,
        path,
        suggestion: tbdUpgradeAdvice('Upgrade tbd to manage this file'),
      };
  }
}

const TIER_AGENTS_CHECK: Record<TierAgentPlatform, string> = {
  claude: 'Claude Code tier agents',
  codex: 'Codex tier agents',
};

/**
 * One finding for a platform's four generated tier definitions, or null when
 * none of them exist: leaving the surface out of `--surfaces` is how it is
 * turned off, so absence is not a finding. Otherwise the worst state wins: a
 * file written by a newer tbd is an error, a stale or missing one a warning,
 * and a user-owned file under a tbd name is the user's override, only counted.
 */
export function tierAgentsFinding(
  platform: TierAgentPlatform,
  files: readonly TierAgentFileState[],
): DiagnosticResult | null {
  const name = TIER_AGENTS_CHECK[platform];
  const path = TIER_AGENTS_DISPLAY[platform];
  const inState = (state: TierAgentFileState['inspection']['state']) =>
    files.filter((file) => file.inspection.state === state);

  const missing = inState('missing');
  if (missing.length === files.length) {
    return null;
  }
  const tooNew = inState('too-new');
  if (tooNew.length > 0) {
    return {
      name,
      status: 'error',
      message: `managed file uses newer integration format ${tooNew[0]?.inspection.format} (supported: ${AGENT_INTEGRATION_FORMAT})`,
      path,
      details: tooNew.map((file) => file.rel),
      suggestion: tbdUpgradeAdvice('Upgrade tbd to manage this file'),
    };
  }
  const stale = inState('stale');
  if (stale.length > 0 || missing.length > 0) {
    return {
      name,
      status: 'warn',
      message: stale.length > 0 ? 'stale managed file' : 'missing',
      path,
      details: [
        ...stale.map((file) => `stale: ${file.rel}`),
        ...missing.map((file) => `missing: ${file.rel}`),
      ],
      suggestion: `Run: tbd setup --auto --surfaces=${TIER_AGENT_SURFACE_ID[platform]}`,
    };
  }
  const kept = inState('user-owned').length;
  return {
    name,
    status: 'ok',
    message:
      kept > 0 ? `current (${kept} user-owned file${kept === 1 ? '' : 's'} kept)` : 'current',
    path,
  };
}

const POLICY_GRANTS_CHECK = 'Policy grants';
const POLICY_GUIDELINE_HINT = 'tbd guidelines agent-policy-grants';
const TBD_UPGRADE_SUGGESTION = tbdUpgradeAdvice('Upgrade tbd');

/** How findings name the ref effective grants are read from (`origin/main`, `main`, `HEAD`). */
function grantSourceLabel(source: DefaultBranchRef | null): string {
  if (!source) {
    return 'the default branch (nothing committed yet)';
  }
  switch (source.kind) {
    case 'remote-tracking':
      return source.ref.replace(/^refs\/remotes\//, '');
    case 'local':
      return source.branch;
    case 'head':
      return 'HEAD (no default branch found)';
    case 'unresolved':
      return 'an unresolved default branch';
    default: {
      const _exhaustive: never = source.kind;
      throw new Error(`Unhandled source kind: ${String(_exhaustive)}`);
    }
  }
}

/** What makes a working tree block effective: committing, and merging unless grants are read from HEAD. */
function effectiveOnce(source: DefaultBranchRef | null): string {
  if (source?.kind === 'unresolved') {
    return `the default branch is resolvable (${source.repair ?? "identify and fetch the remote's actual default branch, then run git remote set-head <remote> --auto"})`;
  }
  if (source?.kind === 'head') {
    return 'committed';
  }
  return `committed and merged to ${source?.branch ?? 'the default branch'}`;
}

function describeUnknownValue(status: PolicyStatus): string {
  const check =
    isKnownPolicy(status.name) && status.value !== null
      ? checkPolicyValue(status.name, status.value)
      : null;
  const reason = check && !check.ok ? `; ${check.reason}` : '';
  // Bounded like every other echo of a recorded value: the block is attacker-controlled
  // on an untrusted branch, and a value carrying an escape sequence would otherwise erase
  // the warning line that says the value is invalid.
  const value = displayPolicyValue(status.value ?? '');
  return `${status.name}: ${value} (treated as ${status.effective ?? 'unanswered'}${reason})`;
}

/**
 * Validate the policy block in AGENTS.md, as `tbd guidelines agent-policy-grants`
 * requires: a malformed or unknown-version block, unknown values for known
 * policies, a grant that cannot take effect without another one
 * (`pr-delivery: autonomous` without `github-editing: granted`), and a working
 * tree block that differs from the block committed on the default branch (the
 * one agents act on).
 *
 * A check group: no finding when neither the working tree nor the default branch
 * holds a block, so doctor output for projects without grants does not grow; one
 * ok line when the block is valid and matches the default branch.
 *
 * Unrecognized policy names get an ok-level note rather than a warning: setup and
 * `tbd policy` preserve them because a newer tbd may define them, so warning would
 * mark a project unhealthy for running an older release. The note still names
 * them so a misspelled policy is visible.
 *
 * Grants are consent for agents, so doctor only reports; nothing here or in
 * `--fix` changes the block.
 */
export function policyGrantFindings(
  effective: EffectiveGrants,
  workingTree: WorkingTreeGrants,
): DiagnosticResult[] {
  const name = POLICY_GRANTS_CHECK;
  const path = AGENTS_MD_REL;
  const working = workingTree.parse;
  switch (working.status) {
    case 'malformed':
      return [
        {
          name,
          status: 'error',
          message: 'malformed policy block (agents treat every policy as unanswered)',
          path,
          details: working.problems,
          suggestion: `Fix it by hand (see: ${POLICY_GUIDELINE_HINT}) or delete the block and record the grants again with tbd policy`,
        },
      ];
    case 'unknown-version':
      return [
        {
          name,
          status: 'error',
          message: `policy block version v=${displayPolicyValue(working.version)} is not supported (this tbd reads v=${POLICY_BLOCK_VERSION})`,
          path,
          suggestion: TBD_UPGRADE_SUGGESTION,
        },
      ];
    case 'ok':
    case 'missing':
      break;
    default: {
      const _exhaustive: never = working;
      throw new Error(`Unhandled parse status: ${JSON.stringify(_exhaustive)}`);
    }
  }

  const findings: DiagnosticResult[] = [];
  const staleWorkingProse = working.status === 'ok' && !hasCurrentPolicyBlockProse(working.text);
  if (staleWorkingProse) {
    findings.push({
      name,
      status: 'warn',
      message: 'policy block guidance is stale or missing',
      path,
      suggestion: 'Run: tbd policy refresh (preserves grants, notes, and the Recorded date)',
    });
  }
  if (effective.source?.kind === 'unresolved') {
    findings.push({
      name,
      status: 'warn',
      message: 'default branch could not be resolved; every policy is treated as unanswered',
      path,
      suggestion:
        effective.source.repair ??
        "identify and fetch the remote's actual default branch, then run git remote set-head <remote> --auto",
    });
  }
  const unknownValues = workingTree.policies.filter((status) => status.known && !status.valid);
  if (unknownValues.length > 0) {
    findings.push({
      name,
      status: 'warn',
      message:
        unknownValues.length === 1
          ? 'unknown value for 1 policy'
          : `unknown values for ${unknownValues.length} policies`,
      path,
      details: unknownValues.map(describeUnknownValue),
      suggestion: `Record a valid value: tbd policy set <policy> <value> (see: ${POLICY_GUIDELINE_HINT})`,
    });
  }
  const inert = inertPolicyCombinations(workingTree.policies);
  if (inert.length > 0) {
    findings.push({
      name,
      status: 'warn',
      message:
        inert.length === 1
          ? '1 grant cannot take effect as recorded'
          : `${inert.length} grants cannot take effect as recorded`,
      path,
      details: inert,
      suggestion: `Grant the policy it depends on, or revoke the grant (see: ${POLICY_GUIDELINE_HINT})`,
    });
  }

  const source = grantSourceLabel(effective.source);
  const committed = effective.parse;
  switch (committed.status) {
    case 'malformed':
      findings.push({
        name,
        status: 'warn',
        message: `malformed policy block on ${source} (agents treat every policy as unanswered)`,
        path,
        details: committed.problems,
        suggestion: `A fixed block takes effect once ${effectiveOnce(effective.source)} (see: ${POLICY_GUIDELINE_HINT})`,
      });
      break;
    case 'unknown-version':
      findings.push({
        name,
        status: 'warn',
        message: `policy block version v=${displayPolicyValue(committed.version)} on ${source} is not supported (this tbd reads v=${POLICY_BLOCK_VERSION})`,
        path,
        suggestion: TBD_UPGRADE_SUGGESTION,
      });
      break;
    case 'ok':
    case 'missing': {
      if (
        committed.status === 'ok' &&
        !staleWorkingProse &&
        !hasCurrentPolicyBlockProse(committed.text)
      ) {
        findings.push({
          name,
          status: 'warn',
          message: `policy block guidance on ${source} is stale or missing`,
          path,
          suggestion: `The refreshed guidance takes effect once ${effectiveOnce(effective.source)}; see: tbd policy refresh`,
        });
      }
      if (committed.status === 'missing' && working.status === 'missing') {
        return findings;
      }
      const differences = diffPolicyStatuses(effective.policies, workingTree.policies);
      if (differences.length > 0) {
        findings.push({
          name,
          status: 'warn',
          message: `working tree block differs from ${source} in ${
            differences.length === 1 ? '1 policy' : `${differences.length} policies`
          }`,
          path,
          // A working-tree value is attacker-controlled text on a checked-out
          // branch; bound it here, where this detail line is built, so it cannot
          // clear the terminal above the warnings.
          details: differences.map((difference) => {
            const from =
              difference.from === null ? 'unanswered' : displayPolicyValue(difference.from);
            const to = difference.to === null ? 'unanswered' : displayPolicyValue(difference.to);
            return `${difference.name}: ${from} -> ${to}`;
          }),
          suggestion: `These grants take effect once ${effectiveOnce(effective.source)}; see: tbd policy show`,
        });
      }
      break;
    }
    default: {
      const _exhaustive: never = committed;
      throw new Error(`Unhandled parse status: ${JSON.stringify(_exhaustive)}`);
    }
  }

  if (findings.length === 0) {
    const answered = workingTree.policies.filter((status) => status.known && status.answered);
    findings.push({
      name,
      status: 'ok',
      message: `${answered.length} of ${POLICY_NAMES.length} policies answered, matching ${source}`,
      path,
    });
  }

  const unrecognized = workingTree.policies
    .filter((status) => !status.known)
    .map((status) => status.name);
  if (unrecognized.length > 0) {
    const [noun, pronoun] = unrecognized.length === 1 ? ['policy', 'it'] : ['policies', 'them'];
    findings.push({
      name,
      status: 'ok',
      message: `unrecognized ${noun} kept: ${unrecognized.join(', ')} (a newer tbd may define ${pronoun}; otherwise check the spelling)`,
      path,
    });
  }
  return findings;
}

/**
 * Map npm's global prefix to an "npm global bin" diagnostic.
 *
 * tbd gives `npm install -g` (TBD_INSTALL_COMMAND) as its install and upgrade instruction in
 * the skill, in doctor suggestions, and in the incompatible-format error. When npm's
 * global bin directory is not on PATH that command still exits 0 and the `tbd` binary
 * still does not resolve, which reads to an agent as "tbd is broken" rather than
 * "PATH is wrong". Warn rather than error: nothing about the repository is unhealthy,
 * and a tbd installed by other means keeps working.
 *
 * A null prefix means npm is unavailable, so there is no global install location to
 * misconfigure. The session launcher handles a missing package runner separately.
 */
export function classifyNpmGlobalBin(
  prefix: string | null,
  pathValue: string | undefined,
  platform: NodeJS.Platform,
  activeBinDir?: string,
  activeRealPath?: string,
  prefixRealPath?: string,
): DiagnosticResult {
  if (prefix === null) {
    return { name: 'npm global bin', status: 'ok', message: 'npm not available' };
  }

  const binDir = npmGlobalBinDir(prefix, platform);
  if (!isDirOnPath(binDir, pathValue, platform)) {
    return {
      name: 'npm global bin',
      status: 'warn',
      message: 'not on PATH',
      path: binDir,
      suggestion:
        'Installing tbd with `npm install -g` will succeed but leave tbd unresolvable. ' +
        `Add ${binDir} to PATH, or point npm at a directory already on it: ` +
        'npm config set prefix <dir>',
    };
  }

  const shadowedDir = findShadowedTbdBinDir({
    npmPrefix: prefix,
    npmPrefixRealPath: prefixRealPath,
    npmBinDir: binDir,
    activeBinDir,
    activeRealPath,
    pathValue,
    platform,
  });
  if (shadowedDir) {
    return {
      name: 'npm global bin',
      status: 'warn',
      message: `active tbd in ${shadowedDir} differs from npm global bin ${binDir}`,
      path: shadowedDir,
      suggestion:
        `Running \`npm install -g get-tbd\` writes to ${binDir}, which will not upgrade ` +
        `the shadowed tbd in ${shadowedDir}. Run \`which -a tbd\`, upgrade with matching ` +
        '`--prefix`, or remove the shadowed install so `tbd --version` reflects the upgrade.',
    };
  }

  return { name: 'npm global bin', status: 'ok', path: binDir };
}

/**
 * Whether the npm global bin finding belongs in the report.
 *
 * It describes the surrounding environment rather than repository health, so it is
 * listed only when there is something to act on. Named here rather than inlined at the
 * call site so the rule is assertable directly, instead of only through a golden capture
 * taken on a machine that happens to be healthy.
 */
export function shouldReportNpmGlobalBin(diagnostic: DiagnosticResult): boolean {
  return diagnostic.status !== 'ok';
}

/**
 * Map remote sync-branch health to a "Remote sync branch" diagnostic.
 *
 * Returns null when the remote branch does not exist (the caller then falls
 * through to local-branch / new-repo handling). Unrelated histories are a hard
 * ✗ finding routed to `tbd doctor --fix` (the rescue), NOT `tbd sync`; push
 * can never fast-forward and a plain merge refuses, so `tbd sync` cannot help.
 */
export function classifyRemoteSyncHealth(
  health: RemoteBranchHealth,
  remote: string,
  syncBranch: string,
): DiagnosticResult | null {
  if (!health.exists) {
    return null;
  }
  if (health.unrelated) {
    return {
      name: 'Remote sync branch',
      status: 'error',
      fixable: true,
      message: `${remote}/${syncBranch} histories are unrelated (no common ancestor); push cannot succeed`,
      suggestion: 'Run: tbd doctor --fix to reconcile the unrelated histories',
    };
  }
  if (health.diverged) {
    return {
      name: 'Remote sync branch',
      status: 'warn',
      message: `${remote}/${syncBranch} has diverged`,
      suggestion: 'Run: tbd sync to reconcile changes',
    };
  }
  return { name: 'Remote sync branch', status: 'ok', message: `${remote}/${syncBranch}` };
}

/**
 * The "Sync consistency" finding for a branch that is both ahead and behind.
 *
 * When the histories are unrelated, the remediation is the rescue
 * (`tbd doctor --fix`), NOT `tbd sync`; otherwise the unrelated-history error
 * (which says "run doctor --fix") and this warning (which would say "run sync")
 * point at each other in a loop with no terminating instruction. See #158.
 */
export function divergenceFinding(
  ahead: number,
  behind: number,
  unrelated: boolean,
): DiagnosticResult {
  if (unrelated) {
    return {
      name: 'Sync consistency',
      status: 'warn',
      message: `diverged (${ahead} ahead, ${behind} behind): unrelated histories`,
      suggestion: 'Run: tbd doctor --fix to reconcile the unrelated histories',
    };
  }
  return {
    name: 'Sync consistency',
    status: 'warn',
    message: `diverged (${ahead} ahead, ${behind} behind)`,
    suggestion: 'Run: tbd sync to reconcile',
  };
}

/**
 * Which lock sidecars this host may safely delete.
 *
 * The cleanup policy, kept here rather than in the lock module: the lock code
 * reports what is on disk, and what counts as safe to remove depends on why you
 * are asking. Two cases qualify. A record whose process this host can prove has
 * exited protects nothing. A sidecar with no readable record cannot name a live
 * process at all, so keeping it guards nothing either.
 *
 * Everything else is left alone, which is the important half: a record from
 * another host, or one naming a pid this user cannot signal, may describe a
 * legitimately running holder.
 */
export function clearableLockSidecars(sidecars: readonly LockSidecar[]): LockSidecar[] {
  return sidecars.filter(
    (sidecar) => sidecar.owner === null || lockOwnerIsDefinitelyDead(sidecar.owner),
  );
}

/**
 * Inputs for {@link buildLockWritabilityFinding}: the errno from the lock-write
 * probe plus the resolved shared-tbd paths used to phrase the finding and its
 * remediation.
 */
export interface LockWritabilityProbe {
  /** errno from the lock-lifecycle probe, or undefined when the lock path is writable. */
  code: string | undefined;
  sharedLockPath: string;
  sharedLocksDir: string;
  sharedTbdDir: string;
  gitCommonDir: string;
  projectRoot: string;
  /** Whether the workspace root itself is writable when an in-checkout `.git/` fails with EPERM. */
  workspaceWritable?: boolean;
  /** Process environment checked for sandboxed agent harness markers. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Build the "Shared lock writability" finding from a probe result.
 *
 * `code` is the errno from exercising a lock under the shared locks dir, or
 * undefined on success. EPERM/EACCES is a hard error: every write
 * command must acquire this lock, so an unwritable lock path breaks all writes
 * (the #164 Codex-sandbox case), and a lock tbd needs but cannot take is a
 * fatal condition, not a soft warning. Any other probe failure is reported as a
 * warning since it cannot be positively interpreted. Never `fixable`: tbd cannot
 * widen a sandbox or change filesystem permissions itself.
 */
export function buildLockWritabilityFinding(params: LockWritabilityProbe): DiagnosticResult {
  const { code, sharedLockPath, sharedLocksDir, sharedTbdDir, gitCommonDir, projectRoot } = params;

  if (!code) {
    return { name: 'Shared lock writability', status: 'ok', path: sharedLocksDir };
  }

  if (code === 'EPERM' || code === 'EACCES') {
    const outsideProject = isCommonDirOutsideProject(gitCommonDir, projectRoot);
    const inCheckoutSandbox = isLikelyInCheckoutGitSandbox(code, outsideProject, {
      workspaceWritable: params.workspaceWritable,
      env: params.env,
    });
    const details = [
      `Cannot create the shared data-sync lock (${code}): ${sharedLockPath}`,
      'Read-only commands work, but every write command (create, update, sync) needs',
      'this lock, so they will fail until the lock path is writable.',
    ];
    if (outsideProject) {
      details.push(
        `The checkout (${projectRoot}) is writable, but the shared tbd state under`,
        `${sharedTbdDir} lives in the Git common dir (${gitCommonDir}) outside it —`,
        'a common situation in agent sandboxes such as Codex worktrees.',
      );
    } else if (inCheckoutSandbox) {
      details.push(
        `The shared tbd state under ${sharedTbdDir} failed with EPERM while the workspace`,
        'is writable or an agent harness is active — one likely cause is an agent sandbox',
        'protecting .git/ (alongside filesystem permissions or ACLs).',
      );
    }
    const suggestion = outsideProject
      ? `Grant write access to ${sharedTbdDir} (in an agent sandbox such as Codex, add it ` +
        `to the writable roots), or re-run the write command with sandbox escalation.`
      : inCheckoutSandbox
        ? `Re-run bead write or sync commands with elevated/unsandboxed execution, allowlist ` +
          `${sharedTbdDir}, or check filesystem permissions/ACLs.`
        : `Ensure ${sharedTbdDir} is writable by this user (check filesystem permissions).`;
    return {
      name: 'Shared lock writability',
      status: 'error',
      message: `lock path not writable (${code})`,
      path: sharedLockPath,
      details,
      suggestion,
    };
  }

  return {
    name: 'Shared lock writability',
    status: 'warn',
    message: `unable to verify (${code})`,
    path: sharedLocksDir,
  };
}
import { formatHeading } from '../lib/output.js';
import {
  renderRepositorySection,
  renderConfigSection,
  renderStatisticsSection,
} from '../lib/sections.js';

const CONFIG_DIR = TBD_DIR;

interface DoctorOptions {
  fix?: boolean;
  maxHistory?: string;
}

/**
 * Ids of issue files that exist but could not be read or parsed.
 *
 * A file doctor cannot parse is not a deleted issue: the id it declares is still
 * taken by a file on disk, so edges pointing at it must survive until the file is
 * repaired. Every issue is written to `<id>.md` (`getIssuePath`), so the file name
 * carries the id even when the contents do not. The synthetic `issues/` entry, which
 * reports a directory read failure, names no issue and is skipped here; callers that
 * write fail loudly on it instead.
 */
function invalidIssueFileIds(invalidIssueFiles: readonly InvalidIssueFile[]): Set<string> {
  const ids = new Set<string>();
  for (const { file } of invalidIssueFiles) {
    if (file.endsWith('.md')) {
      ids.add(file.slice(0, -'.md'.length));
    }
  }
  return ids;
}

/** The more serious of two diagnostic statuses. */
function worseStatus(
  first: DiagnosticResult['status'],
  second: DiagnosticResult['status'],
): DiagnosticResult['status'] {
  const rank = { ok: 0, warn: 1, error: 2 };
  return rank[first] >= rank[second] ? first : second;
}

/** What one `doctor --fix` pass over the dependency edges actually did. */
interface OrphanRepairOutcome {
  /** `source -> target` for every edge removed from a file that was rewritten. */
  removed: string[];
  /** Edges kept because no single `<id>.md` owns the issue holding them. */
  unrepairable: string[];
  /** Per-file write failures; earlier writes in the same pass still landed. */
  failed: { id: string; message: string }[];
  /** The store as it stands after the pass, for the checks that run later. */
  issues: Issue[];
  /**
   * The invalid files of that same listing. It travels with `issues` because the two
   * are only meaningful together: every other reload in `run()` replaces both, and a
   * mixed pair would let `Issue validity` and the dependency finding describe two
   * different moments of the store.
   */
  invalidIssueFiles: InvalidIssueFile[];
}

/** Repair from the latest locked state, retaining any readable shared format fence. */
export async function repairDoctorCommonDirLayout(tbdRoot: string): Promise<{
  config: Config;
  layout: CommonDirLayout | null;
  changed: boolean;
}> {
  return withSharedDataSyncLock(tbdRoot, async () => {
    const { config, migrated } = await readConfigWithMigration(tbdRoot);
    const sharedPaths = await resolveSharedTbdPaths(tbdRoot);
    let layout: CommonDirLayout | null;
    let changed = false;
    try {
      layout = await readCommonDirLayout(sharedPaths.sharedLayoutPath);
    } catch {
      // Strict validation can fail solely because storage, timestamps, or another
      // field is damaged. Recover the fence independently before replacing them.
      const format = recoverCommonDirLayoutFormat(
        await readFile(sharedPaths.sharedLayoutPath, 'utf-8'),
      );
      const repairFormat = isFormatCompatibleWithSupported(config.tbd_format, format)
        ? format
        : config.tbd_format;
      layout = await writeCommonDirLayout(sharedPaths, { ...config, tbd_format: repairFormat });
      changed = true;
    }
    if (!layout) {
      return { config, layout, changed };
    }
    // Also rejects a future marker installed by a writer that won the lock first.
    // Upgradeable layouts must go through the full config + layout migration.
    if (!isLayoutUpgradeable(layout, config)) {
      validateCommonDirLayout(layout, config);
    }
    if (migrated || isLayoutUpgradeable(layout, config)) {
      const { config: migratedConfig } = await prepareDataSyncContext(tbdRoot);
      return {
        config: migratedConfig,
        layout: await readCommonDirLayout(sharedPaths.sharedLayoutPath),
        changed: true,
      };
    }
    return { config, layout, changed };
  });
}

class DoctorHandler extends BaseCommand {
  private dataSyncDir = '';
  private cwd = '';
  private config: Config | null = null;
  private skillDocInputs: Promise<{ complete: boolean; unavailable: Set<string> }> | undefined;
  private issues: Issue[] = [];
  private invalidIssueFiles: InvalidIssueFile[] = [];

  async run(options: DoctorOptions): Promise<void> {
    const tbdRoot = await requireInit();

    this.cwd = tbdRoot;
    this.dataSyncDir = (await resolveSharedTbdPaths(tbdRoot)).sharedDataSyncDir;

    // Load config
    try {
      this.config = await readConfig(this.cwd);
    } catch {
      // Config may be invalid - will be caught by health checks
    }

    // A misplaced-data repair may need to create the hidden worktree and then copy
    // the legacy graph into it. Do that before loading diagnostics, under one writer
    // epoch, so a live viewer can never accept the empty initialized worktree between
    // those two steps. Preserve the finding for its normal output position below.
    const earlyDataLocationResult = options.fix
      ? await this.safeCheck('Data location', () => this.checkDataLocation(true))
      : null;

    // Load issues
    try {
      this.invalidIssueFiles = [];
      this.issues = await listIssues(this.dataSyncDir, {
        warnOnInvalid: false,
        onInvalidIssue: (invalidIssue) => this.invalidIssueFiles.push(invalidIssue),
      });
    } catch {
      // May fail if no issues yet
    }

    // Gather status info
    const statusInfo = await this.gatherStatusInfo();

    // Gather stats info (async to check remote when local is empty)
    const statsInfo = await this.gatherStatsInfo();

    // Run health checks (core system checks). Each check runs under safeCheck so
    // a single unexpected failure produces an error finding instead of aborting
    // the whole report; doctor must list every issue it can find. (issue #164)
    const healthChecks: DiagnosticResult[] = [];

    // Check 1: Git version
    healthChecks.push(await this.safeCheck('Git version', () => this.checkGitVersion()));

    // npm's global bin directory is reachable, so the install and upgrade
    // instruction tbd gives elsewhere can actually take effect. This is an
    // advisory about the surrounding environment rather than repository health,
    // so it is reported only when actionable: a healthy machine adds no line,
    // which also keeps doctor's output stable across environments.
    const npmGlobalBin = await this.safeCheck('npm global bin', () => this.checkNpmGlobalBin());
    if (shouldReportNpmGlobalBin(npmGlobalBin)) {
      healthChecks.push(npmGlobalBin);
    }

    // Check 2: Config directory and file
    healthChecks.push(await this.safeCheck('Config file', () => this.checkConfig()));
    healthChecks.push(
      await this.safeCheck('Launcher fallback', () => this.checkLauncherFallbackVersion()),
    );

    // Check 3: Issues directory
    healthChecks.push(await this.safeCheck('Issues directory', () => this.checkIssuesDirectory()));

    // Check 4: Orphaned dependencies and directed cycles
    healthChecks.push(
      await this.safeCheck('Dependencies', () =>
        this.checkDependencies(this.issues, this.invalidIssueFiles, options.fix),
      ),
      await this.safeCheck('Actor axis', async () => this.checkAgentShapedAssignees(this.issues)),
      await this.safeCheck('Decision approvals', async () =>
        this.checkDecisionApprovals(this.issues),
      ),
      await this.safeCheck('State resolution', () => Promise.resolve(this.checkStateResolution())),
    );

    // Check 5: Duplicate IDs
    healthChecks.push(
      await this.safeCheck('Unique IDs', async () => this.checkDuplicateIds(this.issues)),
    );

    // Check 5a: Parent hierarchy cycles. A cycle makes every ancestor walk
    // non-terminating, so it is worth reporting even in stores written before
    // the write-path guard existed.
    healthChecks.push(
      await this.safeCheck('Issue hierarchy', () =>
        Promise.resolve(this.checkHierarchy(this.issues)),
      ),
    );

    // Check 5b: Merge conflict markers in ids.yml
    healthChecks.push(
      await this.safeCheck('ID mapping conflicts', () => this.checkIdMappingConflicts(options.fix)),
    );

    // Check 5c: External integrations. Skipped entirely when none is enabled, so
    // doctor stays green and offline for repositories that never use them.
    healthChecks.push(await this.safeCheck('Integrations', () => this.checkIntegrations()));

    // Check 6: Duplicate mapping keys in ids.yml
    healthChecks.push(
      await this.safeCheck('ID mapping keys', () => this.checkIdMappingDuplicates(options.fix)),
    );

    // Check 7: Orphaned temp files
    healthChecks.push(await this.safeCheck('Temp files', () => this.checkTempFiles(options.fix)));

    // Check 8: Issue validity
    healthChecks.push(
      await this.safeCheck('Issue validity', async () =>
        this.checkIssueValidity(this.issues, this.invalidIssueFiles),
      ),
    );

    // Check 9: Worktree health (with fix support)
    // Run BEFORE ID mapping check; worktree repair and data migration can
    // overwrite ids.yml, so mappings must be verified after migration.
    healthChecks.push(await this.safeCheck('Worktree', () => this.checkWorktree(options.fix)));

    // Check 9b: Common-dir layout metadata against config (with fix support)
    healthChecks.push(
      await this.safeCheck('Common-dir layout', () => this.checkCommonDirLayout(options.fix)),
    );

    // Check 9c: Shared data-sync lock is writable by this process
    healthChecks.push(
      await this.safeCheck('Shared lock writability', () => this.checkSharedLockWritability()),
    );
    healthChecks.push(
      await this.safeCheck('Abandoned lock records', () =>
        this.checkAbandonedLockRecords(options.fix),
      ),
    );

    // Check 10: Data location (issues in wrong path, with fix support)
    const dataLocationResult =
      earlyDataLocationResult ??
      (await this.safeCheck('Data location', () => this.checkDataLocation(false)));
    healthChecks.push(dataLocationResult);

    // If data was migrated, reload issues and refresh dataSyncDir so
    // subsequent checks (especially ID mappings) see the current state.
    if (dataLocationResult.status === 'ok' && dataLocationResult.message?.includes('migrated')) {
      this.dataSyncDir = (await resolveSharedTbdPaths(this.cwd)).sharedDataSyncDir;
      try {
        this.invalidIssueFiles = [];
        this.issues = await listIssues(this.dataSyncDir, {
          warnOnInvalid: false,
          onInvalidIssue: (invalidIssue) => this.invalidIssueFiles.push(invalidIssue),
        });
      } catch {
        // Will be caught by other health checks
      }
    }

    // Check 8b: Missing ID mappings (issues without short IDs)
    // Runs AFTER worktree/migration checks to ensure ids.yml is in its final location.
    const parsedMaxHistory = options.maxHistory ? parseInt(options.maxHistory, 10) : 50;
    const maxHistory =
      Number.isNaN(parsedMaxHistory) || parsedMaxHistory < 0 ? 50 : parsedMaxHistory;
    healthChecks.push(
      await this.safeCheck('ID mapping coverage', () =>
        this.checkMissingMappings(options.fix, maxHistory),
      ),
    );

    // Check 11: Local sync branch health
    healthChecks.push(await this.safeCheck('Local sync branch', () => this.checkLocalSyncBranch()));

    // Check 12: Remote sync branch health
    healthChecks.push(
      await this.safeCheck('Remote sync branch', () => this.checkRemoteSyncBranch(options.fix)),
    );

    // Check 13: Local has data but remote empty (ai-trade-arena bug detection)
    healthChecks.push(await this.safeCheck('Sync status', () => this.checkLocalVsRemoteData()));

    // Check 14: Multi-user/clone scenario detection
    healthChecks.push(await this.safeCheck('Clone status', () => this.checkCloneScenarios()));

    // Check 15: Sync consistency (worktree matches local, ahead/behind counts)
    healthChecks.push(await this.safeCheck('Sync consistency', () => this.checkSyncConsistency()));

    // Check 16: Forked docs (manifest ↔ base snapshots ↔ fork dir consistency).
    // A check *group*: contributes zero lines when nothing is forked and no
    // fork dir exists (doctor output for non-fork users must not grow), one ✓
    // line when all forks are healthy, and one ⚠ line per issue category
    // otherwise. Unexpected throws degrade to one error finding (safeCheck
    // semantics, adapted for a multi-result check).
    try {
      healthChecks.push(...(await this.checkForkedDocs(options.fix)));
    } catch (error) {
      healthChecks.push({
        name: 'Forked docs',
        status: 'error',
        message: `check could not complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }

    // Run integration checks (optional IDE/agent integrations)
    const integrationChecks: DiagnosticResult[] = [];

    // Integration 1: Portable Agent Skill (.agents/skills, primary)
    integrationChecks.push(
      await this.safeCheck('Portable Agent Skill', () => this.checkPortableSkill()),
    );

    // Integration 2: Claude Code skill mirror
    integrationChecks.push(
      await this.safeCheck('Claude Code skill', () => this.checkClaudeSkill()),
    );

    // Integration 2b: Claude Code tier agent definitions. A check group: no
    // line when the project has none (see tierAgentsFinding).
    integrationChecks.push(...(await this.checkTierAgents('claude')));

    // Integration 3: Codex AGENTS.md (also used by Cursor since v1.6)
    integrationChecks.push(await this.safeCheck('AGENTS.md', () => this.checkCodexAgents()));

    // Integration 3b: the policy block inside AGENTS.md. A check group: no line
    // when no block is recorded, so doctor output for projects without grants
    // does not grow. Unexpected throws degrade to one error finding.
    try {
      integrationChecks.push(...(await this.checkPolicyGrants()));
    } catch (error) {
      integrationChecks.push({
        name: POLICY_GRANTS_CHECK,
        status: 'error',
        message: `check could not complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }

    // Integration 4: Codex hooks
    integrationChecks.push(await this.safeCheck('Codex hooks', () => this.checkCodexHooks()));

    // Integration 4b: Codex tier agent definitions, a check group like 2b.
    integrationChecks.push(...(await this.checkTierAgents('codex')));

    // Integration 5: Antigravity hooks (default surface)
    integrationChecks.push(
      await this.safeCheck('Antigravity hooks', () => this.checkAntigravityHooks()),
    );

    // Integration 5b: Gemini CLI (opt-in surface; reported only when present)
    try {
      integrationChecks.push(...(await this.checkGeminiHooks()));
    } catch (error) {
      integrationChecks.push({
        name: 'Gemini CLI',
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
        path: GEMINI_SETTINGS_REL,
      });
    }

    // Combine for overall status
    const allChecks = [...healthChecks, ...integrationChecks];
    const allOk = allChecks.every((c) => c.status === 'ok');
    const hasErrors = allChecks.some((c) => c.status === 'error');
    const hasFixable = allChecks.some((c) => c.fixable && c.status !== 'ok');

    this.output.data(
      { statusInfo, statsInfo, healthChecks, integrationChecks, healthy: allOk },
      () => {
        const colors = this.output.getColors();

        // REPOSITORY section (shared with status command)
        renderRepositorySection(
          {
            version: VERSION,
            workingDirectory: this.cwd,
            initialized: true, // doctor requires init
            gitRepository: !!statusInfo.gitBranch,
            gitBranch: statusInfo.gitBranch,
            gitVersion: null, // Git version is shown in health checks
            gitVersionSupported: true,
          },
          colors,
          { showHeading: true },
        );

        // CONFIG section (shared with status command)
        if (this.config) {
          renderConfigSection(
            {
              syncBranch: this.config.sync.branch,
              remote: this.config.sync.remote,
              displayPrefix: this.config.display.id_prefix,
            },
            colors,
          );
        }

        // STATISTICS section (shared with stats command)
        renderStatisticsSection(statsInfo, colors);

        // INTEGRATIONS section
        console.log('');
        console.log(colors.bold(formatHeading('Integrations')));
        renderDiagnostics(integrationChecks, colors);

        // HEALTH CHECKS section (doctor-only)
        console.log('');
        console.log(colors.bold(formatHeading('Health Checks')));
        renderDiagnostics(healthChecks, colors);

        // Final summary
        console.log('');
        if (allOk) {
          this.output.success('Repository is healthy');
        } else if (hasFixable && !options.fix) {
          this.output.warn('Issues found. Run with --fix to repair.');
        } else {
          this.output.warn('Issues found that may require manual intervention.');
        }
      },
    );

    // Exit code. ⚠ (warn-level) findings are recoverable state and stay at exit 0
    // so existing tooling that runs `tbd doctor` on a clean-but-incomplete repo
    // doesn't break. ✗ (error-level) findings (invalid config, future-format
    // layout, corrupted data, future-format on-disk markers) are hard problems
    // that scripts and CI deserve to learn about via a non-zero exit.
    // See: docs/tbd-format-versioning.md (internal contributor guide).
    if (hasErrors) {
      process.exitCode = EXIT_OPERATIONAL_ERROR;
    }
  }

  private async gatherStatusInfo(): Promise<{
    gitBranch: string | null;
    worktreeHealthy: boolean;
  }> {
    let gitBranch: string | null = null;
    try {
      gitBranch = await getCurrentBranch(this.cwd);
    } catch {
      // Not in a git repo or no commits
    }

    const worktreeHealth = await checkWorktreeHealth(this.cwd);

    return {
      gitBranch,
      worktreeHealthy: worktreeHealth.valid,
    };
  }

  private async gatherStatsInfo(): Promise<{
    total: number;
    ready: number;
    inProgress: number;
    blocked: number;
    open: number;
    remoteTotal: number | null;
  }> {
    // Count by status
    const byStatus: Record<IssueStatusType, number> = {
      open: 0,
      in_progress: 0,
      blocked: 0,
      deferred: 0,
      closed: 0,
    };

    // Build set of blocked issue IDs
    const blockedIds = new Set<string>();
    for (const issue of this.issues) {
      for (const dep of issue.dependencies) {
        if (dep.type === 'blocks') {
          const blockedIssue = this.issues.find((i) => i.id === dep.target);
          if (blockedIssue && blockedIssue.status !== 'closed') {
            blockedIds.add(dep.target);
          }
        }
      }
    }

    // Count ready issues (open and not blocked)
    let readyCount = 0;

    for (const issue of this.issues) {
      byStatus[issue.status]++;
      if (issue.status === 'open' && !blockedIds.has(issue.id)) {
        readyCount++;
      }
    }

    // Check remote issue count when local is empty
    // This helps users on fresh clones understand that data exists
    let remoteTotal: number | null = null;
    if (this.issues.length === 0 && this.config) {
      const remote = this.config.sync.remote ?? 'origin';
      const syncBranch = this.config.sync.branch ?? 'tbd-sync';
      remoteTotal = await countRemoteIssues(remote, syncBranch, this.cwd);
    }

    return {
      total: this.issues.length,
      ready: readyCount,
      inProgress: byStatus.in_progress,
      blocked: blockedIds.size,
      open: byStatus.open,
      remoteTotal,
    };
  }

  private async checkGitVersion(): Promise<DiagnosticResult> {
    try {
      const { version, supported } = await checkGitVersion();
      const versionStr = `${version.major}.${version.minor}.${version.patch}`;

      if (supported) {
        return {
          name: 'Git version',
          status: 'ok',
          message: versionStr,
        };
      }

      return {
        name: 'Git version',
        status: 'error',
        message: `${versionStr} (requires ${MIN_GIT_VERSION}+)`,
        suggestion: 'Upgrade Git: https://git-scm.com/downloads',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('git') || msg.includes('not found') || msg.includes('ENOENT')) {
        return {
          name: 'Git version',
          status: 'error',
          message: 'Git not found',
          suggestion: 'Install Git: https://git-scm.com/downloads',
        };
      }
      return {
        name: 'Git version',
        status: 'warn',
        message: `Unable to check: ${msg}`,
      };
    }
  }

  private async checkNpmGlobalBin(): Promise<DiagnosticResult> {
    const argv1 = process.argv[1];
    const activeBinDir = argv1 ? dirname(argv1) : undefined;
    let activeRealPath: string | undefined;
    if (argv1) {
      try {
        activeRealPath = await realpath(argv1);
      } catch {
        activeRealPath = undefined;
      }
    }
    const prefix = await readNpmGlobalPrefix();
    let prefixRealPath: string | undefined;
    if (prefix) {
      try {
        prefixRealPath = await realpath(prefix);
      } catch {
        prefixRealPath = undefined;
      }
    }
    return classifyNpmGlobalBin(
      prefix,
      process.env.PATH,
      process.platform,
      activeBinDir,
      activeRealPath,
      prefixRealPath,
    );
  }

  private async checkConfig(): Promise<DiagnosticResult> {
    const configPath = join(CONFIG_DIR, 'config.yml');
    try {
      await access(join(this.cwd, configPath));
      await readConfig(this.cwd);
      return { name: 'Config file', status: 'ok', path: configPath };
    } catch (error) {
      const msg = (error as Error).message;
      if (msg.includes('ENOENT')) {
        return {
          name: 'Config file',
          status: 'error',
          message: 'not found',
          path: configPath,
          suggestion: 'Run: tbd init',
        };
      }
      if (error instanceof IncompatibleFormatError) {
        return {
          name: 'Config file',
          status: 'error',
          message: `requires newer tbd (found ${error.foundFormat}, supported ${error.supportedFormat})`,
          path: configPath,
          suggestion: tbdUpgradeAdvice('Upgrade', error.requiredVersion),
        };
      }
      return {
        name: 'Config file',
        status: 'error',
        message: 'Invalid config file',
        path: configPath,
      };
    }
  }

  /**
   * The launcher's registry fallback must be able to read this repository.
   *
   * `.claude/scripts/tbd-session.sh` prefers a local tbd, and when that local CLI cannot
   * read the repository's `tbd_format` it installs the exact `tbd_fallback_version` from
   * config instead. A format bump does not refresh that pin — only `tbd setup` does — so
   * after an upgrade the pin can name a version that predates the new format. The
   * fallback then deterministically installs a CLI that refuses the repository, which is
   * the one job the fallback exists to prevent.
   *
   * Fails closed rather than silently, so this is a warning with an exact remedy, not an
   * error.
   */
  private async checkLauncherFallbackVersion(): Promise<DiagnosticResult> {
    const name = 'Launcher fallback';
    let config;
    try {
      config = await readConfig(this.cwd);
    } catch {
      // checkConfig already reports an unreadable config; do not double-report.
      return { name, status: 'ok' };
    }

    const pinned = config.tbd_fallback_version;
    if (!pinned) {
      // Absent is handled by the launcher itself, which stops with a repair instruction
      // rather than installing anything.
      return { name, status: 'ok' };
    }

    const { sharedLayoutPath } = await resolveSharedTbdPaths(this.cwd);
    let format: string;
    try {
      format = await readEffectiveFormat(sharedLayoutPath, config);
    } catch (error) {
      if (error instanceof CommonDirLayoutError) {
        // The layout check below diagnoses or repairs this. The pin cannot be judged yet.
        return { name, status: 'ok', message: 'skipped (invalid common-dir layout)' };
      }
      throw error;
    }
    if (!versionReadsFormat(pinned, format)) {
      return {
        name,
        status: 'warn',
        message: `tbd_fallback_version ${pinned} cannot read format ${format}`,
        suggestion: 'Run: tbd setup --auto',
      };
    }
    return { name, status: 'ok' };
  }

  private async checkIssuesDirectory(): Promise<DiagnosticResult> {
    const issuesPath = join(CONFIG_DIR, 'issues');
    try {
      await access(join(this.dataSyncDir, 'issues'));
      return { name: 'Issues directory', status: 'ok', path: issuesPath };
    } catch {
      // No issues directory is normal for a fresh/empty repo
      return {
        name: 'Issues directory',
        status: 'ok',
        message: 'empty (no issues yet)',
        path: issuesPath,
      };
    }
  }

  /**
   * Beads whose `assignee` looks like an agent rather than a person.
   *
   * `tbd start` used to claim by writing the agent name into `assignee`, which is the
   * slot reserved for whoever is accountable. Those beads are still out there, and left
   * alone they publish an agent identity into a shared tracker as the responsible human
   * — the outcome the actor axis exists to prevent. Reported rather than rewritten,
   * because a name that merely looks agent-shaped might be a person's handle.
   */
  /**
   * How each Linear state type will resolve, without touching the network.
   *
   * Offline on purpose: `tbd doctor` is what you run when a sync is misbehaving, and a
   * diagnostic that needs the API cannot help when the API is the problem. What is
   * knowable offline is the *plan* — which types have a configured name, which will
   * fall back to Linear's conventional one, and which will be decided by the team
   * having exactly one state of that type. Whether each actually binds is a fact about
   * the team and is verified by `tbd integration setup` when provisioning is enabled,
   * or by the next integration sync.
   */
  private checkStateResolution(): DiagnosticResult {
    const linear = this.config?.integrations?.linear;
    const stateMap = (linear?.identity?.state_map ?? linear?.state_map) as
      | Record<string, string>
      | undefined;
    if (!linear?.enabled) {
      return { name: 'State resolution', status: 'ok', message: 'no tracker enabled' };
    }

    const details = KNOWN_STATE_TYPES.filter((stateType) => stateType !== 'triage').map(
      (stateType) => {
        const configured = stateMap?.[stateType];
        if (configured) {
          return `${stateType}: "${configured}" (configured)`;
        }
        const conventional = CONVENTIONAL_STATE_NAMES[stateType];
        return conventional
          ? `${stateType}: "${conventional}" (conventional), else the only state of that type`
          : `${stateType}: the only state of that type`;
      },
    );

    return {
      name: 'State resolution',
      status: 'ok',
      message: stateMap ? `${Object.keys(stateMap).length} configured` : 'conventional names',
      details,
    };
  }

  private async checkAgentShapedAssignees(issues: Issue[]): Promise<DiagnosticResult> {
    const { loadIdMapping } = await import('../../file/id-mapping.js');
    const mapping = await loadIdMapping(this.dataSyncDir);
    const prefix = this.config?.display.id_prefix ?? '';
    const suspects: string[] = [];
    for (const issue of issues) {
      const assignee = issue.assignee?.trim();
      if (!assignee || issue.delegate) {
        continue;
      }
      // Two shapes tbd itself produces: a minted agent id, and the derived
      // `<harness>@<host>` fallback an agent claims under when it cannot name itself.
      const looksLikeAgent = isAgentId(assignee) || assignee.includes('@');
      if (looksLikeAgent) {
        suspects.push(`${formatDisplayId(issue.id, mapping, prefix)}: ${assignee}`);
      }
    }

    if (suspects.length === 0) {
      return { name: 'Actor axis', status: 'ok' };
    }
    return {
      name: 'Actor axis',
      status: 'warn',
      message: `${suspects.length} bead(s) name an agent as assignee`,
      details: suspects
        .slice(0, 5)
        .concat(suspects.length > 5 ? [`, and ${suspects.length - 5} more`] : []),
      suggestion:
        'assignee is who is accountable; an acting agent belongs in delegate. Move with: tbd update <id> --delegate <agent> --assignee ""',
    };
  }

  /**
   * Report decisions in a released state (pending review, or closed as completed) whose
   * approval does not match their answer. The read path already keeps their dependents
   * blocked; this names them, since nothing else says why that work is not ready. A
   * tracker pull, a merge, a retype, or a hand edit can produce one.
   */
  private async checkDecisionApprovals(issues: Issue[]): Promise<DiagnosticResult> {
    const unapproved = issues.filter((issue) => decisionState(issue) === 'unapproved');
    if (unapproved.length === 0) {
      return { name: 'Decision approvals', status: 'ok' };
    }
    const { loadIdMapping } = await import('../../file/id-mapping.js');
    const mapping = await loadIdMapping(this.dataSyncDir);
    const prefix = this.config?.display.id_prefix ?? '';
    const details = unapproved.map(
      (issue) =>
        `${formatDisplayId(issue.id, mapping, prefix)}: ${issue.status === 'closed' ? 'closed' : 'pending review'}, ` +
        (issue.answer?.trim() ? 'answer not approved' : 'no answer'),
    );
    return {
      name: 'Decision approvals',
      status: 'warn',
      message: `${unapproved.length} decision(s) look released, but their dependents stay blocked`,
      details: details
        .slice(0, 5)
        .concat(details.length > 5 ? [`, and ${details.length - 5} more`] : []),
      suggestion:
        'Approve the answer with tbd decide <id> --answer "…" (after tbd reopen for a closed one), or close a decision nobody needs with tbd close <id> --as canceled',
    };
  }

  private async checkDependencies(
    issues: Issue[],
    invalidIssueFiles: readonly InvalidIssueFile[],
    fix?: boolean,
  ): Promise<DiagnosticResult> {
    const { loadIdMapping } = await import('../../file/id-mapping.js');
    // Public IDs are presentation only: an unloadable mapping, which the ID mapping
    // checks report, must not turn a graph finding into "check could not complete".
    const mapping = await loadIdMapping(this.dataSyncDir).catch(() => null);
    const prefix = this.config?.display.id_prefix ?? 'tbd';
    const formatIssueId = dependencyIdFormatter(mapping, prefix);
    // Both arguments come from one listing: which targets exist and which files are
    // unreadable are the same question asked of the same moment.
    const describe = (
      current: readonly Issue[],
      currentInvalid: readonly InvalidIssueFile[],
    ): DiagnosticResult => dependencyFinding(current, formatIssueId, currentInvalid);

    const finding = describe(issues, invalidIssueFiles);
    // Only the orphaned references are repairable: a cycle stays a manual decision,
    // and an edge into a file that is present but invalid is kept by design.
    if (fix !== true || finding.fixable !== true) {
      return finding;
    }
    if (this.checkDryRun('Remove orphaned dependency references')) {
      return finding;
    }
    return this.repairOrphanedDependencies(finding, describe, formatIssueId);
  }

  /**
   * Remove dependency edges whose target issue no longer exists.
   *
   * The repair enters the store through the ordinary writer path
   * (`withDataSyncContext` with the shared lock), not the bare lock:
   * `prepareDataSyncContext` is the gate that refuses to write a store written by a
   * newer format and that fails closed on a corrupted worktree, and doctor must not
   * be the one command that rewrites issue files `tbd dep remove` would refuse to
   * touch. When the gate refuses, the repair is reported as still pending instead of
   * claimed: the worktree and config checks further down this same run repair those
   * states, and the next `tbd doctor --fix` removes the edges for real.
   *
   * What the repair did is folded into a finding taken again over the repaired store,
   * so anything the repair does not touch, a directed cycle above all, is still
   * reported with its own severity and guidance.
   */
  private async repairOrphanedDependencies(
    finding: DiagnosticResult,
    describe: (
      issues: readonly Issue[],
      invalidIssueFiles: readonly InvalidIssueFile[],
    ) => DiagnosticResult,
    formatIssueId: (issueId: string) => string,
  ): Promise<DiagnosticResult> {
    let gateOpen = false;
    let repair: OrphanRepairOutcome;
    try {
      repair = await withDataSyncContext(this.cwd, { lock: true }, async (context) => {
        gateOpen = true;
        this.dataSyncDir = context.dataSyncDir;
        return this.removeOrphanedEdges(context.dataSyncDir, formatIssueId);
      });
    } catch (error) {
      if (gateOpen) {
        // A failure inside the repair itself: safeCheck reports it as an error.
        throw error;
      }
      return {
        ...finding,
        message: `${finding.message ?? 'dependency problems'}; repair skipped, the shared store is not ready for writes`,
        details: [
          ...(finding.details ?? []),
          error instanceof Error ? error.message : String(error),
        ],
        suggestion:
          'Resolve the worktree and config findings in this report, then rerun: tbd doctor --fix',
      };
    }

    // Hand the later checks the listing the repair actually decided from, both halves
    // of it: `Issue validity` must report the files this pass saw, not the ones the
    // pre-lock snapshot saw.
    this.issues = repair.issues;
    this.invalidIssueFiles = repair.invalidIssueFiles;
    const failures = repair.failed.map(
      (failure) => `${formatIssueId(failure.id)}: ${failure.message}`,
    );
    const removedCount = repair.removed.length;
    let status: DiagnosticResult['status'] = 'ok';
    let message = removedCount === 0 ? 'already fixed by another tbd command' : '';
    let suggestion: string | undefined;
    if (repair.failed.length > 0) {
      // Each write is atomic and independent, so the writes that landed stay landed:
      // name them and the ones that did not, rather than reporting a bare error.
      status = 'error';
      message = `removed ${removedCount} orphaned reference(s), ${repair.failed.length} issue file(s) could not be written`;
      suggestion = 'Resolve the write failures above, then rerun: tbd doctor --fix';
    } else if (repair.unrepairable.length > 0) {
      status = 'warn';
      message = `removed ${removedCount} orphaned reference(s), kept ${repair.unrepairable.length}`;
      suggestion =
        'Repair the files reported under Issue validity and Unique IDs, then rerun: tbd doctor --fix';
    } else if (removedCount > 0) {
      message = `removed ${removedCount} orphaned reference(s)`;
    }

    // Re-diagnose: an edge this repair could not remove, and every problem it never
    // owned, must still carry its own severity and guidance.
    const after = describe(repair.issues, repair.invalidIssueFiles);
    const combined: DiagnosticResult = {
      name: 'Dependencies',
      status: worseStatus(after.status, status),
      message: after.status === 'ok' ? message : `${after.message ?? ''}; ${message}`,
      details: [...(after.details ?? []), ...repair.removed, ...repair.unrepairable, ...failures],
    };
    if (after.fixable === true) {
      combined.fixable = true;
    }
    const combinedSuggestion = suggestion ?? after.suggestion;
    if (combinedSuggestion !== undefined) {
      combined.suggestion = combinedSuggestion;
    }
    if (combined.details?.length === 0) {
      delete combined.details;
    }
    return combined;
  }

  /**
   * Drop every dependency edge whose target is absent from the store, under the
   * shared writer lock.
   *
   * Liveness is decided by the files the store holds, not by the files that parse: a
   * target whose file is present but unreadable (conflict markers from a merge, a
   * file from a newer format) keeps its inbound edges until that file is repaired.
   * Only a file that lives in `<id>.md` is rewritten, because `writeIssue` addresses
   * files by id: a duplicate or misnamed file would otherwise have doctor write one
   * issue's file from another file's contents.
   */
  private async removeOrphanedEdges(
    dataSyncDir: string,
    formatIssueId: (issueId: string) => string,
  ): Promise<OrphanRepairOutcome> {
    // Re-read the complete graph inside the writer transaction. A create, delete, or
    // another doctor repair may have changed either end of an edge since the
    // diagnostic snapshot was loaded.
    const invalidIssueFiles: InvalidIssueFile[] = [];
    const current = await listIssues(dataSyncDir, {
      warnOnInvalid: false,
      onInvalidIssue: (invalidIssue) => invalidIssueFiles.push(invalidIssue),
    });
    const unreadableDir = invalidIssueFiles.find((invalid) => invalid.file === 'issues/');
    if (unreadableDir) {
      // listIssues answers an unreadable issues directory with an empty list, which
      // would read here as "every edge is orphaned", then as "already fixed".
      throw new Error(`cannot read the issues directory: ${unreadableDir.reason}`);
    }

    const parsedIds = new Set(current.map((issue) => issue.id));
    const liveIds = new Set([...parsedIds, ...invalidIssueFileIds(invalidIssueFiles)]);
    const fileCountById = new Map<string, number>();
    for (const issue of current) {
      fileCountById.set(issue.id, (fileCountById.get(issue.id) ?? 0) + 1);
    }

    const droppedEdges = (issue: Issue): string[] =>
      issue.dependencies
        .filter((dep) => !liveIds.has(dep.target))
        .map((dep) => `${formatIssueId(issue.id)} -> ${formatIssueId(dep.target)}`);

    // `validateFileName` keeps only the issues stored in their own `<id>.md`, and the
    // id must be claimed by exactly one file. Sorted so the mutation order is a
    // documented key rather than readdir order.
    const writable = (
      await listIssues(dataSyncDir, { warnOnInvalid: false, validateFileName: true })
    ).sort((a, b) => a.id.localeCompare(b.id));
    const candidates = writable
      .filter((issue) => fileCountById.get(issue.id) === 1 && droppedEdges(issue).length > 0)
      .map((issue) => ({ internalId: issue.id, issue: { ...issue } }));
    const droppedByCandidate = new Map(
      candidates.map((candidate) => [candidate.internalId, droppedEdges(candidate.issue)]),
    );
    const attempted = new Set(candidates.map((candidate) => candidate.internalId));

    const unrepairable = new Set<string>();
    for (const issue of current) {
      if (attempted.has(issue.id)) {
        continue;
      }
      for (const edge of droppedEdges(issue)) {
        unrepairable.add(
          `${edge} (kept: ${formatIssueId(issue.id)} is not stored in a single issue file)`,
        );
      }
    }

    const outcome = await applyDependencyWrites(
      dataSyncDir,
      candidates,
      (internalId) => internalId,
      (issue) => {
        const retained = issue.dependencies.filter((dep) => liveIds.has(dep.target));
        if (retained.length === issue.dependencies.length) {
          return 'unchanged';
        }
        issue.dependencies = retained;
        issue.version += 1;
        issue.updated_at = now();
        return 'changed';
      },
    );

    const changed = new Set(outcome.changed);
    const repairedById = new Map(
      candidates
        .filter((candidate) => changed.has(candidate.internalId))
        .map((candidate) => [candidate.internalId, candidate.issue]),
    );
    return {
      removed: outcome.changed.flatMap((internalId) => droppedByCandidate.get(internalId) ?? []),
      unrepairable: [...unrepairable],
      failed: outcome.failed,
      issues: current.map((issue) => repairedById.get(issue.id) ?? issue),
      invalidIssueFiles,
    };
  }

  /**
   * Report `parent_id` cycles and over-deep chains.
   *
   * The write path now refuses to create either, but a store written by an
   * older CLI can still contain one, and a cycle hangs every ancestor walk.
   */
  private checkHierarchy(issues: Issue[]): DiagnosticResult {
    const problems = findHierarchyProblems(issues);
    if (problems.length === 0) {
      return { name: 'Issue hierarchy', status: 'ok' };
    }

    return {
      name: 'Issue hierarchy',
      status: 'error',
      message: `${problems.length} issue(s) with a parent cycle or excessive depth`,
      details: problems.map(
        ({ issueId, problem }) =>
          `${issueId}: ${problem.kind === 'cycle' ? 'parent cycle' : `nested ${problem.depth} levels`}`,
      ),
      suggestion: 'Clear the parent with: tbd update <id> --parent ""',
    };
  }

  /**
   * Report integration readiness.
   *
   * Returns `ok` and makes no network call when no integration is enabled, so
   * `doctor` stays green and offline for repositories that never use one.
   */
  private async checkIntegrations(): Promise<DiagnosticResult> {
    if (!this.config || integrationsInert(this.config)) {
      // The config-loss tripwire, strongest signal first: config that is committed
      // but missing locally was dropped, not deleted on purpose. A pre-f07 tbd
      // rewriting config.yml does this silently (three times during the pilot).
      const dropped = await droppedConfigKeys(this.cwd);
      const droppedFinding = droppedIntegrationConfigFinding(dropped);
      if (droppedFinding) {
        return droppedFinding;
      }

      // Weaker but independent: links with no configured integration.
      const linkedCount = this.issues.filter((issue) => {
        const extensions = issue.extensions;
        return extensions && ('linear' in extensions || 'github' in extensions);
      }).length;
      if (linkedCount > 0) {
        return {
          name: 'Integrations',
          status: 'warn',
          message:
            `${linkedCount} bead(s) carry external tracker links but no integration is ` +
            'configured. If the integrations block was stripped from .tbd/config.yml ' +
            '(an older tbd rewriting config does this), restore it from git history.',
        };
      }
      return { name: 'Integrations', status: 'ok', message: 'none enabled' };
    }

    // Offline: doctor should not depend on a reachable third-party API.
    const status = await integrationStatus({ config: this.config, repoRoot: this.cwd });
    const problems: string[] = [];

    const { loadIdMapping } = await import('../../file/id-mapping.js');
    const { listLinkRecords } = await import('../../integrations/core/bridge-state.js');
    const mapping = await loadIdMapping(this.dataSyncDir);
    const displayPrefix = this.config.display.id_prefix;
    for (const provider of ['linear', 'github'] as const) {
      const linkRecords = await listLinkRecords(this.dataSyncDir, provider);
      // The human identifier lives on the bridge record now; without it the
      // report would name a bare UUID.
      const keyByExternalId = new Map(
        linkRecords.map((record) => [record.external_id, record.external_key ?? null]),
      );

      // A bead claiming a link the bridge has no record of is the dangerous
      // half-write: the bead reads as mirrored, so nothing ever creates its item
      // again, while reconciliation cannot see the pair at all. Left alone the
      // tracker item is orphaned for good, and no later sync converges it.
      const recordedBeads = new Set(linkRecords.map((record) => record.bead_id));
      const unrecorded = this.issues
        .filter((issue) => readLink(issue, provider) !== undefined)
        .filter((issue) => !recordedBeads.has(issue.id));
      if (unrecorded.length > 0) {
        const named = unrecorded
          .slice(0, 5)
          .map((issue) => formatDisplayId(issue.id, mapping, displayPrefix))
          .join(', ');
        const more = unrecorded.length > 5 ? `, and ${unrecorded.length - 5} more` : '';
        problems.push(
          `${unrecorded.length} bead(s) carry a ${provider} link with no bridge record ` +
            `(${named}${more}). This is normal only until the next full \`tbd sync\`, which ` +
            `writes the tracker surface that \`--issues\` skips. If it survives one, the ` +
            `pair is half-written: re-link with \`tbd integration link\`, or clear it with ` +
            `\`tbd integration unlink\`.`,
        );
      }
      for (const duplicate of duplicateExternalLinks(this.issues, provider, keyByExternalId)) {
        const holders = duplicate.beadIds
          .map((id) => formatDisplayId(id, mapping, displayPrefix))
          .sort();
        problems.push(
          `${provider} ${duplicate.externalKey ?? duplicate.externalId} is linked by multiple ` +
            `beads: ${holders.join(', ')}. Unlink until exactly one remains.`,
        );
      }
    }

    if (status.envFile.state === 'error') {
      problems.push(`${status.envFile.label}: ${status.envFile.detail}`);
    }
    for (const provider of status.providers) {
      for (const finding of provider.findings) {
        if (finding.state === 'error') {
          problems.push(`${provider.provider} ${finding.label}: ${finding.detail}`);
        }
      }
    }

    if (problems.length === 0) {
      const enabled = status.providers.filter((p) => p.enabled).map((p) => p.provider);
      return { name: 'Integrations', status: 'ok', message: enabled.join(', ') };
    }

    return {
      name: 'Integrations',
      status: 'error',
      message: `${problems.length} integration problem(s)`,
      details: problems,
      suggestion: 'Run: tbd integration status',
    };
  }

  private checkDuplicateIds(issues: Issue[]): DiagnosticResult {
    const seen = new Set<string>();
    const duplicates: string[] = [];

    for (const issue of issues) {
      if (seen.has(issue.id)) {
        duplicates.push(issue.id);
      }
      seen.add(issue.id);
    }

    if (duplicates.length === 0) {
      return { name: 'Unique IDs', status: 'ok' };
    }

    return {
      name: 'Unique IDs',
      status: 'error',
      message: `${duplicates.length} duplicate ID(s)`,
      details: duplicates.map((id) => `${id} (duplicate)`),
      suggestion: 'Manually remove duplicate issue files',
    };
  }

  /**
   * Check 5b: Merge conflict markers in ids.yml.
   *
   * After a failed git merge during sync, ids.yml may retain unresolved
   * conflict markers (<<<<<<< / ======= / >>>>>>>). This blocks all tbd
   * commands since YAML parsing throws MergeConflictError.
   *
   * For ids.yml, both sides are simple key-value pairs that are append-only,
   * so the resolution is trivial: keep all entries from both sides.
   *
   * With --fix, extracts both sides, merges them, and re-saves.
   */
  private async checkIdMappingConflicts(fix?: boolean): Promise<DiagnosticResult> {
    const mappingPath = join(this.dataSyncDir, 'mappings', 'ids.yml');
    let content: string;

    try {
      content = await readFile(mappingPath, 'utf-8');
    } catch {
      return { name: 'ID mapping conflicts', status: 'ok' };
    }

    const { hasMergeConflictMarkers } = await import('../../utils/yaml-utils.js');
    if (!hasMergeConflictMarkers(content)) {
      return { name: 'ID mapping conflicts', status: 'ok' };
    }

    if (fix && !this.checkDryRun('Resolve merge conflicts in ids.yml')) {
      try {
        const { replaceRecoveredIdMapping, resolveIdMappingConflicts } =
          await import('../../file/id-mapping.js');
        const resolved = await withSharedDataSyncLock(this.cwd, async () => {
          // Re-read inside the writer transaction: a create or sync may have changed
          // the mapping after the diagnostic read but before this fix acquired the lock.
          const current = await readFile(mappingPath, 'utf-8');
          const next = resolveIdMappingConflicts(current);
          await replaceRecoveredIdMapping(this.dataSyncDir, next);
          return next;
        });
        return {
          name: 'ID mapping conflicts',
          status: 'ok',
          message: `resolved merge conflicts (${resolved.shortToUlid.size} entries)`,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        return {
          name: 'ID mapping conflicts',
          status: 'error',
          message: `failed to resolve conflicts: ${msg}`,
        };
      }
    }

    return {
      name: 'ID mapping conflicts',
      status: 'error',
      message: 'ids.yml contains unresolved merge conflict markers',
      fixable: true,
      suggestion: 'Run: tbd doctor --fix to auto-resolve',
    };
  }

  /**
   * Check for duplicate keys in the ID mapping file (ids.yml).
   *
   * After a git merge conflict resolution that keeps entries from both sides,
   * ids.yml can end up with duplicate YAML keys. The yaml parser throws
   * "Map keys must be unique" which breaks tbd commands.
   *
   * With --fix, re-saves the file to eliminate duplicates.
   */
  private async checkIdMappingDuplicates(fix?: boolean): Promise<DiagnosticResult> {
    const mappingPath = join(this.dataSyncDir, 'mappings', 'ids.yml');
    let content: string;

    try {
      content = await readFile(mappingPath, 'utf-8');
    } catch {
      // File doesn't exist; normal for repos with no issues yet
      return { name: 'ID mapping keys', status: 'ok' };
    }

    const duplicates = detectDuplicateYamlKeys(content);

    if (duplicates.length === 0) {
      return { name: 'ID mapping keys', status: 'ok' };
    }

    if (fix && !this.checkDryRun('Fix duplicate ID mapping keys')) {
      // Load and re-save to deduplicate (Map + saveIdMapping naturally dedupes)
      try {
        const { loadIdMapping, saveIdMapping } = await import('../../file/id-mapping.js');
        const fixedCount = await withSharedDataSyncLock(this.cwd, async () => {
          const current = await readFile(mappingPath, 'utf-8');
          const currentDuplicates = detectDuplicateYamlKeys(current);
          if (currentDuplicates.length === 0) {
            return 0;
          }
          const mapping = await loadIdMapping(this.dataSyncDir);
          await saveIdMapping(this.dataSyncDir, mapping);
          return currentDuplicates.length;
        });
        return {
          name: 'ID mapping keys',
          status: 'ok',
          message:
            fixedCount === 0
              ? 'already fixed by another tbd command'
              : `fixed ${fixedCount} duplicate key(s)`,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        return {
          name: 'ID mapping keys',
          status: 'error',
          message: `failed to fix duplicates: ${msg}`,
        };
      }
    }

    return {
      name: 'ID mapping keys',
      status: 'warn',
      message: `${duplicates.length} duplicate key(s) in ids.yml`,
      details: duplicates.map((k) => `"${k}" appears multiple times`),
      fixable: true,
      suggestion: 'Run: tbd doctor --fix to deduplicate',
    };
  }

  private async checkTempFiles(fix?: boolean): Promise<DiagnosticResult> {
    const issuesDir = join(this.dataSyncDir, 'issues');
    // Display the actual scanned path, not a stale `.tbd/issues` that
    // doesn't exist in current installs.
    const issuesPath = join(DATA_SYNC_DIR, 'issues');
    let tempFiles: string[] = [];

    try {
      const files = await readdir(issuesDir);
      // Catch both plain `.tmp` and `atomically`'s leftover
      // `<name>.md.tmp-NNNN` intermediates.
      tempFiles = files.filter((f) => f.endsWith('.tmp') || /\.tmp-\d+$/.test(f));
    } catch {
      // Directory doesn't exist - no temp files
      return { name: 'Temp files', status: 'ok', path: issuesPath };
    }

    if (tempFiles.length === 0) {
      return { name: 'Temp files', status: 'ok', path: issuesPath };
    }

    if (fix && !this.checkDryRun('Clean temp files')) {
      const cleaned = await withSharedDataSyncLock(this.cwd, async () => {
        // Re-list under the transaction rather than unlinking a stale diagnostic list.
        const currentFiles = await readdir(issuesDir).catch(() => []);
        const currentTemps = currentFiles.filter(
          (file) => file.endsWith('.tmp') || /\.tmp-\d+$/.test(file),
        );
        let count = 0;
        for (const file of currentTemps) {
          try {
            await unlink(join(issuesDir, file));
            count += 1;
          } catch {
            // A concurrently removed orphan is already repaired.
          }
        }
        return count;
      });
      return {
        name: 'Temp files',
        status: 'ok',
        message: `Cleaned ${cleaned} temp file(s)`,
        path: issuesPath,
      };
    }

    return {
      name: 'Temp files',
      status: 'warn',
      message: `${tempFiles.length} orphaned temp file(s)`,
      path: issuesPath,
      details: tempFiles,
      fixable: true,
      suggestion: 'Run: tbd doctor --fix',
    };
  }

  private checkIssueValidity(
    issues: Issue[],
    invalidIssueFiles: InvalidIssueFile[],
  ): DiagnosticResult {
    const invalid: { id: string; reason: string }[] = [];

    for (const invalidIssueFile of invalidIssueFiles) {
      invalid.push({ id: invalidIssueFile.file, reason: invalidIssueFile.reason });
    }

    for (const issue of issues) {
      const issueId = issue.id ?? 'unknown';
      // Check required fields
      if (!issue.id) {
        invalid.push({ id: issueId, reason: 'missing required field: id' });
        continue;
      }
      if (!issue.title) {
        invalid.push({ id: issueId, reason: 'missing required field: title' });
        continue;
      }
      if (!issue.status) {
        invalid.push({ id: issueId, reason: 'missing required field: status' });
        continue;
      }
      if (!issue.kind) {
        invalid.push({ id: issueId, reason: 'missing required field: kind' });
        continue;
      }
      // Check ID format
      if (!validateIssueId(issue.id)) {
        invalid.push({ id: issueId, reason: 'invalid ID format' });
        continue;
      }
      // Check priority range
      if (issue.priority < 0 || issue.priority > 4) {
        invalid.push({ id: issueId, reason: `invalid priority ${issue.priority} (must be 0-4)` });
      }
    }

    if (invalid.length === 0) {
      return { name: 'Issue validity', status: 'ok' };
    }

    return {
      name: 'Issue validity',
      status: 'error',
      message: `${invalid.length} invalid issue file(s)`,
      path: join(CONFIG_DIR, 'issues'),
      details: invalid.map((i) => `${i.id}: ${i.reason}`),
      suggestion: 'Manually fix or delete invalid issue files',
    };
  }

  /**
   * Check for issues that have no short ID mapping in ids.yml.
   *
   * This can happen when a git merge brings in issue files (e.g., from
   * a feature branch with outbox issues) without the corresponding
   * ids.yml entries. Without a mapping, any command that tries to
   * display the issue ID will crash.
   *
   * With --fix, creates missing mappings automatically.
   */
  private async checkMissingMappings(fix?: boolean, maxHistory = 50): Promise<DiagnosticResult> {
    if (this.issues.length === 0) {
      return { name: 'ID mapping coverage', status: 'ok' };
    }

    const { loadIdMapping, saveIdMapping, reconcileMappings } =
      await import('../../file/id-mapping.js');
    const mapping = await loadIdMapping(this.dataSyncDir);

    // Find issues missing from the mapping
    const missingIds: string[] = [];
    for (const issue of this.issues) {
      const ulid = extractUlidFromInternalId(issue.id);
      if (!mapping.ulidToShort.has(ulid)) {
        missingIds.push(issue.id);
      }
    }

    if (missingIds.length === 0) {
      return { name: 'ID mapping coverage', status: 'ok' };
    }

    if (fix && !this.checkDryRun('Create missing ID mappings')) {
      return withSharedDataSyncLock(this.cwd, async () => {
        // Re-read both sides after acquiring the lock. Otherwise a concurrent create
        // can land between diagnosis and save and have its new mapping overwritten.
        const currentIssues = await listIssues(this.dataSyncDir);
        const mapping = await loadIdMapping(this.dataSyncDir);
        const missingIds = currentIssues
          .map((issue) => issue.id)
          .filter((id) => !mapping.ulidToShort.has(extractUlidFromInternalId(id)));
        if (missingIds.length === 0) {
          return {
            name: 'ID mapping coverage',
            status: 'ok',
            message: 'already fixed by another tbd command',
          };
        }

        // Try to recover original short IDs from git history before generating new
        // ones. Since mappings are append-only, merging all capped versions is safe.
        const { parseIdMappingFromYaml, mergeIdMappings } =
          await import('../../file/id-mapping.js');
        let historicalMapping: Awaited<ReturnType<typeof loadIdMapping>> | undefined;
        try {
          const config = await import('../../file/config.js').then((m) => m.readConfig(this.cwd));
          const syncBranch = config.sync.branch;
          const logArgs = ['log', '--format=%H'];
          if (maxHistory > 0) {
            logArgs.push(`-${maxHistory}`);
          }
          logArgs.push(syncBranch, '--', `${DATA_SYNC_DIR}/mappings/ids.yml`);
          const commitLog = await git(...logArgs);
          const commitHashes = commitLog.trim().split('\n').filter(Boolean);
          for (const commitHash of commitHashes) {
            try {
              const idsContent = await git(
                'show',
                `${commitHash}:${DATA_SYNC_DIR}/mappings/ids.yml`,
              );
              if (idsContent) {
                const versionMapping = parseIdMappingFromYaml(idsContent);
                historicalMapping = historicalMapping
                  ? mergeIdMappings(historicalMapping, versionMapping)
                  : versionMapping;
              }
            } catch {
              // Individual commit may be unreachable; skip.
            }
          }
        } catch {
          // Git history is optional; generate fresh IDs when it is unavailable.
        }

        const historicalCount = historicalMapping?.shortToUlid.size ?? 0;
        const result = reconcileMappings(missingIds, mapping, historicalMapping);
        await saveIdMapping(this.dataSyncDir, mapping);

        const parts: string[] = [];
        if (result.recovered.length > 0) {
          parts.push(`recovered ${result.recovered.length} from git history`);
        }
        if (result.created.length > 0) {
          parts.push(`created ${result.created.length} new`);
        }
        const details: string[] = [
          `Scanned ${maxHistory > 0 ? `up to ${maxHistory}` : 'all'} git commits for ids.yml history`,
          `Found ${historicalCount} historical mapping(s) to use for recovery`,
          `${missingIds.length} issue(s) were missing short ID mappings`,
        ];
        if (result.recovered.length > 0) {
          details.push(
            `Recovered ${result.recovered.length} original short ID(s) from git history`,
          );
        }
        if (result.created.length > 0) {
          details.push(
            `Generated ${result.created.length} new short ID(s) (originals not found in history)`,
          );
        }
        return {
          name: 'ID mapping coverage',
          status: 'ok',
          message: parts.join(', '),
          details,
        };
      });
    }

    return {
      name: 'ID mapping coverage',
      status: 'error',
      message: `${missingIds.length} issue(s) without short ID mapping`,
      details: missingIds.map((id) => `${id} (no short ID)`),
      fixable: true,
      suggestion: 'Run: tbd doctor --fix to create missing mappings',
    };
  }

  private async checkPortableSkill(): Promise<DiagnosticResult> {
    const { portable } = getAgentSkillPaths(this.cwd);
    return this.checkGeneratedSkill('Portable Agent Skill', portable, AGENTS_SKILL_REL, 'portable');
  }

  private async checkClaudeSkill(): Promise<DiagnosticResult> {
    const claudePaths = getClaudePaths(this.cwd);
    return this.checkGeneratedSkill(
      'Claude Code skill',
      claudePaths.skill,
      CLAUDE_SKILL_REL,
      'claude',
    );
  }

  private async checkGeneratedSkill(
    name: string,
    skillPath: string,
    displayPath: string,
    surface: 'portable' | 'claude',
  ): Promise<DiagnosticResult> {
    const expectedContent = await buildSkillPayload(true, true, surface);
    const inspection = await inspectManagedArtifact({
      path: skillPath,
      expectedContent,
      ownershipMarker: '<!-- DO NOT EDIT: Generated by tbd setup',
      supportedFormat: AGENT_INTEGRATION_FORMAT,
    });
    // A clone/worktree may have committed skills but no ignored docs cache.
    // Comparing its shortened directory would claim drift without the inputs
    // needed to establish it. Keep diagnostics read-only, including config.
    if (inspection.state === 'current' || inspection.state === 'stale') {
      const { complete, unavailable } = await (this.skillDocInputs ??= this.inspectSkillDocCache());
      if (!complete) {
        return {
          name,
          status: 'warn',
          message: 'freshness unknown: doc cache is incomplete',
          path: displayPath,
          suggestion: 'Run: tbd docs sync, then tbd doctor',
        };
      }
      if (inspection.state === 'stale' && unavailable.size > 0) {
        const content = (await readFile(skillPath, 'utf8')).replace(/\r\n/gu, '\n');
        const directory = locateManagedBlock(
          content,
          '<!-- BEGIN SHORTCUT DIRECTORY -->',
          '<!-- END SHORTCUT DIRECTORY -->',
        );
        if (directory) {
          const retained = withoutUnavailableDocRows(
            content.slice(directory.start, directory.end),
            unavailable,
          );
          const comparable =
            content.slice(0, directory.start) + retained + content.slice(directory.end);
          if (comparable === expectedContent) {
            return {
              name,
              status: 'warn',
              message: 'freshness unknown: configured skill docs are unavailable',
              path: displayPath,
              suggestion: 'Check with a tbd version that bundles the configured docs',
            };
          }
        }
      }
    }
    return managedArtifactFinding(name, displayPath, surface, inspection);
  }

  private async inspectSkillDocCache(): Promise<{ complete: boolean; unavailable: Set<string> }> {
    const unavailable = new Set<string>();
    if (!this.config) {
      return { complete: false, unavailable };
    }
    const { files, unbundled } = await resolveEffectiveDocs(
      this.cwd,
      this.config.docs_cache?.files,
    );
    const lookupPaths = [...CACHE_SHORTCUT_PATHS, ...CACHE_GUIDELINES_PATHS];
    const unbundledPaths = new Set(unbundled);
    for (const destination of [...Object.keys(files), ...unbundled]) {
      const path = join(TBD_DOCS_DIR, destination);
      if (!destination.endsWith('.md') || !lookupPaths.includes(dirname(path))) {
        continue;
      }
      try {
        const cachedPath = join(this.cwd, path);
        if ((await stat(cachedPath)).isFile()) {
          await access(cachedPath, constants.R_OK);
          continue;
        }
      } catch {
        // The diagnostic below distinguishes a cold cache from an unavailable source.
      }
      if (!unbundledPaths.has(destination)) {
        return { complete: false, unavailable };
      }
      unavailable.add(basename(destination, '.md'));
    }
    return { complete: true, unavailable };
  }

  private async checkCodexHooks(): Promise<DiagnosticResult> {
    return managedArtifactFinding(
      'Codex hooks',
      CODEX_HOOKS_REL,
      'codex',
      await inspectCodexHooksSurface(this.cwd),
    );
  }

  private async checkAntigravityHooks(): Promise<DiagnosticResult> {
    const inspection = await inspectAntigravityHooksSurface(this.cwd);
    switch (inspection.state) {
      case 'current':
        return {
          name: 'Antigravity hooks',
          status: 'ok',
          message: 'current',
          path: ANTIGRAVITY_HOOKS_REL,
        };
      case 'missing':
        return {
          name: 'Antigravity hooks',
          status: 'warn',
          message: 'missing',
          path: ANTIGRAVITY_HOOKS_REL,
          suggestion: 'Run: tbd setup --auto --surfaces=antigravity',
        };
      case 'stale':
        return {
          name: 'Antigravity hooks',
          status: 'warn',
          message: inspection.message ?? 'outdated',
          path: ANTIGRAVITY_HOOKS_REL,
          suggestion: 'Run: tbd setup --auto --surfaces=antigravity',
        };
      case 'user-owned':
        return {
          name: 'Antigravity hooks',
          status: 'warn',
          message: inspection.message ?? 'user-owned configuration',
          path: ANTIGRAVITY_HOOKS_REL,
        };
      case 'too-new':
        return {
          name: 'Antigravity hooks',
          status: 'error',
          message: inspection.message ?? 'generated by a newer tbd',
          path: ANTIGRAVITY_HOOKS_REL,
          suggestion: 'Upgrade tbd to manage this surface',
        };
      case 'invalid':
        return {
          name: 'Antigravity hooks',
          status: 'error',
          message: inspection.message ?? 'invalid configuration',
          path: ANTIGRAVITY_HOOKS_REL,
          suggestion:
            'Repair .agents/hooks.json, then run: tbd setup --auto --surfaces=antigravity',
        };
    }
  }

  private async checkGeminiHooks(): Promise<DiagnosticResult[]> {
    const inspection = await inspectGeminiHooksSurface(this.cwd);
    if (inspection.state === 'missing') {
      // Opt-in surface: silent when not installed.
      return [];
    }
    if (inspection.state === 'current') {
      return [
        {
          name: 'Gemini CLI',
          status: 'ok',
          message: 'current',
          path: GEMINI_SETTINGS_REL,
        },
      ];
    }
    if (inspection.state === 'stale') {
      return [
        {
          name: 'Gemini CLI',
          status: 'warn',
          message: inspection.message ?? 'outdated',
          path: GEMINI_SETTINGS_REL,
          suggestion: 'Run: tbd setup --auto --surfaces=gemini',
        },
      ];
    }
    if (inspection.state === 'user-owned') {
      return [
        {
          name: 'Gemini CLI',
          status: 'warn',
          message: inspection.message ?? 'user-owned configuration',
          path: GEMINI_SETTINGS_REL,
        },
      ];
    }
    if (inspection.state === 'too-new') {
      return [
        {
          name: 'Gemini CLI',
          status: 'error',
          message: inspection.message ?? 'generated by a newer tbd',
          path: GEMINI_SETTINGS_REL,
          suggestion: 'Upgrade tbd to manage this surface',
        },
      ];
    }
    return [
      {
        name: 'Gemini CLI',
        status: 'error',
        message: inspection.message ?? 'invalid configuration',
        path: GEMINI_SETTINGS_REL,
        suggestion: 'Repair .gemini/settings.json, then run: tbd setup --auto --surfaces=gemini',
      },
    ];
  }

  /**
   * Zero or one finding for a platform's tier agent definitions; an unexpected
   * throw degrades to one error finding, as for the policy grants group.
   */
  private async checkTierAgents(platform: TierAgentPlatform): Promise<DiagnosticResult[]> {
    try {
      const finding = tierAgentsFinding(
        platform,
        // Doctor reports; it never updates, so the refusal must not say it would.
        await inspectTierAgentSurface(this.cwd, platform, { operation: 'check' }),
      );
      return finding ? [finding] : [];
    } catch (error) {
      return [
        {
          name: TIER_AGENTS_CHECK[platform],
          status: 'error',
          message: `check could not complete: ${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      ];
    }
  }

  private async checkCodexAgents(): Promise<DiagnosticResult> {
    const agentsPath = getAgentsMdPath(this.cwd);
    // Setup refuses to write through a link, so a linked AGENTS.md is a standing
    // failure of that surface. Reported here rather than left to look current,
    // which is what a reader of `AGENTS.md - current` used to be told.
    try {
      await assertSafeManagedArtifactTarget(agentsPath, {
        projectRoot: this.cwd,
        allowMissing: true,
        operation: 'check',
      });
    } catch (error) {
      if (!(error instanceof ManagedArtifactTargetError)) {
        throw error;
      }
      return {
        name: 'AGENTS.md',
        status: 'warn',
        message: `not a regular file in the project: ${error.reason}`,
        path: AGENTS_MD_REL,
        suggestion:
          'tbd setup cannot write through it. Replace it with a regular file (for ' +
          'example keep CLAUDE.md as the link and make AGENTS.md the real file), ' +
          'then run: tbd setup --auto --surfaces=agents-md',
      };
    }
    let existing = '';
    try {
      existing = await readFile(agentsPath, 'utf-8');
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        throw error;
      }
    }
    // Compare with the block setup would write, recorded grants included, so a
    // project with grants is current. Setup refuses to rewrite a policy block it
    // cannot read, so there is then no block to compare with; the Policy grants
    // finding reports the block itself.
    const policyBlock = parsePolicyBlock(existing).status;
    const comparable = policyBlock === 'ok' || policyBlock === 'missing';
    const inspection = await inspectManagedArtifact({
      path: agentsPath,
      expectedContent: comparable
        ? getCodexTbdSectionPreservingGrants(existing)
        : getCodexTbdSection(),
      ownershipMarker: CODEX_BEGIN_MARKER,
      supportedFormat: AGENT_INTEGRATION_FORMAT,
      selectManagedContent: (content) =>
        extractManagedBlock(content, CODEX_BEGIN_MARKER, CODEX_END_MARKER),
      // A project's Markdown formatter may rewrap the block; that is not drift.
      ignoreLineWrapping: true,
    });
    if (!comparable && inspection.state === 'stale') {
      return {
        name: 'AGENTS.md',
        status: 'warn',
        message: 'freshness unknown: the policy block cannot be read',
        path: AGENTS_MD_REL,
        suggestion: `Fix the policy block (see the ${POLICY_GRANTS_CHECK} finding), then run: tbd setup --auto --surfaces=agents-md`,
      };
    }
    return managedArtifactFinding('AGENTS.md', AGENTS_MD_REL, 'agents-md', inspection);
  }

  private async checkPolicyGrants(): Promise<DiagnosticResult[]> {
    const effective = await readEffectiveGrants(this.cwd);
    const workingTree = await readWorkingTreeGrants(this.cwd);
    return policyGrantFindings(effective, workingTree);
  }

  /**
   * Check worktree health with enhanced status detection.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §4
   */
  private async checkWorktree(fix?: boolean): Promise<DiagnosticResult> {
    const worktreePath = (await resolveSharedTbdPaths(this.cwd)).sharedWorktreePath;
    const syncBranch = this.config?.sync.branch ?? 'tbd-sync';
    const remote = this.config?.sync.remote ?? 'origin';
    const worktreeHealth = await checkWorktreeHealth(this.cwd, syncBranch);

    switch (worktreeHealth.status) {
      case 'valid':
        return { name: 'Worktree', status: 'ok', path: worktreePath };

      case 'missing':
        // Worktree not existing is OK in steady state; it gets created on the next
        // mutating command. But with --fix the user is explicitly asking for repair,
        // so initialize the shared data-sync layout now (this also migrates legacy
        // per-checkout worktrees and bumps the config to the current format, the same
        // path `tbd sync` takes).
        if (fix && !this.checkDryRun('Initialize shared data-sync worktree')) {
          try {
            // ensureSharedDataSyncLayout (inside prepareDataSyncContext) MUST run
            // under withSharedDataSyncLock; concurrent agents from sibling worktrees
            // must not race init/migrate/repair. Match the pattern used for the
            // prunable/corrupted repair below.
            // See: docs/tbd-format-versioning.md, packages/tbd/src/cli/lib/data-context.ts.
            await withSharedDataSyncLock(this.cwd, async () => {
              await prepareDataSyncContext(this.cwd);
            });
          } catch (error) {
            return {
              name: 'Worktree',
              status: 'error',
              message: `initialization failed: ${
                error instanceof Error ? error.message : String(error)
              }`,
              path: worktreePath,
            };
          }
          // Refresh config in memory so checks that run after this one (e.g.
          // checkCommonDirLayout) see the just-bumped format instead of the stale
          // pre-migration view.
          try {
            this.config = await readConfig(this.cwd);
          } catch {
            // Leave stale config rather than blocking the report.
          }
          return {
            name: 'Worktree',
            status: 'ok',
            message: 'initialized',
            path: worktreePath,
          };
        }
        return { name: 'Worktree', status: 'ok', message: 'not created yet', path: worktreePath };

      case 'prunable':
      case 'corrupted': {
        // Attempt repair if --fix is provided and not in dry-run mode
        if (fix && !this.checkDryRun('Repair worktree')) {
          // Serialize worktree repair under the shared lock so concurrent
          // agents from sibling worktrees cannot race the repair.
          const repairStatus = worktreeHealth.status;
          const result = await withSharedDataSyncLock(this.cwd, async () =>
            repairWorktree(this.cwd, repairStatus, remote, syncBranch),
          );

          if (result.success) {
            const message = result.backedUp
              ? `repaired (backed up to ${result.backedUp})`
              : 'repaired successfully';
            return { name: 'Worktree', status: 'ok', message, path: worktreePath };
          }

          return {
            name: 'Worktree',
            status: 'error',
            message: `repair failed: ${result.error}`,
            path: worktreePath,
          };
        }

        // No --fix flag, report the issue
        if (worktreeHealth.status === 'prunable') {
          return {
            name: 'Worktree',
            status: 'error',
            message: 'prunable (directory deleted)',
            path: worktreePath,
            details: [
              'The worktree directory was deleted but git still tracks it.',
              'This can cause data to be written to the wrong location.',
            ],
            fixable: true,
            suggestion: 'Run: tbd doctor --fix to recreate worktree',
          };
        }

        return {
          name: 'Worktree',
          status: 'error',
          message: worktreeHealth.error ?? 'corrupted',
          path: worktreePath,
          details: ['The worktree exists but is not a valid git worktree.'],
          fixable: true,
          suggestion: 'Run: tbd doctor --fix to repair',
        };
      }

      default:
        return {
          name: 'Worktree',
          status: 'warn',
          message: worktreeHealth.error ?? 'unknown status',
          path: worktreePath,
          fixable: true,
          suggestion: 'Run: tbd doctor --fix',
        };
    }
  }

  /**
   * Check $GIT_COMMON_DIR/tbd/layout.yml against the checkout config.
   *
   * Reports missing (initialized on next mutating command), damaged (repair while
   * preserving the format fence), or future-format (requires newer tbd, no fix).
   *
   * See: plan-2026-05-17-shared-common-dir-sync-worktree.md §Format And Layout
   * Versioning.
   */
  private async checkCommonDirLayout(fix?: boolean): Promise<DiagnosticResult> {
    if (!this.config) {
      return { name: 'Common-dir layout', status: 'ok', message: 'skipped (no config)' };
    }
    const sharedPaths = await resolveSharedTbdPaths(this.cwd);
    const layoutPath = sharedPaths.sharedLayoutPath;
    let layout;
    try {
      layout = await readCommonDirLayout(layoutPath);
    } catch (error) {
      // Only a readable, recognized marker proves a safe floor for repair.
      // Malformed YAML or an unknown marker stays untouched, even with --fix.
      try {
        recoverCommonDirLayoutFormat(await readFile(layoutPath, 'utf-8'));
      } catch (fenceError) {
        return {
          name: 'Common-dir layout',
          status: 'error',
          message: fenceError instanceof Error ? fenceError.message : String(fenceError),
          path: layoutPath,
        };
      }
      if (fix && !this.checkDryRun('Repair common-dir layout without lowering its format')) {
        return this.repairCommonDirLayout();
      }
      return {
        name: 'Common-dir layout',
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
        path: layoutPath,
        fixable: true,
        suggestion: 'Run: tbd doctor --fix (preserves the shared format fence)',
      };
    }
    if (!layout) {
      // Initialized lazily by the next mutating command. Not an error.
      return {
        name: 'Common-dir layout',
        status: 'ok',
        message: 'not initialized yet (created on first sync)',
        path: layoutPath,
      };
    }
    if (!isCompatibleFormat(layout.tbd_format)) {
      return {
        name: 'Common-dir layout',
        status: 'error',
        message: `requires newer tbd (found ${layout.tbd_format})`,
        path: layoutPath,
        suggestion: tbdUpgradeAdvice('Upgrade', this.config.tbd_fallback_version),
      };
    }
    // A layout from an older but compatible format than the (in-memory,
    // already-migrated) config is the normal mid-migration state, not a
    // mismatch: the format bump applies on the next data command. Surface it as
    // an informational warning (exit 0, so CI on un-migrated f04 repos is not
    // broken); --fix applies the FULL migration (config + layout) via the locked
    // data-context path; never just the layout, which would half-migrate the
    // repo and lock out older clients with nothing to commit.
    if (isLayoutUpgradeable(layout, this.config)) {
      if (fix && !this.checkDryRun('Apply pending format migration')) {
        return this.repairCommonDirLayout();
      }
      return {
        name: 'Common-dir layout',
        status: 'warn',
        message: `format migration pending (${layout.tbd_format} → ${this.config.tbd_format}); applies on next write or 'tbd doctor --fix'`,
        path: layoutPath,
        fixable: true,
        suggestion: 'Run: tbd doctor --fix (or any write command) to apply',
      };
    }

    try {
      validateCommonDirLayout(layout, this.config);
      return { name: 'Common-dir layout', status: 'ok', path: layoutPath };
    } catch (error) {
      if (!(error instanceof CommonDirLayoutError)) {
        throw error;
      }
      if (fix && !this.checkDryRun('Repair common-dir layout')) {
        return this.repairCommonDirLayout();
      }
      return {
        name: 'Common-dir layout',
        status: 'error',
        message: 'mismatched with config',
        path: layoutPath,
        fixable: true,
        suggestion: 'Run: tbd doctor --fix',
      };
    }
  }

  private async repairCommonDirLayout(): Promise<DiagnosticResult> {
    const { config, layout, changed } = await repairDoctorCommonDirLayout(this.cwd);
    this.config = config;
    return {
      name: 'Common-dir layout',
      status: 'ok',
      message: !layout
        ? 'not initialized yet (created on first sync)'
        : changed
          ? `repaired (format ${layout.tbd_format})`
          : 'already valid',
      path: (await resolveSharedTbdPaths(this.cwd)).sharedLayoutPath,
    };
  }

  /**
   * Probe whether this process can create the shared data-sync lock.
   *
   * Read-only diagnostics never take the lock, so a checkout whose
   * `$GIT_COMMON_DIR/tbd` is outside the writable sandbox (e.g. a Codex
   * worktree) looks healthy here while every write command fails with EPERM on
   * the lock mkdir. This probe mirrors `withSharedDataSyncLock`: ensure the
   * locks dir, then exercise the complete lock lifecycle at a uniquely named
   * probe path inside it. It is fully self-contained and never throws, so it
   * cannot abort the doctor run. See issue #164.
   */
  private async checkSharedLockWritability(): Promise<DiagnosticResult> {
    let paths;
    try {
      paths = await resolveSharedTbdPaths(this.cwd);
    } catch (error) {
      return {
        name: 'Shared lock writability',
        status: 'warn',
        message: `unable to resolve shared paths: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    const probeDir = join(paths.sharedLocksDir, `.tbd-doctor-probe-${randomUUID()}.lock`);
    let code: string | undefined;
    try {
      // Mirrors withSharedDataSyncLock: ensuring the locks dir may create it as a
      // side effect, which is harmless; any write command would create it anyway.
      await mkdir(paths.sharedLocksDir, { recursive: true });
      await withLockfile(probeDir, () => Promise.resolve(), {
        timeoutMs: 2_000,
        pollMs: 20,
        staleMs: 1_000,
      });
    } catch (error) {
      // The thrown value may not be an ErrnoException; optional-chain so a
      // non-Error throw degrades to 'UNKNOWN' instead of crashing the probe.
      code = (error as NodeJS.ErrnoException | undefined)?.code ?? 'UNKNOWN';
    }

    let workspaceWritable: boolean | undefined;
    if (code === 'EPERM' && !isCommonDirOutsideProject(paths.gitCommonDir, this.cwd)) {
      try {
        await access(this.cwd, constants.W_OK);
        workspaceWritable = true;
      } catch {
        workspaceWritable = false;
      }
    }

    return buildLockWritabilityFinding({
      code,
      sharedLockPath: paths.sharedLockPath,
      sharedLocksDir: paths.sharedLocksDir,
      sharedTbdDir: paths.sharedTbdDir,
      gitCommonDir: paths.gitCommonDir,
      projectRoot: this.cwd,
      workspaceWritable,
      env: process.env,
    });
  }

  /**
   * Report sidecar lock directories left behind by interrupted acquisitions.
   *
   * These block nothing by themselves, which is why they accumulate unnoticed.
   * They matter because they hold the only durable record of who held the lock:
   * when a command appears to hang, the answer is a pid inside one of these, and
   * reading them by hand is the difference between a two-minute diagnosis and an
   * hour of guessing.
   */
  private async checkAbandonedLockRecords(fix?: boolean): Promise<DiagnosticResult> {
    const name = 'Abandoned lock records';
    let paths;
    try {
      paths = await resolveSharedTbdPaths(this.cwd);
    } catch {
      // Path resolution problems are already reported by the writability check;
      // repeating them here would be noise.
      return { name, status: 'ok' };
    }

    const sidecars = await listLockSidecars(paths.sharedLockPath);
    if (sidecars.length === 0) {
      return { name, status: 'ok', path: paths.sharedLocksDir };
    }

    const clearable = clearableLockSidecars(sidecars);
    const retained = sidecars.filter((sidecar) => !clearable.includes(sidecar));

    if (fix && clearable.length > 0 && !this.checkDryRun('Clear abandoned lock records')) {
      // Re-list under the fix so a holder that started since the diagnostic is
      // re-evaluated rather than removed on a stale verdict.
      let removed = 0;
      for (const sidecar of clearableLockSidecars(await listLockSidecars(paths.sharedLockPath))) {
        try {
          await rm(sidecar.path, { recursive: true, force: true });
          removed += 1;
        } catch {
          // Leave it for the next sweep; clutter is not worth failing doctor over.
        }
      }
      return {
        name,
        status: 'ok',
        message: `cleared ${removed} abandoned lock record(s)`,
        path: paths.sharedLocksDir,
      };
    }

    if (clearable.length === 0) {
      const holders = retained
        .map((sidecar) =>
          sidecar.owner ? `pid ${sidecar.owner.pid} on ${sidecar.owner.host}` : 'unreadable',
        )
        .join(', ');
      return {
        name,
        status: 'warn',
        message: `${retained.length} lock record(s) this host cannot verify (${holders})`,
        suggestion: 'Leave these alone unless you know the process is gone',
        path: paths.sharedLocksDir,
      };
    }

    return {
      name,
      status: 'warn',
      message: `${clearable.length} abandoned lock record(s) from processes that have exited`,
      suggestion: 'Run: tbd doctor --fix to clear them',
      fixable: true,
      path: paths.sharedLocksDir,
    };
  }

  /**
   * Run a single diagnostic check, converting an unexpected throw into an error
   * finding instead of letting it abort the whole `tbd doctor` run. Doctor must
   * surface every issue it can find, not just the first failure. (issue #164)
   */
  private async safeCheck(
    name: string,
    fn: () => Promise<DiagnosticResult>,
  ): Promise<DiagnosticResult> {
    try {
      return await fn();
    } catch (error) {
      return {
        name,
        status: 'error',
        message: `check could not complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }
  }

  /**
   * Check for issues in wrong location.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §5
   *
   * Issues should be in $GIT_COMMON_DIR/tbd/data-sync-worktree/.tbd/data-sync/issues/
   * If they're in .tbd/data-sync/issues/ on main branch, the worktree was missing
   * and data was written to the fallback path - this is a bug requiring migration.
   */
  private async checkDataLocation(fix?: boolean): Promise<DiagnosticResult> {
    const wrongPath = join(this.cwd, DATA_SYNC_DIR);
    const wrongIssuesPath = join(wrongPath, 'issues');

    // Try to list issues in the wrong location
    let wrongPathIssues: Issue[] = [];
    try {
      wrongPathIssues = await listIssues(wrongPath);
    } catch {
      // No issues in wrong path - this is expected
    }

    if (wrongPathIssues.length === 0) {
      return { name: 'Data location', status: 'ok' };
    }

    // Issues found in wrong location - attempt migration if --fix and not dry-run
    if (fix && !this.checkDryRun('Migrate data to worktree')) {
      return withSharedDataSyncLock(this.cwd, async () => {
        // Recheck and, when necessary, initialize inside the same epoch as the copy.
        // Publishing a quiescent empty worktree between these operations would make a
        // single doctor repair appear as a transient mass deletion in tbd web.
        let worktreeHealth = await checkWorktreeHealth(this.cwd);
        if (worktreeHealth.status === 'missing') {
          const initResult = await initWorktree(this.cwd);
          if (!initResult.success) {
            return {
              name: 'Data location',
              status: 'error',
              message: `${wrongPathIssues.length} issue(s) in wrong location, failed to create worktree: ${initResult.error}`,
              path: wrongIssuesPath,
            };
          }
          worktreeHealth = await checkWorktreeHealth(this.cwd);
        } else if (worktreeHealth.status === 'prunable' || worktreeHealth.status === 'corrupted') {
          const repairStatus = worktreeHealth.status;
          const repairResult = await repairWorktree(
            this.cwd,
            repairStatus,
            this.config?.sync.remote ?? 'origin',
            this.config?.sync.branch ?? 'tbd-sync',
          );
          if (!repairResult.success) {
            return {
              name: 'Data location',
              status: 'error',
              message: `${wrongPathIssues.length} issue(s) in wrong location, failed to repair worktree: ${repairResult.error}`,
              path: wrongIssuesPath,
            };
          }
          worktreeHealth = await checkWorktreeHealth(this.cwd);
        }

        if (worktreeHealth.status !== 'valid') {
          return {
            name: 'Data location',
            status: 'error',
            message: `${wrongPathIssues.length} issue(s) in wrong location, worktree not ready`,
            path: wrongIssuesPath,
            details: ['Cannot migrate: the worktree could not be initialized or repaired.'],
          };
        }

        const result = await migrateDataToWorktree(this.cwd, true);
        if (!result.success) {
          return {
            name: 'Data location',
            status: 'error',
            message: `migration failed: ${result.error}`,
            path: wrongIssuesPath,
          };
        }

        const details: string[] = [];
        if (result.backupPath) {
          details.push(`Backed up to ${result.backupPath}`);
        }
        details.push(
          `Migrated ${result.migratedCount} file(s) from .tbd/data-sync/ to worktree`,
          'Source files removed after successful migration',
        );
        const message = result.backupPath
          ? `migrated ${result.migratedCount} file(s), backed up to ${result.backupPath}`
          : `migrated ${result.migratedCount} file(s)`;
        return {
          name: 'Data location',
          status: 'ok',
          message,
          path: wrongIssuesPath,
          details,
        };
      });
    }

    // No --fix flag, report the issue
    return {
      name: 'Data location',
      status: 'error',
      message: `${wrongPathIssues.length} issue(s) in wrong location`,
      path: wrongIssuesPath,
      details: [
        `Found ${wrongPathIssues.length} issues in .tbd/data-sync/ (wrong)`,
        'Issues should be in $GIT_COMMON_DIR/tbd/data-sync-worktree/.tbd/data-sync/',
        'This indicates the worktree was missing when issues were created',
      ],
      fixable: true,
      suggestion: 'Run: tbd doctor --fix to migrate issues to worktree',
    };
  }

  /**
   * Check local sync branch health.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §4b
   */
  private async checkLocalSyncBranch(): Promise<DiagnosticResult> {
    const syncBranch = this.config?.sync.branch ?? 'tbd-sync';
    const localHealth = await checkLocalBranchHealth(syncBranch, this.cwd);

    if (localHealth.exists && !localHealth.orphaned) {
      return { name: 'Local sync branch', status: 'ok', message: syncBranch };
    }

    if (!localHealth.exists) {
      // Local branch doesn't exist - check if remote exists
      const remote = this.config?.sync.remote ?? 'origin';
      const remoteHealth = await checkRemoteBranchHealth(remote, syncBranch, this.cwd);

      if (remoteHealth.exists) {
        // Remote exists but local doesn't - can be created from remote
        return {
          name: 'Local sync branch',
          status: 'warn',
          message: `${syncBranch} not found (remote exists)`,
          suggestion: 'Run: tbd sync to create from remote',
        };
      }

      // Neither local nor remote - new repo, this is OK
      return {
        name: 'Local sync branch',
        status: 'ok',
        message: 'not created yet',
      };
    }

    // Branch exists but is orphaned (no commits)
    return {
      name: 'Local sync branch',
      status: 'warn',
      message: `${syncBranch} exists but has no commits`,
      suggestion: 'Run: tbd sync to push data',
    };
  }

  /**
   * Check remote sync branch health.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §4b
   */
  private async checkRemoteSyncBranch(fix?: boolean): Promise<DiagnosticResult> {
    const syncBranch = this.config?.sync.branch ?? 'tbd-sync';
    const remote = this.config?.sync.remote ?? 'origin';
    const remoteHealth = await checkRemoteBranchHealth(remote, syncBranch, this.cwd);

    // Unrelated histories: with --fix, run the non-destructive rescue (adopt
    // remote base + replay local work). Serialized under the shared lock so a
    // concurrent create/sync from a sibling worktree cannot race the
    // reset/replay window, matching the worktree-repair fix path.
    if (remoteHealth.unrelated && fix && !this.checkDryRun('Rescue unrelated tbd-sync histories')) {
      try {
        const result = await withSharedDataSyncLock(this.cwd, async () =>
          rescueUnrelatedHistory(this.cwd, remote, syncBranch),
        );
        return {
          name: 'Remote sync branch',
          status: 'ok',
          message:
            `rescued: adopted ${remote}/${syncBranch} base, reconciled ` +
            `${result.localOnly} local-only + ${result.merged} merged ` +
            `(backup: ${result.backupBranch})`,
        };
      } catch (error) {
        return {
          name: 'Remote sync branch',
          status: 'error',
          message: `rescue failed: ${error instanceof Error ? error.message : String(error)}`,
          suggestion: 'Resolve manually; the pre-rescue state is on the tbd-backup-* branch',
        };
      }
    }

    const diag = classifyRemoteSyncHealth(remoteHealth, remote, syncBranch);
    if (diag) {
      return diag;
    }

    // Remote branch doesn't exist
    const localHealth = await checkLocalBranchHealth(syncBranch, this.cwd);
    if (localHealth.exists) {
      // Local exists but remote doesn't - needs push
      return {
        name: 'Remote sync branch',
        status: 'warn',
        message: `${remote}/${syncBranch} not found`,
        suggestion: 'Run: tbd sync to push local branch',
      };
    }

    // Neither exists - new repo, this is OK
    return {
      name: 'Remote sync branch',
      status: 'ok',
      message: 'not created yet',
    };
  }

  /**
   * Check for local data that hasn't been synced to remote.
   * This detects the ai-trade-arena bug scenario.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §4
   */
  private async checkLocalVsRemoteData(): Promise<DiagnosticResult> {
    // Only check if worktree exists and has issues
    const worktreeHealth = await checkWorktreeHealth(this.cwd);
    if (worktreeHealth.status !== 'valid') {
      // Worktree not valid - can't compare
      return { name: 'Sync status', status: 'ok', message: 'worktree not active' };
    }

    // Count local issues in worktree
    const localIssueCount = this.issues.length;
    if (localIssueCount === 0) {
      return { name: 'Sync status', status: 'ok' };
    }

    // Check if remote branch exists and has commits
    const syncBranch = this.config?.sync.branch ?? 'tbd-sync';
    const remote = this.config?.sync.remote ?? 'origin';
    const remoteHealth = await checkRemoteBranchHealth(remote, syncBranch, this.cwd);

    if (!remoteHealth.exists) {
      // Remote doesn't exist - issues haven't been pushed
      return {
        name: 'Sync status',
        status: 'warn',
        message: `${localIssueCount} local issues, remote branch not found`,
        suggestion: 'Run: tbd sync to push issues to remote',
      };
    }

    // Note: Full remote issue count comparison would require fetching the remote
    // For now, we flag if local has issues but remote branch exists but is empty
    // This is detected by comparing commit counts or checking issue files
    // A simpler check: if worktree has uncommitted changes, we know they aren't synced

    return { name: 'Sync status', status: 'ok' };
  }

  /**
   * Check for multi-user/clone scenarios that indicate lost data.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §6
   */
  private async checkCloneScenarios(): Promise<DiagnosticResult> {
    // Only relevant if we have no issues
    const localIssueCount = this.issues.length;
    if (localIssueCount > 0) {
      return { name: 'Clone status', status: 'ok' };
    }

    // Check 1: Beads migration evidence exists but tbd has no issues
    const beadsDisabledPath = join(this.cwd, '.beads-disabled');
    let beadsMigrationExists = false;
    try {
      await access(beadsDisabledPath);
      beadsMigrationExists = true;
    } catch {
      // No beads migration - that's fine
    }

    if (beadsMigrationExists) {
      // Check if beads had issues
      const beadsJsonl = join(beadsDisabledPath, '.beads', 'issues.jsonl');
      let beadsIssueCount = 0;
      try {
        const content = await readFile(beadsJsonl, 'utf-8');
        beadsIssueCount = content.trim().split('\n').filter(Boolean).length;
      } catch {
        // Can't read beads file - ignore
      }

      if (beadsIssueCount > 0) {
        return {
          name: 'Clone status',
          status: 'error',
          message: `Beads migration has ${beadsIssueCount} issues, tbd has none`,
          details: [
            'This repo was migrated from beads but issues were never synced.',
            'Another user may have the issues locally but they were not pushed.',
          ],
          suggestion: 'Contact the repo owner to run: tbd sync',
        };
      }
    }

    // Check 2: Config has id_prefix but no issues (suggests prior usage)
    if (!beadsMigrationExists && this.config?.display?.id_prefix) {
      return {
        name: 'Clone status',
        status: 'warn',
        message: `Config has prefix '${this.config.display.id_prefix}' but no issues`,
        details: [
          'This suggests issues may have been created but not synced,',
          'or were lost due to sync issues on another machine.',
        ],
        suggestion: 'If you expect issues to exist, contact the repo owner',
      };
    }

    // Check 3: Active beads directory exists (not migrated yet)
    const beadsPath = join(this.cwd, '.beads');
    let beadsActiveExists = false;
    try {
      await access(beadsPath);
      beadsActiveExists = true;
    } catch {
      // No active beads - that's fine
    }

    if (beadsActiveExists) {
      return {
        name: 'Clone status',
        status: 'ok',
        message: 'beads directory exists (migration available)',
      };
    }

    return { name: 'Clone status', status: 'ok' };
  }

  /**
   * Check sync consistency - worktree matches local, ahead/behind counts.
   * See: plan-2026-01-28-sync-worktree-recovery-and-hardening.md §4
   */
  private async checkSyncConsistency(): Promise<DiagnosticResult> {
    const syncBranch = this.config?.sync.branch ?? 'tbd-sync';
    const remote = this.config?.sync.remote ?? 'origin';

    // Only check if worktree is valid
    const worktreeHealth = await checkWorktreeHealth(this.cwd);
    if (worktreeHealth.status !== 'valid') {
      return { name: 'Sync consistency', status: 'ok', message: 'worktree not active' };
    }

    try {
      const consistency = await checkSyncConsistency(this.cwd, syncBranch, remote);

      // Check if worktree matches local
      if (!consistency.worktreeMatchesLocal) {
        return {
          name: 'Sync consistency',
          status: 'error',
          message: 'worktree HEAD does not match local branch',
          details: [
            `Worktree HEAD: ${consistency.worktreeHead.slice(0, 7)}`,
            `Local ${syncBranch}: ${consistency.localHead.slice(0, 7)}`,
          ],
          fixable: true,
          suggestion: 'Run: tbd doctor --fix to synchronize',
        };
      }

      // Check ahead/behind status
      if (consistency.localAhead > 0 && consistency.localBehind > 0) {
        // Unrelated histories are always "diverged" (no common ancestor), but
        // their remediation is the rescue; suggesting `tbd sync` here forms a
        // loop with the unrelated-history error. Defer to doctor --fix. (#158)
        const { unrelated } = await checkRemoteBranchHealth(remote, syncBranch, this.cwd);
        return divergenceFinding(consistency.localAhead, consistency.localBehind, unrelated);
      }

      if (consistency.localAhead > 0) {
        return {
          name: 'Sync consistency',
          status: 'ok',
          message: `${consistency.localAhead} local commit(s) not yet pushed; run \`tbd sync\` to push`,
        };
      }

      if (consistency.localBehind > 0) {
        return {
          name: 'Sync consistency',
          status: 'ok',
          message: `${consistency.localBehind} remote commit(s) not yet pulled; run \`tbd sync\` to pull`,
        };
      }

      return { name: 'Sync consistency', status: 'ok' };
    } catch (error) {
      // Sync consistency check failed - may be normal if branches don't exist yet
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('not found') || msg.includes('no commits')) {
        return { name: 'Sync consistency', status: 'ok', message: 'branches not yet established' };
      }
      return {
        name: 'Sync consistency',
        status: 'warn',
        message: `Unable to check: ${msg}`,
      };
    }
  }

  /**
   * Check 16 group: Forked docs (`.tbd/doc-forks/` ↔ base snapshots ↔ fork dir).
   *
   * Validates the forkable-docs state per the f05 spec (Phase 2 doctor checks):
   * manifest readability, missing forked files (--fix finalizes the unfork),
   * orphaned entries whose upstream doc is gone (--fix removes the entry),
   * base snapshot presence/hash integrity (no auto-fix; re-fork vs unfork is
   * the user's call), unresolved tbd conflict markers, user docs claiming the
   * reserved `tbd-` name prefix, and a gitignored fork dir.
   *
   * Returns zero findings when nothing is forked and no fork dir exists, so
   * doctor output is byte-identical for repos that never touched forking.
   * See: docs/project/specs/done/plan-2026-06-11-forkable-docs.md §`tbd doctor`.
   */
  private async checkForkedDocs(fix?: boolean): Promise<DiagnosticResult[]> {
    const name = 'Forked docs';
    const {
      DOC_FORKS_DIR,
      FORKS_FILE,
      findFork,
      hashContent,
      hasUnresolvedConflict,
      readForkManifest,
      removeBaseContent,
      removeFork,
      withForkManifestLock,
      writeForkManifest,
    } = await import('../../file/fork-manifest.js');
    const manifestPath = `${DOC_FORKS_DIR}/${FORKS_FILE}`;

    // 16a: manifest readability. readForkManifest tolerates per-entry corruption
    // (drops bad entries with a stderr warning) but throws on a totally
    // unparseable file; report that instead of crashing the doctor run.
    let manifest;
    try {
      manifest = await readForkManifest(this.cwd);
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0];
      return [
        {
          name,
          status: 'warn',
          message: `fork manifest unreadable: ${reason}`,
          path: manifestPath,
          suggestion: `Fix or delete ${manifestPath} (forked files stay in place), then re-run tbd doctor`,
        },
      ];
    }

    // Zero forks and no fork dir: print nothing.
    let forkDirExists = true;
    try {
      await access(join(this.cwd, FORK_DIR));
    } catch {
      forkDirExists = false;
    }
    if (manifest.forks.length === 0 && !forkDirExists) {
      return [];
    }

    const {
      forkStatusFor,
      listLocalForkFiles,
      readForkBase,
      readForkFile,
      regenerateForkDirReadme,
      unforkDoc,
    } = await import('../../file/doc-fork.js');
    const { DocCache } = await import('../../file/doc-cache.js');

    // Cache-only lookup paths per kind (the pristine upstream copies). Replica
    // of doc-fork.ts's module-private KIND_CACHE_PATHS, which is deliberately
    // not exported (doctor owns its own copy rather than widening that API).
    const kindCachePaths: Record<string, string[]> = {
      guideline: CACHE_GUIDELINES_PATHS,
      shortcut: CACHE_SHORTCUT_PATHS,
      template: CACHE_TEMPLATE_PATHS,
      reference: CACHE_REFERENCE_PATHS,
    };
    const caches = new Map<string, InstanceType<typeof DocCache>>();

    // Classify every manifest entry into at most one issue bucket
    // (missing > orphaned > base problem), with unresolved conflict markers
    // detected on every fork file that still exists.
    const missing: ForkEntry[] = [];
    const orphaned: ForkEntry[] = [];
    const baseProblems: string[] = [];
    const conflicted: string[] = [];

    for (const entry of manifest.forks) {
      let cache = caches.get(entry.kind);
      if (!cache) {
        cache = new DocCache(kindCachePaths[entry.kind] ?? [], this.cwd);
        await cache.load({ quiet: true });
        caches.set(entry.kind, cache);
      }
      const cacheContent = cache.get(entry.name)?.doc.content ?? null;
      const status = await forkStatusFor(this.cwd, FORK_DIR, entry, cacheContent);

      if (status.state === 'missing') {
        missing.push(entry);
        continue;
      }
      if (status.orphaned) {
        orphaned.push(entry);
        continue;
      }

      // 16d: base snapshot integrity for live forks.
      const base = await readForkBase(this.cwd, entry);
      if (base === null) {
        baseProblems.push(`${entry.name}: missing`);
      } else if (hashContent(base) !== entry.base_hash) {
        baseProblems.push(`${entry.name}: hash mismatch`);
      }

      // 16e: unresolved tbd conflict markers (flag-independent; detect markers
      // even when the manifest `conflicted` flag was never set or went stale).
      const content = await readForkFile(this.cwd, FORK_DIR, entry);
      if (content !== null && hasUnresolvedConflict(content)) {
        conflicted.push(entry.name);
      }
    }

    const results: DiagnosticResult[] = [];

    // 16b: manifest entries whose forked file was deleted out-of-band. The
    // deletion is read as intent to stop forking: --fix finalizes the unfork
    // (removes manifest entry + base snapshot; the doc is served from upstream).
    if (missing.length > 0) {
      const message = `${missing.length} missing (${missing.map((e) => e.name).join(', ')}: forked file deleted)`;
      if (fix && !this.checkDryRun('Finalize unfork of deleted forked docs')) {
        try {
          await withForkManifestLock(this.cwd, async () => {
            let current = await readForkManifest(this.cwd);
            for (const entry of missing) {
              if (!findFork(current, entry.name, entry.kind)) {
                continue;
              }
              const result = await unforkDoc({
                tbdRoot: this.cwd,
                forkDir: FORK_DIR,
                manifest: current,
                name: entry.name,
                kind: entry.kind,
              });
              current = result.manifest;
            }
            await writeForkManifest(this.cwd, current);
            await regenerateForkDirReadme(this.cwd, FORK_DIR, current);
          });
          results.push({
            name,
            status: 'warn',
            message,
            details: [
              'Fixed: finalized unfork (removed manifest entry + base); now served from upstream',
            ],
          });
        } catch (error) {
          results.push({
            name,
            status: 'error',
            message: `failed to finalize unfork: ${
              error instanceof Error ? error.message : String(error)
            }`,
          });
        }
      } else {
        results.push({
          name,
          status: 'warn',
          message,
          fixable: true,
          suggestion:
            'Run: tbd doctor --fix to finalize the unfork, or tbd docs fork <name> --force to restore',
        });
      }
    }

    // 16c: orphaned entries (upstream/cache doc no longer exists). --fix removes
    // the manifest entry + base but keeps the file (it becomes a local doc;
    // upstream is gone, so the file may be the only copy).
    if (orphaned.length > 0) {
      const message = `${orphaned.length} orphaned (${orphaned.map((e) => e.name).join(', ')}: upstream doc no longer exists)`;
      if (fix && !this.checkDryRun('Remove orphaned fork manifest entries')) {
        try {
          await withForkManifestLock(this.cwd, async () => {
            let current = await readForkManifest(this.cwd);
            for (const entry of orphaned) {
              current = removeFork(current, entry.name, entry.kind);
              await removeBaseContent(this.cwd, entry.kind, entry.name);
            }
            await writeForkManifest(this.cwd, current);
            await regenerateForkDirReadme(this.cwd, FORK_DIR, current);
          });
          results.push({
            name,
            status: 'warn',
            message,
            details: [
              `Fixed: removed orphaned manifest entr${orphaned.length === 1 ? 'y' : 'ies'} + base; file kept as a local doc`,
            ],
          });
        } catch (error) {
          results.push({
            name,
            status: 'error',
            message: `failed to remove orphaned entries: ${
              error instanceof Error ? error.message : String(error)
            }`,
          });
        }
      } else {
        results.push({
          name,
          status: 'warn',
          message,
          fixable: true,
          suggestion:
            'Run: tbd doctor --fix to remove the entry (your file is kept as a local doc)',
        });
      }
    }

    // 16d findings: no auto-fix; choosing between re-fork and unfork would
    // guess at user intent.
    if (baseProblems.length > 0) {
      results.push({
        name,
        status: 'warn',
        message: `${baseProblems.length} base snapshot problem${baseProblems.length === 1 ? '' : 's'} (${baseProblems.join(', ')})`,
        suggestion: 'Run: tbd docs fork <name> --force to re-fork, or tbd docs unfork <name>',
      });
    }

    // 16e findings.
    if (conflicted.length > 0) {
      results.push({
        name,
        status: 'warn',
        message: `${conflicted.length} unresolved merge conflict${conflicted.length === 1 ? '' : 's'} (${conflicted.join(', ')})`,
        suggestion: 'Run: resolve the conflict markers, then re-run tbd docs update',
      });
    }

    // Healthy headline: exactly one ✓ line when forks exist and 16b–16e found
    // nothing (reserved-name and fork-dir findings below have their own names).
    if (manifest.forks.length > 0 && results.length === 0) {
      results.push({
        name,
        status: 'ok',
        message: `${manifest.forks.length} forked, base snapshots intact`,
      });
    }

    // 16f: user docs claiming the reserved `tbd-` prefix (fork-dir files with
    // no manifest entry; forked tbd self-docs legitimately keep their entry).
    const locals = await listLocalForkFiles(this.cwd, FORK_DIR, manifest);
    const reserved = locals.filter((l) => l.name.startsWith('tbd-'));
    if (reserved.length > 0) {
      results.push({
        name: 'Reserved tbd- names',
        status: 'warn',
        message: `${reserved.length} user doc${reserved.length === 1 ? ' claims' : 's claim'} the reserved tbd- prefix`,
        details: reserved.map((l) => l.relPath),
        suggestion: 'Rename the file(s): the tbd- prefix is reserved for tbd self-docs',
      });
    }

    // 16g: fork dir gitignored (only meaningful when forks exist; a gitignored
    // fork dir defeats the purpose of forking: the docs would not be committed).
    if (manifest.forks.length > 0) {
      let ignored = false;
      try {
        await git('-C', this.cwd, 'check-ignore', '-q', FORK_DIR);
        ignored = true;
      } catch {
        // Exit 1 = not ignored (healthy). Other failures: cannot verify; do not
        // warn on a guess.
        ignored = false;
      }
      results.push(
        ignored
          ? {
              name: 'Fork dir',
              status: 'warn',
              message: `${FORK_DIR}/ is gitignored; forked docs will not be committed`,
              suggestion: `Remove the .gitignore rule covering ${FORK_DIR}/ so forks are tracked in git`,
            }
          : {
              name: 'Fork dir',
              status: 'ok',
              message: `${FORK_DIR}/ tracked in git (not gitignored)`,
            },
      );
    }

    return results;
  }
}

export const doctorCommand = new Command('doctor')
  .description('Diagnose and repair repository')
  .option('--fix', 'Attempt to fix issues')
  .option(
    '--max-history <n>',
    'Max git commits to scan for ID mapping recovery (0 = full history)',
    '50',
  )
  .action(async (options, command) => {
    const handler = new DoctorHandler(command);
    await handler.run(options);
  });
