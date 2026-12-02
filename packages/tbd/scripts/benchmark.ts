#!/usr/bin/env npx tsx
/**
 * Performance benchmark for tbd.
 *
 * Times the published entry point, dist/bin-bootstrap.cjs, which enables Node's compile
 * cache before it loads dist/bin.mjs. Build first.
 *
 * Measures:
 * 1. Startup time (--version, --help) - pure CLI initialization cost
 * 2. Command performance with 5K issues - tests scaling behavior
 * 3. Native-comment transition classification with 50K valid records (in process)
 *
 * Each round runs every command once, `node -e 0` included, so load on a shared machine
 * affects all of them alike. For each command it prints the median wall time over the
 * timed rounds and that median minus the `node -e 0` median, which is the cost tbd
 * adds to starting Node. Nothing is compared with a fixed target: wall time on a shared
 * machine measures contention as much as the code. The run fails only on a wrong
 * result: a command that exits nonzero, a repository that does not list every generated
 * issue, or an invalid native-comment plan.
 *
 * For detailed profiling analysis, see:
 * docs/project/research/current/research-cli-startup-performance.md
 *
 * Usage: pnpm build && pnpm bench
 */

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { writeFile } from 'atomically';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { buildDataSyncInventory } from '../src/file/data-sync-inventory.js';
import { serializeNativeComment } from '../src/file/comment-parser.js';
import { commentShard } from '../src/file/comment-storage.js';
import { classifyNativeCommentTransitions } from '../src/file/native-comment-transition.js';
import { gitSafeEnv } from '../src/lib/git-env.js';
import { asInternalCommentId } from '../src/lib/ids.js';
import type { NativeComment } from '../src/lib/native-comment.js';

const execFileAsync = promisify(execFile);

// Configuration
const ISSUE_COUNT = 5000;
const NATIVE_COMMENT_COUNT = 50_000;
const WARMUP_ROUNDS = 2;
const TIMED_ROUNDS = 15;
const BOOTSTRAP_PATH = fileURLToPath(new URL('../dist/bin-bootstrap.cjs', import.meta.url));
// `list --all` prints a line per issue; execFile's 1 MB default could cut it off.
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** One process to time: `node -e 0` or a tbd command. */
interface BenchCase {
  name: string;
  /** Arguments to the node executable. */
  nodeArgs: string[];
}

const NODE_BASELINE: BenchCase = { name: 'node -e 0', nodeArgs: ['-e', '0'] };

