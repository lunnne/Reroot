import { z } from 'zod';
import { languages } from './cv';
import { starDocument, storedInterview } from './interview';

/**
 * Command for append-only STAR practice answers. The server re-validates every document against
 * the owner's current records; the client cannot store a question, requirement or fact text of its
 * own. Nothing here records audio, contacts anyone or sends anything.
 */
export { storedInterview };

export const interviewSave = z.strictObject({
  action: z.literal('interview_save'),
  applicationId: z.uuid(),
  language: z.enum(languages),
  kind: z.literal('star_answer'),
  document: starDocument,
  reviewed: z.boolean(),
  /** The newest version the client saw for this question (0 for none). */
  expectedSeq: z.int().min(0).max(1000),
});
