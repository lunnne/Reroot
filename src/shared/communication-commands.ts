import { z } from 'zod';
import { languages } from './cv';
import { communicationDocument, communicationTypes, storedCommunication } from './communication';

/**
 * Command for append-only communication drafts. The server re-validates every document against the
 * owner's current records; the client cannot store a company, role, date from the tracker or fact
 * text of its own. Nothing here sends, schedules or notifies.
 */
export { storedCommunication };

export const communicationSave = z.strictObject({
  action: z.literal('communication_save'),
  applicationId: z.uuid(),
  language: z.enum(languages),
  kind: z.enum(communicationTypes),
  document: communicationDocument,
  reviewed: z.boolean(),
  /** The newest version the client saw for this application, language and kind (0 for none). */
  expectedSeq: z.int().min(0).max(1000),
});
