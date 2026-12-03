/**
 * The kind registry is the only place the kind list is spelled out. These tests pin the
 * consumers that derive from it, so a kind added to the registry reaches every surface
 * and a separate copy of the list fails here instead of drifting.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { KNOWN_KINDS, isKnownKind, kindsInDisplayOrder } from '../src/lib/kinds.js';
import { computeIssueStats } from '../src/lib/issue-stats.js';
import { IssueKind, IssueSchema, KnownIssueKind } from '../src/lib/schemas.js';
import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { createTestIssue, testId, TEST_ULIDS } from './test-helpers.js';

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

describe('kind registry', () => {
  it('lists the kinds in display order', () => {
    expect(KNOWN_KINDS).toEqual([
      'bug',
      'feature',
      'task',
      'epic',
      'chore',
      'decision',
      'review',
      'handoff',
    ]);
  });

  it('is the source of the enum the CLI validates typed kinds against', () => {
    expect(KnownIssueKind.options).toEqual([...KNOWN_KINDS]);
  });

  it('recognizes exactly the registered kinds', () => {
    for (const kind of KNOWN_KINDS) {
      expect(isKnownKind(kind)).toBe(true);
    }
    expect(isKnownKind('question')).toBe(false);
    expect(isKnownKind('')).toBe(false);
  });

  it('gives stats a counter for every known kind', () => {
    const stats = computeIssueStats([]);
    expect(Object.keys(stats.byKindActive)).toEqual([...KNOWN_KINDS]);
    expect(Object.keys(stats.byKindClosed)).toEqual([...KNOWN_KINDS]);
  });

  it('orders known kinds first, then the other kinds present, alphabetically', () => {
    expect(kindsInDisplayOrder(['zeta', 'task', 'alpha', 'bug'])).toEqual([
      ...KNOWN_KINDS,
      'alpha',
      'zeta',
    ]);
  });

  it('leaves the web type chooser to the registry instead of static options', () => {
    const html = readFileSync(join(packageRoot, 'src/web/index.html'), 'utf8');
    const chooser = /<select[^>]*id="type"[^>]*>([\s\S]*?)<\/select>/u.exec(html);
    expect(chooser, 'index.html has a select#type').not.toBeNull();
    const values = [...(chooser?.[1] ?? '').matchAll(/<option value="([^"]*)"/gu)].map(
      (match) => match[1],
    );
    expect(values).toEqual(['']);
  });
});

describe('kind is open-valued (f09)', () => {
  it('stores any nonempty kind as written and round-trips it', () => {
    const issue = createTestIssue({
      id: testId(TEST_ULIDS.ULID_1),
      title: 'Ask first',
      kind: 'question',
    });
    const parsed = parseIssue(serializeIssue(IssueSchema.parse(issue)));
    expect(parsed.kind).toBe('question');
    expect(IssueKind.safeParse('').success).toBe(false);
  });

  it('counts a kind it does not know instead of producing NaN', () => {
    const stats = computeIssueStats([
      createTestIssue({ id: testId(TEST_ULIDS.ULID_1), title: 'Open one', kind: 'question' }),
      createTestIssue({
        id: testId(TEST_ULIDS.ULID_2),
        title: 'Closed one',
        kind: 'question',
        status: 'closed',
        closed_at: '2026-12-01T00:00:00.000Z',
      }),
    ]);
    expect(stats.byKindActive.question).toBe(1);
    expect(stats.byKindClosed.question).toBe(1);
  });

  it('counts kinds named like object properties as kinds', () => {
    const named = ['constructor', '__proto__', 'toString'];
    const stats = computeIssueStats(
      named.map((kind, index) =>
        createTestIssue({
          id: testId([TEST_ULIDS.ULID_1, TEST_ULIDS.ULID_2, TEST_ULIDS.ULID_3][index]!),
          title: kind,
          kind,
        }),
      ),
    );
    const wire = JSON.parse(JSON.stringify(stats)) as typeof stats;
    for (const kind of named) {
      expect(wire.byKindActive[kind]).toBe(1);
      expect(wire.byKindClosed[kind]).toBe(0);
    }
  });
});
