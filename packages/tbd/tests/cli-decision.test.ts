/**
 * The decision kind through the built CLI: created only on f09 repositories, kept out of
 * `tbd ready`, and releasing its dependents only on an approved answer.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const BIN = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url));
let repo: string;

function tbd(args: string[]): string {
  return execFileSync(process.execPath, [BIN, ...args], {
    cwd: repo,
    encoding: 'utf-8',
    env: { ...process.env, TBD_AGENT: 'decider' },
  }).trim();
}
function tbdFails(args: string[]): string {
  try {
    tbd(args);
  } catch (error) {
    const failure = error as { stderr?: string; stdout?: string };
    return `${failure.stderr ?? ''}${failure.stdout ?? ''}`;
  }
  throw new Error(`expected tbd ${args.join(' ')} to fail`);
}
const create = (title: string, ...extra: string[]) =>
  (JSON.parse(tbd(['create', title, '--json', ...extra])) as { id: string }).id;
const show = (id: string) => JSON.parse(tbd(['show', id, '--json'])) as Record<string, unknown>;
const readyIds = () =>
  (JSON.parse(tbd(['ready', '--json'])) as { id: string }[]).map((issue) => issue.id);

async function stamp(format: string): Promise<void> {
  for (const path of [join(repo, '.tbd', 'config.yml'), join(repo, '.git', 'tbd', 'layout.yml')]) {
    await writeFile(
      path,
      (await readFile(path, 'utf-8')).replace(/tbd_format: f\d+/u, `tbd_format: ${format}`),
    );
  }
}

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), 'tbd-decision-'));
  execFileSync('git', ['init', '-q', '.'], { cwd: repo });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo });
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo });
  tbd(['init', '--prefix=dec']);
}, 120_000);

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe('on an f08 repository', () => {
  it('refuses a decision, whose kind f08 clients would silently drop', async () => {
    expect(tbdFails(['create', 'Too early', '--type', 'decision'])).toContain(
      'needs repository format f09',
    );
    expect(tbdFails(['create', 'Preview', '--type', 'decision', '--dry-run'])).toContain(
      'needs repository format f09',
    );
    const imported = join(repo, 'mixed-kinds.jsonl');
    await writeFile(
      imported,
      [
        { id: 'dec-a100', type: 'task', title: 'Earlier valid record' },
        { id: 'dec-a101', type: 'decision', title: 'Unsupported kind' },
      ]
        .map((entry) => JSON.stringify(entry))
        .join('\n'),
    );
    for (const flags of [[], ['--dry-run']]) {
      expect(tbdFails(['import', imported, ...flags])).toContain('dec-a101');
      expect(tbd(['list', '--all', '--json'])).not.toContain('Earlier valid record');
    }
    const task = create('A task to retype');
    expect(tbdFails(['update', task, '--answer', 'Yes'])).toContain(
      'only a decision takes an answer',
    );
    expect(tbdFails(['update', task, '--type', 'decision'])).toContain(
      'needs repository format f09',
    );
  });
});

describe('on an f09 repository', () => {
  beforeAll(async () => {
    await stamp('f09');
  });

  it('releases dependents on a tentative answer, then blocks them again on rejection', () => {
    const decision = create('Glob-only matching?', '--type', 'decision');
    const dependent = create('Build the matcher', '--depends-on', decision);
    expect(readyIds()).not.toContain(decision);
    expect(readyIds()).not.toContain(dependent);

    expect(tbdFails(['review', 'request', decision])).toContain('needs an answer');
    expect(show(decision).status).toBe('open');

    tbd(['update', decision, '--answer', 'B: glob-only']);
    expect(readyIds()).not.toContain(dependent);

    tbd(['review', 'request', decision]);
    expect(readyIds()).toContain(dependent);
    expect(show(decision).approval).toEqual(
      expect.objectContaining({ answer: 'B: glob-only', by: 'decider' }),
    );

    expect(tbdFails(['update', decision, '--answer', 'C'])).toContain('reject or reopen it first');

    tbd(['review', 'reject', decision, '--reason', 'Needs auto-detection after all']);
    expect(show(decision).approval ?? null).toBeNull();
    expect(readyIds()).not.toContain(dependent);

    tbd(['update', decision, '--answer', 'C: keep auto-detection']);
    tbd(['review', 'request', decision]);
    tbd(['review', 'accept', decision]);
    expect(show(decision).status).toBe('closed');
    expect((show(decision).approval as { answer: string }).answer).toBe('C: keep auto-detection');
    expect(readyIds()).toContain(dependent);
  });

  it('closes as completed only with an answer; canceled needs none and releases', () => {
    const decision = create('Moot question', '--type', 'decision');
    const dependent = create('Waits on the moot question', '--depends-on', decision);
    expect(tbdFails(['close', decision])).toContain('needs an answer');
    tbd(['close', decision, '--as', 'canceled']);
    expect(readyIds()).toContain(dependent);
  });

  it('releases on a direct completed close, reblocks on reopen, and approves an explicit status update', () => {
    const decision = create('Which implementation?', '--type', 'decision');
    const dependent = create('Implement the choice', '--depends-on', decision);
    tbd(['update', decision, '--answer', 'B']);
    tbd(['close', decision]);
    expect(show(decision).approval).toMatchObject({ answer: 'B', by: 'decider' });
    expect(readyIds()).toContain(dependent);
    tbd(['reopen', decision]);
    expect(show(decision).approval ?? null).toBeNull();
    expect(readyIds()).not.toContain(dependent);
    tbd(['update', decision, '--status', 'closed']);
    expect(show(decision).approval).toMatchObject({ answer: 'B', by: 'decider' });
    expect(readyIds()).toContain(dependent);
  });

  it('refuses both bulk review commands before writing when a decision is unanswered', () => {
    const answered = create('Answered', '--type', 'decision');
    const unanswered = create('Unanswered', '--type', 'decision');
    tbd(['update', answered, '--answer', 'Yes']);
    expect(tbdFails(['update', answered, unanswered, '--review', 'pending'])).toContain(
      'needs an answer',
    );
    expect(show(answered).review ?? null).toBeNull();
    expect(tbdFails(['review', 'request', answered, unanswered])).toContain(unanswered);
    expect(show(answered).review ?? null).toBeNull();
  });

  it('closes on the edited answer from a file, ignoring supplied approval metadata', async () => {
    const decision = create('Question in a file', '--type', 'decision');
    tbd(['update', decision, '--answer', 'Earlier']);
    const path = join(repo, 'edited-decision.md');
    await writeFile(path, '---\nstatus: closed\nanswer: null\n---\n');
    expect(tbdFails(['update', decision, '--from-file', path])).toContain('needs an answer');
    expect(show(decision).status).toBe('open');
    await writeFile(path, '---\nstatus: closed\nanswer: Revised\napproval: {by: wrong}\n---\n');
    tbd(['update', decision, '--from-file', path]);
    expect(show(decision).approval).toMatchObject({ answer: 'Revised', by: 'decider' });
    expect(tbdFails(['update', decision, '--answer', 'New', '--dry-run'])).toContain(
      'reject or reopen',
    );
    tbd(['reopen', decision]);
    expect(show(decision).approval ?? null).toBeNull();
  });

  it('blocks again when an approved answer is edited outside the CLI', async () => {
    const decision = create('Edited by hand', '--type', 'decision');
    const dependent = create('Built on the hand-edited answer', '--depends-on', decision);
    tbd(['update', decision, '--answer', 'Original']);
    tbd(['review', 'request', decision]);
    expect(readyIds()).toContain(dependent);

    const issues = join(repo, '.git', 'tbd', 'data-sync-worktree', '.tbd', 'data-sync', 'issues');
    const file = join(issues, `${String(show(decision).id)}.md`);
    const text = await readFile(file, 'utf-8');
    expect(text).toMatch(/^answer: Original$/mu);
    // Only the top-level answer changes; the approval still names the original.
    await writeFile(file, text.replace(/^answer: Original$/mu, 'answer: Changed'));
    expect(readyIds()).not.toContain(dependent);
    expect(tbdFails(['review', 'accept', decision])).toMatch(/confirm/iu);
    expect(tbdFails(['close', decision])).toMatch(/confirm/iu);
    expect(tbdFails(['review', 'request', decision])).toContain('confirm');
    expect(tbdFails(['update', decision, '--review', 'pending'])).toContain('confirm');
    expect(tbdFails(['update', decision, '--type', 'task'])).toContain('before retyping');
    expect(tbdFails(['update', dependent, decision, '--type', 'chore'])).toContain(
      'before retyping',
    );
    expect(show(dependent).kind).toBe('task');
    tbd(['update', decision, '--add-label', 'needs-confirmation']);
    expect(show(decision).approval ?? null).toBeNull();
    expect(readyIds()).not.toContain(dependent);
    tbd(['update', decision, '--review', 'pending', '--answer', 'Changed']);
    expect(readyIds()).toContain(dependent);
    tbd(['review', 'accept', decision]);
    expect(show(decision).approval).toMatchObject({ answer: 'Changed' });

    const final = await readFile(file, 'utf-8');
    await writeFile(file, final.replace(/^answer: Changed$/mu, 'answer: Updated'));
    expect(tbdFails(['update', decision, '--status', 'closed'])).toContain('confirm');
    expect(readyIds()).not.toContain(dependent);
    tbd(['update', decision, '--status', 'closed', '--answer', 'Updated']);
    expect(readyIds()).toContain(dependent);

    const signed = await readFile(file, 'utf-8');
    try {
      for (const invalid of [
        signed.replace(/^answer: Updated$/mu, 'answer: ' + 'A'.repeat(2001)),
        signed.replace(/^ {2}at: .+$/mu, '  at: yesterday'),
      ]) {
        expect(invalid).not.toBe(signed);
        await writeFile(file, invalid);
        expect(tbdFails(['ready', '--json'])).toContain('Cannot read a complete issue store');
      }
    } finally {
      await writeFile(file, signed);
    }
  });
});

describe('decision surfaces', () => {
  beforeAll(async () => {
    await stamp('f09');
  });

  const listRow = (id: string) =>
    (
      JSON.parse(tbd(['list', '--all', '--type', 'decision', '--json'])) as {
        id: string;
        decision_state?: string;
        answer?: string;
      }[]
    ).find((row) => row.id === id);
  const undecided = () => (JSON.parse(tbd(['stats', '--json'])) as { undecided: number }).undecided;

  it('answers a decision three ways: propose, tentative, and final', () => {
    const before = undecided();
    const decision = create('Which matcher?', '--type', 'decision');
    const dependent = create('Build the chosen matcher', '--depends-on', decision);
    expect(undecided()).toBe(before + 1);
    expect(show(decision).decision_state).toBe('unanswered');
    expect(tbd(['show', decision])).toContain('# Decision: unanswered');

    tbd(['decide', decision, '--answer', 'A: globs', '--propose']);
    expect(show(decision).decision_state).toBe('proposed');
    expect(show(decision).approval ?? null).toBeNull();
    expect(readyIds()).not.toContain(dependent);
    expect(listRow(decision)).toEqual(
      expect.objectContaining({ decision_state: 'proposed', answer: 'A: globs' }),
    );
    expect(tbd(['list', '--type', 'decision'])).toContain('[decision: proposed]');

    tbd(['decide', decision, '--answer', 'A: globs', '--tentative']);
    expect(show(decision).decision_state).toBe('tentative');
    expect(readyIds()).toContain(dependent);
    expect(undecided()).toBe(before);

    tbd(['decide', decision, '--answer', 'A: globs', '--reason', 'Simplest to explain']);
    const closed = show(decision);
    expect(closed.decision_state).toBe('decided');
    expect(closed.close_reason).toBe('Simplest to explain');
    expect(closed.approval).toEqual(expect.objectContaining({ answer: 'A: globs', by: 'decider' }));
    expect(readyIds()).toContain(dependent);
  });

  it('closes a decision in one step and keeps the rows of other kinds unchanged', () => {
    const decision = create('Ship weekly?', '--type', 'decision');
    tbd(['decide', decision, '--answer', 'Yes']);
    expect(show(decision).decision_state).toBe('decided');

    const task = create('An ordinary task');
    expect(show(task)).not.toHaveProperty('decision_state');
    const taskRow = (JSON.parse(tbd(['list', '--json'])) as Record<string, unknown>[]).find(
      (row) => row.id === task,
    );
    expect(taskRow).not.toHaveProperty('decision_state');
  });

  it('refuses what would lose or misplace an answer', () => {
    const task = create('Not a question');
    expect(tbdFails(['decide', task, '--answer', 'Yes'])).toContain('not a decision');
    expect(tbdFails(['close', task, '--answer', 'Yes'])).toContain(
      'only a decision takes an answer',
    );
    expect(tbdFails(['review', 'request', task, '--answer', 'Yes'])).toContain(
      'only a decision takes an answer',
    );
    expect(show(task).status).toBe('open');

    const decision = create('Tabs or spaces?', '--type', 'decision');
    const other = create('Line length?', '--type', 'decision');
    expect(tbdFails(['decide', decision, '--answer', 'x', '--propose', '--tentative'])).toMatch(
      /cannot be used with/u,
    );
    expect(tbdFails(['decide', decision, '--answer', 'x', '--propose', '--reason', 'r'])).toContain(
      'final answer only',
    );
    expect(tbdFails(['close', decision, other, '--answer', 'x'])).toContain(
      'one decision at a time',
    );
    expect(tbdFails(['review', 'request', decision, other, '--answer', 'x'])).toContain(
      'one decision at a time',
    );

    tbd(['review', 'request', decision, '--answer', 'Spaces']);
    expect(show(decision).decision_state).toBe('tentative');
    expect(tbdFails(['review', 'request', decision, '--answer', 'Tabs'])).toContain(
      'the answer was not recorded',
    );
    expect(tbdFails(['close', decision, '--answer', 'Tabs'])).toContain(
      'reject or reopen it first',
    );
    expect(show(decision).answer).toBe('Spaces');

    tbd(['close', decision]);
    expect(tbdFails(['close', decision, '--answer', 'Tabs'])).toContain('already closed');
    expect(tbd(['close', decision, '--answer', 'Spaces'])).toContain('Closed');
  });

  it('reports a released-looking decision without an approved answer in doctor', async () => {
    const decision = create('Approved, then edited by hand', '--type', 'decision');
    tbd(['decide', decision, '--answer', 'Original', '--tentative']);
    const file = join(
      repo,
      '.git',
      'tbd',
      'data-sync-worktree',
      '.tbd',
      'data-sync',
      'issues',
      `${String(show(decision).id)}.md`,
    );
    const text = await readFile(file, 'utf-8');
    await writeFile(file, text.replace(/^answer: Original$/mu, 'answer: Edited'));
    expect(show(decision).decision_state).toBe('unapproved');
    expect(tbdFails(['decide', decision, '--answer', 'Original', '--propose'])).toContain(
      'reject its pending review',
    );
    expect(tbdFails(['decide', decision, '--answer', 'Edited', '--tentative'])).toContain(
      'reject its pending review',
    );
    expect(show(decision).decision_state).toBe('unapproved');
    expect(show(decision).answer).toBe('Edited');

    let output: string;
    try {
      output = tbd(['doctor']);
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string };
      output = `${failure.stdout ?? ''}${failure.stderr ?? ''}`;
    }
    expect(output).toContain('Decision approvals');
    expect(output).toContain('look released, but their dependents stay blocked');
    expect(output).toContain('pending review, answer not approved');
  });

  it('refuses to close a decision whose selected file has a different embedded ID', async () => {
    const selected = create('Selected answer', '--type', 'decision');
    const other = create('Other decision', '--type', 'decision');
    const issues = join(repo, '.git', 'tbd', 'data-sync-worktree', '.tbd', 'data-sync', 'issues');
    const selectedId = String(show(selected).id);
    const otherId = String(show(other).id);
    const file = join(issues, `${selectedId}.md`);
    const otherFile = join(issues, `${otherId}.md`);
    const before = await readFile(file, 'utf-8');
    const otherBefore = await readFile(otherFile, 'utf-8');
    const mismatched = before.replace(`id: ${selectedId}`, `id: ${otherId}`);
    expect(mismatched).not.toBe(before);
    await writeFile(file, mismatched);
    try {
      expect(tbdFails(['decide', selected, '--answer', 'Yes'])).toContain(
        'Issue file name does not match embedded ID',
      );
      expect(await readFile(file, 'utf-8')).toBe(mismatched);
      expect(await readFile(otherFile, 'utf-8')).toBe(otherBefore);
    } finally {
      await writeFile(file, before);
    }
  });

  it('recognizes idempotent answers only in the requested mode', () => {
    const decision = create('Status on a repeated answer', '--type', 'decision');
    tbd(['decide', decision, '--answer', 'Yes', '--tentative']);
    tbd(['decide', decision, '--answer', 'Yes', '--tentative']);
    expect(tbdFails(['decide', decision, '--answer', 'Yes', '--propose'])).toContain(
      'reject its pending review',
    );
    tbd(['close', decision, '--as', 'canceled']);
    expect(tbdFails(['decide', decision, '--answer', 'Yes'])).toContain('already closed');
    expect(show(decision).decision_state).toBe('moot');
  });

  it('keeps the decision annotation out of the body when show output is reused', async () => {
    const decision = create('Markdown fixture', '--type', 'decision');
    const path = join(repo, 'decision-round-trip.md');
    const body = 'An example:\n\n```yaml\nkind: example\n```';
    tbd(['update', decision, '--description', body]);
    try {
      const shown = tbd(['show', decision, '--no-parent']);
      expect(shown.match(/# Decision:/gu)).toHaveLength(1);
      await writeFile(path, shown);
      tbd(['update', decision, '--from-file', path]);
      expect(show(decision).description).toBe(body);
    } finally {
      await rm(path, { force: true });
    }
  });

  it('counts open decisions that still hold their dependents in prime', () => {
    expect(undecided()).toBeGreaterThan(0);
    expect(tbd(['prime'])).toMatch(/\| \d+ undecided/u);
  });
});
