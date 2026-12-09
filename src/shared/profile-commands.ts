import { z } from 'zod';
import { languages } from './cv';
import { profileKinds, profileSchema, storedProfile } from './profiles';

/**
 * Command for append-only profile and portfolio versions. The server re-validates every document
 * against the owner's current records; the client cannot store a title, employer, date or fact
 * text of its own. Nothing here publishes, uploads or contacts a platform.
 */
export { storedProfile };

export const profileSave = z.strictObject({
  action: z.literal('profile_save'),
  language: z.enum(languages),
  kind: z.enum(profileKinds),
  document: profileSchema,
  reviewed: z.boolean(),
  /** The newest version the client saw for this scope, language and kind (0 for none). */
  expectedSeq: z.int().min(0).max(1000),
});
