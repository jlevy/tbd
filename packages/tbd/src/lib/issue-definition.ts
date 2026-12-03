/** Optional content for any bead. Stored values are validated only when opened. */

import { z } from 'zod';

export const MAX_DEFINITION_BYTES = 1024 * 1024;

export const IssueDefinitionSchema = z.discriminatedUnion('source', [
  z.looseObject({
    // A scalar after the literal block preserves trailing newlines in older writers.
    text: z.string(),
    source: z.literal('inline'),
  }),
  z.looseObject({
    source: z.literal('file'),
    path: z.string().min(1),
    branch: z.string().min(1).optional(),
  }),
]);

export type IssueDefinition = z.infer<typeof IssueDefinitionSchema>;
