/** `--answer`: the text a decision's dependents proceed on once someone approves it. */

import { decisionState } from '../../lib/issue-review.js';
import type { Issue } from '../../lib/types.js';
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

/** Check the selected snapshot inside the same lock as the underlying mutation. */
export function validateDecideTransition(
  issue: Issue,
  mode: 'propose' | 'tentative' | 'final',
  answer: string | undefined,
  displayId: string,
): void {
  const state = decisionState(issue);
  if (state === null) {
    throw refusalFor(displayId, `is a ${issue.kind}, not a decision; use tbd close for other work`);
  }

  const sameAnswer = issue.answer?.trim() === answer;
  if (issue.status === 'closed' && !(mode === 'final' && state === 'decided' && sameAnswer)) {
    throw refusalFor(displayId, 'already closed; reopen it before recording an answer');
  }
  if (issue.review !== 'pending') {
    return;
  }
  if (mode === 'propose') {
    throw refusalFor(displayId, 'reject its pending review before proposing an answer');
  }
  if (mode === 'tentative' && !(state === 'tentative' && sameAnswer)) {
    throw refusalFor(displayId, 'reject its pending review before recording a tentative answer');
  }
}
