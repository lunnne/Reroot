import { z } from 'zod';
import { languages } from './cv';
import { materialKinds, materialSchema, storedMaterial } from './materials';

/**
 * Command for append-only motivation-letter and application-email versions. The server
 * re-validates every document against the owner's current records, so the client cannot store a
 * company, position, requirement, fact text or attachment of its own.
 */
export { storedMaterial };

export const materialSave = z.strictObject({
  action: z.literal('material_save'),
  applicationId: z.uuid(),
  language: z.enum(languages),
  kind: z.enum(materialKinds),
  document: materialSchema,
  /** True only when the owner reviewed this exact text. The server refuses it if the text is not ready. */
  reviewed: z.boolean(),
  /** The newest version the client saw for this application, language and kind (0 for none). */
  expectedSeq: z.int().min(0).max(1000),
});
