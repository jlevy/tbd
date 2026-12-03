/** Shared definition options for ordinary bead commands. */

import {
  IssueDefinitionSchema,
  MAX_DEFINITION_BYTES,
  type IssueDefinition,
} from '../../lib/issue-definition.js';
import { readDefinitionFile, resolveDefinitionPath } from '../../file/issue-definition.js';
import { resolveBodyInput, type BodyInputState } from './body-input.js';
import { ValidationError } from './errors.js';

export interface DefinitionOptions {
  definition?: string;
  definitionPath?: string;
  definitionBranch?: string;
  clearDefinition?: boolean;
}

export function hasDefinitionOptions(options: DefinitionOptions): boolean {
  return (
    options.definition !== undefined ||
    options.definitionPath !== undefined ||
    options.definitionBranch !== undefined ||
    options.clearDefinition === true
  );
}

export async function authorDefinition(
  repo: string,
  options: DefinitionOptions,
  inputState: BodyInputState,
): Promise<IssueDefinition | null | undefined> {
  const { definition, definitionPath, definitionBranch, clearDefinition } = options;
  if (
    [definition !== undefined, definitionPath !== undefined, clearDefinition === true].filter(
      Boolean,
    ).length > 1
  ) {
    throw new ValidationError('Use one of --definition, --definition-path, or --clear-definition');
  }
  if (definitionBranch !== undefined && definitionPath === undefined) {
    throw new ValidationError('--definition-branch requires --definition-path');
  }
  if (clearDefinition) {
    return null;
  }
  if (definition !== undefined) {
    const text = (await resolveBodyInput(
      { name: '--definition', value: definition, maxBytes: MAX_DEFINITION_BYTES },
      inputState,
    ))!;
    validateInlineSize(text);
    return { text, source: 'inline' };
  }
  if (definitionPath !== undefined) {
    const path = await resolveDefinitionPath(repo, definitionPath, definitionBranch);
    return {
      source: 'file',
      path,
      ...(definitionBranch === undefined ? {} : { branch: definitionBranch }),
    };
  }
  return undefined;
}

function parseDefinition(value: unknown): IssueDefinition {
  const parsed = IssueDefinitionSchema.safeParse(value);
  if (!parsed.success) {
    throw new ValidationError('This bead has an unsupported or invalid definition');
  }
  return parsed.data;
}

function validateInlineSize(text: string): void {
  if (Buffer.byteLength(text) > MAX_DEFINITION_BYTES) {
    throw new ValidationError(`Definition exceeds ${MAX_DEFINITION_BYTES} bytes`);
  }
  if (Buffer.from(text, 'utf8').toString('utf8') !== text) {
    throw new ValidationError('Definition text must be well-formed Unicode');
  }
}

/** Validate an edited YAML value while preserving additional keys on recognized modes. */
export async function authorDefinitionFromFile(
  repo: string,
  value: unknown,
): Promise<IssueDefinition | null> {
  if (value === null) {
    return null;
  }
  const definition = parseDefinition(value);
  if (definition.source === 'inline') {
    if ('path' in definition || 'branch' in definition) {
      throw new ValidationError('An inline definition takes text only, with no path or branch');
    }
    const { text, ...rest } = definition;
    validateInlineSize(text);
    return { text, ...rest };
  }
  if ('text' in definition) {
    throw new ValidationError('A linked definition takes a path and optional branch');
  }
  await readDefinitionFile(repo, definition.path, definition.branch);
  return definition;
}

export async function readDefinition(repo: string, value: unknown): Promise<string> {
  if (value == null) {
    throw new ValidationError('This bead has no definition');
  }
  const definition = parseDefinition(value);
  if (definition.source === 'inline') {
    validateInlineSize(definition.text);
    return definition.text;
  }
  return readDefinitionFile(repo, definition.path, definition.branch);
}
