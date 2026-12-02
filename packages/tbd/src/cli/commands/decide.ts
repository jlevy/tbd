/**
 * `tbd decide <id> --answer "…" [--propose | --tentative] [--reason "…"]`: answer a
 * decision.
 *
 * A thin wrapper over the transitions the `--answer` flags already provide, so it cannot
 * drift from them:
 *
 * - With neither flag the answer is final: `tbd close <id> --answer`, which closes the
 *   decision as completed and records the approval its dependents are released on.
 * - `--tentative`: `tbd review request <id> --answer`. The approved answer goes up for
 *   review, and its dependents may proceed on it.
 * - `--propose`: `tbd update <id> --answer`. The answer is recorded and nothing is
 *   approved, so its dependents keep waiting.
 *
 * Unlike those commands, it refuses a bead whose kind takes no answer. See
 * docs/project/specs/active/plan-2026-11-30-decision-beads-and-review-state.md.
 */

import { Command, Option } from 'commander';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, ValidationError } from '../lib/errors.js';
import { loadDataContext } from '../lib/data-context.js';
import { resolveIssueId } from '../lib/id-suggestions.js';
import { parseAnswerOption } from '../lib/decision-answer.js';
import { readIssue } from '../../file/storage.js';
import { formatDisplayId } from '../../lib/ids.js';
import { traitsFor } from '../../lib/kinds.js';
import { CloseHandler } from './close.js';
import { ReviewHandler } from './review.js';
import { UpdateHandler } from './update.js';

interface DecideOptions {
  answer: string;
  propose?: boolean;
  tentative?: boolean;
  reason?: string;
}

class DecideHandler extends BaseCommand {
  constructor(private readonly command: Command) {
    super(command);
  }

  async run(id: string, options: DecideOptions): Promise<void> {
    const answer = parseAnswerOption(options.answer);
    if (options.reason !== undefined && (options.propose || options.tentative)) {
      throw new ValidationError(
        '--reason is the close reason, so it goes with a final answer only. Put the ' +
          'rationale in the description.',
      );
    }

    await this.execute(async () => {
      const tbdRoot = await requireInit();
      const { dataSyncDir, mapping, config } = await loadDataContext(tbdRoot);
      const internalId = resolveIssueId(id, mapping, config.display.id_prefix);
      const issue = await readIssue(dataSyncDir, internalId);
      if (!traitsFor(issue.kind).answerable) {
        throw new ValidationError(
          `${formatDisplayId(issue.id, mapping, config.display.id_prefix)} is a ${issue.kind}, ` +
            'not a decision: tbd decide records the answer to a decision. Close other ' +
            'work with tbd close.',
        );
      }
    }, 'Failed to decide');

    if (options.propose) {
      await new UpdateHandler(this.command).run([id], { answer });
    } else if (options.tentative) {
      await new ReviewHandler(this.command, 'request').run([id], { answer });
    } else {
      await new CloseHandler(this.command).run([id], { answer, reason: options.reason });
    }
  }
}

export const decideCommand = new Command('decide')
  .description('Answer a decision: final by default (closes it), or --tentative / --propose')
  .argument('<id>', 'Decision ID')
  .requiredOption('--answer <text>', 'The answer its dependents proceed on')
  .addOption(
    new Option('--propose', 'Record the answer only; its dependents keep waiting').conflicts(
      'tentative',
    ),
  )
  .addOption(
    new Option(
      '--tentative',
      'Approve the answer for review; its dependents may proceed meanwhile',
    ).conflicts('propose'),
  )
  .option('--reason <text>', 'Close reason, with a final answer')
  .action(async (id: string, options: DecideOptions, command: Command) => {
    await new DecideHandler(command).run(id, options);
  });
