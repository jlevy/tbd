/**
 * The kind registry is the one place the kind list is spelled out. These tests pin the
 * consumers that used to carry their own copies, so a kind added to the registry reaches
 * every surface and a copy reintroduced elsewhere fails here instead of drifting.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { KNOWN_KINDS, isKnownKind } from '../src/lib/kinds.js';
import { computeIssueStats } from '../src/lib/issue-stats.js';
import { IssueKind } from '../src/lib/schemas.js';

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

describe('kind registry', () => {
  it('lists the kinds in display order', () => {
    expect(KNOWN_KINDS).toEqual(['bug', 'feature', 'task', 'epic', 'chore']);
  });

  it('is the source of the issue schema enum', () => {
    expect(IssueKind.options).toEqual([...KNOWN_KINDS]);
  });

  it('recognizes exactly the registered kinds', () => {
    for (const kind of KNOWN_KINDS) {
      expect(isKnownKind(kind)).toBe(true);
    }
    expect(isKnownKind('decision')).toBe(false);
    expect(isKnownKind('')).toBe(false);
  });

  it('gives stats a counter for every kind and no others', () => {
    const stats = computeIssueStats([]);
    expect(Object.keys(stats.byKindActive)).toEqual([...KNOWN_KINDS]);
    expect(Object.keys(stats.byKindClosed)).toEqual([...KNOWN_KINDS]);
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
