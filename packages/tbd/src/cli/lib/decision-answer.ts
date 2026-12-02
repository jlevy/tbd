/** `--answer`: the text a decision's dependents proceed on once someone approves it. */

import { ANSWER_MAX_LENGTH } from '../../lib/schemas.js';
import { ValidationError } from './errors.js';

/** Read `--answer` strictly: nonblank, within the stored limit, trimmed. */
export function parseAnswerOption(raw: string): string {
  const answer = raw.trim();
  if (answer === '') {
    throw new ValidationError('--answer needs text: the answer to record');
  }
  if (answer.length > ANSWER_MAX_LENGTH) {
    throw new ValidationError(
      `--answer is ${answer.length} characters; the limit is ${ANSWER_MAX_LENGTH}. ` +
        'Put options and rationale in the description.',
    );
  }
  return answer;
}

/** An answer belongs to one decision, so `--answer` refuses a list of IDs. */
export function requireOneIdForAnswer(ids: readonly string[]): void {
  if (ids.length > 1) {
    throw new ValidationError(
      '--answer applies to one decision at a time: an answer belongs to a single question',
    );
  }
}

/** The message of a refusal about one bead, with its ID in front. */
export function refusalFor(displayId: string, refusal: string): ValidationError {
  return new ValidationError(`${displayId}: ${refusal}`);
}
