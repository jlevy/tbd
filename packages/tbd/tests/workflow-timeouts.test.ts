import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GATE = join(REPO_ROOT, 'scripts', 'check-workflow-timeouts.mjs');

/** Run the gate as a process: its exit status is what CI relies on. */
function runGate(directory?: string): { status: number; output: string } {
  const args = directory === undefined ? [GATE] : [GATE, '--dir', directory];
  try {
    const stdout = execFileSync(process.execPath, args, { cwd: REPO_ROOT, encoding: 'utf8' });
    return { status: 0, output: stdout };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failure.status ?? 1,
      output: `${failure.stdout ?? ''}${failure.stderr ?? ''}`,
    };
  }
}

function workflowDirWith(contents: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), 'workflow-timeouts-'));
  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });
  for (const [name, body] of Object.entries(contents)) {
    writeFileSync(join(directory, name), body);
  }
  return directory;
}

describe('check-workflow-timeouts', () => {
  it('passes on this repository', () => {
    const { status, output } = runGate();
    expect(output).toContain('all with timeout-minutes');
    expect(status).toBe(0);
  });

  it('exits nonzero for a runner job without a timeout, naming it', () => {
    const { status, output } = runGate(
      workflowDirWith({
        'ci.yml':
          'jobs:\n  ok:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n  slow:\n    runs-on: ubuntu-latest\n',
      }),
    );
    expect(status).toBe(1);
    expect(output).toContain('ci.yml:5: job slow: runner job has no timeout-minutes');
  });

  it('reports a reusable-workflow caller instead of exempting it', () => {
    const { status, output } = runGate(
      workflowDirWith({
        'ci.yml':
          'jobs:\n  build:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n  call:\n    uses: ./.github/workflows/other.yml\n',
      }),
    );
    expect(status).toBe(1);
    expect(output).toContain('job call: calls a reusable workflow');
  });

  it('fails rather than passing when it finds no runner job', () => {
    const { status, output } = runGate(workflowDirWith({ 'ci.yml': 'on: push\n' }));
    expect(status).toBe(1);
    expect(output).toContain('no runner jobs found');
  });
});
