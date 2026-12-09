import { z } from 'zod';
import { connectionEdit, reviewDecisions, storedConnection } from './connections';

/**
 * Commands for durable connection reviews. The command never carries a proposal: it names one by
 * its key and the server recomputes the proposal from the owner's current records. A client can
 * therefore not store text, evidence, quotes or a basis of its own.
 */
export { storedConnection };

export const connectionReviewCommand = z.strictObject({
  action: z.literal('connection_review'),
  // The proposal key shown on the page (connectionKey).
  key: z.string().min(1).max(80),
  decision: z.enum(reviewDecisions),
  // Only with decision 'corrected': the owner's own wording, checked like any proposal.
  edit: connectionEdit.optional(),
});
export const connectionReviewClear = z.strictObject({
  action: z.literal('connection_review_clear'),
  id: z.uuid(),
});