async function runNode(nodeArgs: string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(process.execPath, nodeArgs, {
      cwd,
      env: gitSafeEnv({ NO_COLOR: '1' }),
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    return stdout;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? '';
    throw new Error(`node ${nodeArgs.join(' ')} failed: ${String(error)}\n${stderr}`);
  }
}

function tbdCase(args: string[]): BenchCase {
  return { name: args.join(' '), nodeArgs: [BOOTSTRAP_PATH, ...args] };
}

/** Create a benchmark fixture using only its own Git directory, index, and refs. */
export async function setupRepo(workDir: string, issueCount = ISSUE_COUNT): Promise<string> {
  const repoDir = join(workDir, 'repo');
  await mkdir(repoDir);
  const gitOptions = { cwd: repoDir, env: gitSafeEnv() };
  await execFileAsync('git', ['init', '--quiet', '--initial-branch=main'], gitOptions);
  await execFileAsync('git', ['config', 'user.email', 'bench@test.com'], gitOptions);
  await execFileAsync('git', ['config', 'user.name', 'Benchmark'], gitOptions);
  await execFileAsync('git', ['config', 'commit.gpgsign', 'false'], gitOptions);
  await execFileAsync('git', ['commit', '--quiet', '--allow-empty', '-m', 'init'], gitOptions);
  await runNode([BOOTSTRAP_PATH, 'init', '--prefix=bench'], repoDir);

  console.log(`Importing ${issueCount} issues...`);
  const now = new Date().toISOString();
  const statuses = ['open', 'closed', 'in_progress', 'blocked', 'deferred'];
  const kinds = ['bug', 'feature', 'task', 'epic', 'chore'];
  const labels = ['frontend', 'backend', 'api', 'database', 'security', 'performance', 'ux'];
  const lines: string[] = [];
  for (let i = 0; i < issueCount; i++) {
    const status = statuses[i % statuses.length]!;
    lines.push(
      JSON.stringify({
        id: `bd-${i}`,
        title: `Test issue ${i}: Performance benchmark issue`,
        description:
          'This is a test issue for benchmarking purposes.\n' +
          'It contains some description text to simulate real issues.',
        status,
        priority: i % 5,
        issue_type: kinds[i % kinds.length],
        labels: [labels[i % labels.length], labels[(i + 1) % labels.length]],
        created_at: now,
        updated_at: now,
        ...(status === 'closed' ? { closed_at: now } : {}),
      }),
    );
  }
  const beadsFile = join(workDir, 'issues.jsonl');
  await writeFile(beadsFile, `${lines.join('\n')}\n`);
  await runNode([BOOTSTRAP_PATH, 'import', beadsFile], repoDir);
  return repoDir;
}

/** Return the display ID of one issue, after checking that every issue is listed. */
async function checkImportedIssues(repoDir: string): Promise<string> {
  const issues = JSON.parse(
    await runNode([BOOTSTRAP_PATH, '--json', 'list', '--all'], repoDir),
  ) as { id: string }[];
  if (issues.length !== ISSUE_COUNT) {
    throw new Error(`Expected ${ISSUE_COUNT} issues in the benchmark repo, found ${issues.length}`);
  }
  return issues[0]!.id;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Run every case once per round, starting each round one case later so no case is
 * always first, and return the median wall time of the timed rounds for each case.
 */
async function timeCases(cases: BenchCase[], cwd: string): Promise<Map<string, number>> {
  const samples = new Map<string, number[]>(cases.map((c) => [c.name, []]));
  for (let round = 0; round < WARMUP_ROUNDS + TIMED_ROUNDS; round++) {
    for (let i = 0; i < cases.length; i++) {
      const benchCase = cases[(round + i) % cases.length]!;
      const start = performance.now();
      await runNode(benchCase.nodeArgs, cwd);
      const elapsed = performance.now() - start;
      if (round >= WARMUP_ROUNDS) {
        samples.get(benchCase.name)!.push(elapsed);
      }
    }
  }
  return new Map([...samples].map(([name, times]) => [name, median(times)]));
}

function runNativeCommentTransitionBenchmark(): number {
  const inputs = Array.from({ length: NATIVE_COMMENT_COUNT }, (_, index) => {
    const id = asInternalCommentId(`cm-${index.toString().padStart(26, '0')}`);
    const comment: NativeComment = {
      type: 'cm',
      id,
      issue_id: 'is-01aaaaaaaaaaaaaaaaaaaaaa03',
      author: { kind: 'human', display_name: 'Benchmark' },
      created_at: '2026-09-08T12:00:00.000Z',
      body: 'Valid comment',
    };
    const bytes = Buffer.from(serializeNativeComment(comment));
    return {
      path: `comments/${commentShard(id)}/${id}.md`,
      mode: '100644',
      size: bytes.length,
      bytes,
    };
  });
  const snapshot = buildDataSyncInventory({ kind: 'filesystem', label: 'benchmark' }, inputs);

  const startedAt = performance.now();
  const plan = classifyNativeCommentTransitions({ base: snapshot, candidates: [snapshot] });
  const duration = performance.now() - startedAt;
  if (plan.status !== 'clean' || plan.decisions.size !== NATIVE_COMMENT_COUNT) {
    throw new Error('Native-comment transition benchmark produced an invalid plan');
  }
  return duration;
}

function formatMs(ms: number): string {
  return `${ms.toFixed(0).padStart(6)} ms`;
}

async function main(): Promise<void> {
  console.log('tbd Performance Benchmark');
  console.log('='.repeat(60));
  console.log(`Node ${process.version}, timing ${BOOTSTRAP_PATH}`);
  console.log();

  const tempDir = await mkdtemp(join(tmpdir(), 'tbd-bench-'));
  console.log(`Working directory: ${tempDir}`);
  console.log();

  try {
    const repoDir = await setupRepo(tempDir);
    const showId = await checkImportedIssues(repoDir);
    console.log();

    const cases = [
      NODE_BASELINE,
      tbdCase(['--version']),
      tbdCase(['--help']),
      tbdCase(['list', '--all']),
      tbdCase(['list', '--status', 'open']),
      tbdCase(['list', '--limit', '10']),
      tbdCase(['show', showId]),
      tbdCase(['search', 'benchmark']),
      tbdCase(['stats']),
      tbdCase(['status']),
      tbdCase(['doctor']),
    ];
    console.log(
      `Running ${WARMUP_ROUNDS} warm-up and ${TIMED_ROUNDS} timed rounds of ` +
        `${cases.length} commands (${ISSUE_COUNT} issues)...`,
    );
    const medians = await timeCases(cases, repoDir);
    const baseline = medians.get(NODE_BASELINE.name)!;

    console.log(
      `Native comments (${NATIVE_COMMENT_COUNT.toLocaleString('en-US')} records, in process)...`,
    );
    const nativeCommentMs = runNativeCommentTransitionBenchmark();

    console.log();
    console.log(
      `${'Command'.padEnd(28)}${'median'.padStart(9)}  ${'above node -e 0'.padStart(15)}`,
    );
    console.log('-'.repeat(60));
    for (const benchCase of cases) {
      const value = medians.get(benchCase.name)!;
      const above = benchCase === NODE_BASELINE ? '' : formatMs(value - baseline).padStart(15);
      console.log(`${benchCase.name.slice(0, 27).padEnd(28)}${formatMs(value)}  ${above}`);
    }
    console.log('-'.repeat(60));
    console.log(
      `${`comments (${NATIVE_COMMENT_COUNT.toLocaleString('en-US')})`.padEnd(28)}${formatMs(nativeCommentMs)}`,
    );
  } finally {
    console.log();
    console.log('Cleaning up...');
    await rm(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
