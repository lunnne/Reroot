import { z } from 'zod';
import { documentSchema, entryInput, languages, masterEntry, storedVersion, variants } from './cv';

/**
 * Commands for the master record and append-only document versions. The server re-validates every
 * document against the owner's current records, so the client cannot store a title, employer,
 * date, fact text or recipient of its own.
 */
export { masterEntry, storedVersion };

export const masterEntrySave = z.strictObject({
  action: z.literal('master_entry_save'),
  /** Present to edit an existing entry. */
  id: z.uuid().optional(),
  entry: entryInput,
});
export const masterEntryDelete = z.strictObject({
  action: z.literal('master_entry_delete'),
  id: z.uuid(),
});
export const documentSave = z.strictObject({
  action: z.literal('document_save'),
  applicationId: z.uuid().nullable(),
  language: z.enum(languages),
  documentType: z.enum(['cv', 'letter']),
  variant: z.enum(variants),
  document: documentSchema,
  /** True only when the owner reviewed this exact text. The server refuses it if the text is not ready. */
  reviewed: z.boolean(),
  /** The newest version the client saw for this scope (0 for none). A newer one is a conflict. */
  expectedSeq: z.int().min(0).max(1000),
});
