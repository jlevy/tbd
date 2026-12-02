#!/usr/bin/env node
/* global process, console */
/**
 * Every runner-executed GitHub Actions job must set `timeout-minutes`.
 *
 * Without one, a job defaults to 360 minutes: a hung test or a stalled download holds
 * a runner, and every run queued behind it, for six hours before anyone sees a failure.
 * `ci-and-gates-rules` ("Give Every Runner Job a Measured Timeout") carries the rule and
 * says how to derive the value; this is the gate that makes a new job land with one.
 *
 * A job that calls a reusable workflow (`uses:` at job level) cannot take a timeout; the
 * rule applies to the callee's jobs. This repository has no reusable workflows, so such
 * a caller is reported rather than silently exempted.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL, URL } from 'node:url';

const requireFromTbdPackage = createRequire(
  new URL('../packages/tbd/package.json', import.meta.url),
);
const { LineCounter, isMap, isScalar, parseDocument } = requireFromTbdPackage('yaml');

function pairForKey(map, key) {
  if (!isMap(map)) {
    return undefined;
  }
  return map.items.find((pair) => isScalar(pair.key) && pair.key.value === key);
}

/** Jobs in one workflow file, with whether each runs on a runner and sets a timeout. */
function workflowJobs(source, file) {
  const lineCounter = new LineCounter();
  const document = parseDocument(source, { lineCounter, prettyErrors: false });
  if (document.errors.length > 0) {
    throw new Error(`${file}: invalid workflow YAML: ${document.errors[0].message}`);
  }
  const jobs = pairForKey(document.contents, 'jobs')?.value;
  if (!isMap(jobs)) {
    return [];
  }
  return jobs.items.map((jobPair) => {
    const job = jobPair.value;
    const offset = jobPair.key?.range?.[0] ?? 0;
    return {
      file,
      line: lineCounter.linePos(offset).line,
      name: isScalar(jobPair.key) ? String(jobPair.key.value) : '<job>',
      runner: pairForKey(job, 'runs-on') !== undefined,
      reusable: pairForKey(job, 'uses') !== undefined,
      timeout: pairForKey(job, 'timeout-minutes') !== undefined,
    };
  });
}

function checkWorkflows(directory) {
  const files = readdirSync(directory).filter(
    (name) => name.endsWith('.yml') || name.endsWith('.yaml'),
  );
  const jobs = files.flatMap((name) =>
    workflowJobs(readFileSync(path.join(directory, name), 'utf8'), name),
  );
  const problems = [
    ...jobs
      .filter((job) => job.runner && !job.timeout)
      .map((job) => ({ ...job, why: 'runner job has no timeout-minutes' })),
    ...jobs
      .filter((job) => job.reusable)
      .map((job) => ({ ...job, why: 'calls a reusable workflow; check its jobs for timeouts' })),
  ];
  return { files, runnerJobs: jobs.filter((job) => job.runner).length, problems };
}

// `file://${process.argv[1]}` does not match on Windows, where argv[1] is a drive path.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv.indexOf('--dir');
  const directory =
    flag === -1
      ? path.join(process.cwd(), '.github', 'workflows')
      : path.resolve(process.argv[flag + 1]);
  let result;
  try {
    result = checkWorkflows(directory);
  } catch (error) {
    console.error(
      `check-workflow-timeouts: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
  // Finding no runner job is the same green as finding only compliant ones. Say so.
  if (result.files.length === 0 || result.runnerJobs === 0) {
    console.error(`check-workflow-timeouts: no runner jobs found in ${directory}`);
    process.exit(1);
  }
  if (result.problems.length > 0) {
    for (const problem of result.problems) {
      console.error(`${problem.file}:${problem.line}: job ${problem.name}: ${problem.why}`);
    }
    console.error(
      '\nDerive each timeout from measured healthy durations and record the derivation ' +
        'beside it (ci-and-gates-rules).',
    );
    process.exit(1);
  }
  console.log(
    `check-workflow-timeouts: ${result.runnerJobs} runner job(s) in ${result.files.length} ` +
      'workflow file(s), all with timeout-minutes',
  );
}
