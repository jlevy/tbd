import { expect, it } from 'vitest';

import { mergeIssues } from '../src/file/git.js';
import { parseIssue, serializeIssue } from '../src/file/parser.js';
import { IssueDefinitionSchema } from '../src/lib/issue-definition.js';
import { ISSUE_FIELD_ORDER } from '../src/lib/schemas.js';
import { sortKeys, stringifyYaml } from '../src/utils/yaml-utils.js';
import { createTestIssue, testId, TEST_ULIDS } from './test-helpers.js';

const id = testId(TEST_ULIDS.ULID_1);

it('keeps an included document exact after an older writer rewrites metadata', () => {
  const text = '\uFEFF---\r\ntitle: Handoff\r\n---\r\n\r\n## Notes\r\n\r\n';
  const issue = parseIssue(
    serializeIssue(
      createTestIssue({ id, title: 'Artifact bead', definition: { text, source: 'inline' } }),
    ),
  );
  const { description, notes, ...metadata } = issue;
  expect(description).toBeUndefined();
  expect(notes).toBeUndefined();
  // Older f09 writers preserve unknown keys and sort them after known metadata.
  const priorOrder = ISSUE_FIELD_ORDER.filter((key) => key !== 'definition');
  const yaml = stringifyYaml(sortKeys({ ...metadata, title: 'Edited' }, priorOrder), {
    lineWidth: 0,
    nullStr: 'null',
    sortMapEntries: false,
  });
  const rewritten = parseIssue(`---\n${yaml.trim()}\n---\n`);
  expect(rewritten.definition).toEqual({ text, source: 'inline' });

  // YAML uses a literal block for Unix line breaks; its final blank lines are data.
  const lfText = '## Notes\n\n---\n\n';
  const lf = stringifyYaml(
    sortKeys({ ...metadata, definition: { text: lfText, source: 'inline' } }, priorOrder),
    {
      lineWidth: 0,
      nullStr: 'null',
      sortMapEntries: false,
    },
  );
  expect(parseIssue(`---\n${lf.trim()}\n---\n`).definition).toEqual({
    text: lfText,
    source: 'inline',
  });
});

it('preserves unfamiliar definitions and merges each definition as one value', () => {
  const unknown = { source: 'future', ref: { key: 'elsewhere' } };
  const base = createTestIssue({
    id,
    title: 'Artifact bead',
    definition: { source: 'inline', text: 'Base' },
  });
  const ours = {
    ...base,
    updated_at: '2026-12-02T01:00:00.000Z',
    definition: { source: 'file', path: 'notice', branch: 'old' },
  };
  const theirs = { ...base, updated_at: '2026-12-02T02:00:00.000Z', definition: unknown };
  expect(parseIssue(serializeIssue(theirs)).definition).toEqual(unknown);
  expect(IssueDefinitionSchema.safeParse(unknown).success).toBe(false);
  const result = mergeIssues(base, ours, theirs);
  expect(result.merged.definition).toEqual(unknown);
});
