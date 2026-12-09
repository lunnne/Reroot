import { z } from 'zod';
import { applicationFields, applicationSchema } from './applications';
import {
  briefingSchedule,
  DEFAULT_BRIEFING_SCHEDULE,
} from './briefing-schedule';
import { draftFields, draftSchema, draftSlot } from './preparation';
import { identityBasis, identityItem } from './identity';
import {
  identityClear,
  identityRevalidate,
  identityReject,
  identityReviewRow,
  marketFamilyDelete,
  marketFamilyRow,
  marketFamilySave,
  marketRevalidate,
} from './memory';
import { connectionReviewClear, connectionReviewCommand, storedConnection } from './connection-commands';
import { materialSave, storedMaterial } from './material-commands';
import { profileSave, storedProfile } from './profile-commands';
import { interviewSave, storedInterview } from './interview-commands';
import { communicationSave, storedCommunication } from './communication-commands';
import { documentSave, masterEntry, masterEntryDelete, masterEntrySave, storedVersion } from './cv-commands';
import {
  growthScope,
  learningDetails,
  learningFields,
  learningReference,
  learningTask,
  newTaskStatus,
  skillLabel,
  taskStatus,
} from './growth';

export const kinds = [
  'objective',
  'education',
  'employment',
  'achievement',
  'project',
  'technical',
  'transferable',
  'language',
  'certification',
  'interest',
  'industry',
  'environment',
  'location',
  'hours',
  'salary',
  'transition',
  'unwanted',
] as const;
export const modes = ['fact', 'mandatory', 'preferred', 'explore'] as const;
export const factInput = z.strictObject({
  kind: z.enum(kinds),
  mode: z.enum(modes),
  text: z.string().trim().min(1).max(2000),
  quote: z.string().max(2000),
  source: z.enum(['manual', 'cv', 'interview']),
});
export const factSchema = factInput.extend({ id: z.uuid() });
export type Fact = z.infer<typeof factSchema>;
export const turnSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  skipped: z.boolean(),
});
export type Turn = z.infer<typeof turnSchema>;
export const requirement = z.object({
  quote: z.string().min(1).max(2000),
  kind: z.enum(['mandatory', 'preferred', 'responsibility', 'unclear']),
});
export const review = z.object({
  quote: z.string().min(1),
  status: z.enum(['met', 'partial', 'gap', 'unknown']),
  evidenceIds: z.array(z.uuid()).max(24),
});
export const sourceUrl = z.union([
  z.literal(''),
  z
    .url({ protocol: /^https$/ })
    .max(2000)
    .refine((v) => {
      const u = new URL(v);
      return !u.username && !u.password;
    }),
]);
const reviewedRequirement = review.extend({
  kind: requirement.shape.kind.optional(),
  reason: z.string().max(2000).optional(),
});
export const jobInput = z.strictObject({
  title: z.string().trim().min(1).max(250),
  company: z.string().trim().max(250),
  url: sourceUrl,
  description: z.string().trim().min(1).max(32000),
});
export const jobSchema = jobInput.extend({
  id: z.uuid(),
  collected: z.string(),
  disposition: z.enum(['open', 'saved', 'dismissed']),
  feedback: z.string().max(1000),
  requirements: z.array(requirement),
  reviews: z.array(reviewedRequirement),
  profileKey: z.string(),
  reviewRevision: z.int().nonnegative().optional(),
  constraints: z.array(
    z.object({ id: z.uuid(), status: z.enum(['met', 'gap', 'unknown']) }),
  ),
});
export type Job = z.infer<typeof jobSchema>;
export const insightSchema = z.object({
  points: z
    .array(
      z.object({
        title: z.string(),
        description: z.string(),
        ids: z.array(z.string()).min(1),
        skill: z.string(),
        value: z.string(),
        limit: z.string(),
        application: z.string(),
      }),
    )
    .max(12),
  directions: z
    .array(
      z.object({
        title: z.string(),
        band: z.enum(['ready', 'stretch', 'future']),
        ids: z.array(z.string()).min(1),
        reason: z.string(),
        uncertainty: z.string(),
        development: z.string(),
        de: z.string(),
        en: z.string(),
      }),
    )
    .max(12),
});
export type Insights = z.infer<typeof insightSchema>;
export const journalSchema = z.object({
  revision: z.number(),
  profileRevision: z.int().nonnegative().default(0),
  profileKey: z.string(),
  facts: z.array(factSchema),
  turns: z.array(turnSchema),
  jobs: z.array(jobSchema),
  applications: z.array(applicationSchema).default([]),
  drafts: z.array(draftSchema).default([]),
  briefingSchedule: briefingSchedule.default(DEFAULT_BRIEFING_SCHEDULE),
  growthScope: z.array(growthScope).default([]),
  identityReviews: z.array(identityReviewRow).default([]),
  marketFamilies: z.array(marketFamilyRow).default([]),
  connectionReviews: z.array(storedConnection).default([]),
  masterEntries: z.array(masterEntry).default([]),
  documentVersions: z.array(storedVersion).default([]),
  materialVersions: z.array(storedMaterial).default([]),
  profileVersions: z.array(storedProfile).default([]),
  interviewVersions: z.array(storedInterview).default([]),
  communicationVersions: z.array(storedCommunication).default([]),
  learningTasks: z.array(learningTask).default([]),
  insights: insightSchema,
  usage: z.object({
    spent: z.number(),
    held: z.number(),
    aiConfigured: z.boolean(),
  }),
});
export type Journal = z.infer<typeof journalSchema>;
const id = z.uuid();
export const commandSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('fact'),
    id: id.optional(),
    fact: factInput,
  }),
  z.strictObject({ action: z.literal('remove'), id }),
  // The owner's explicit review of one proposed identity item. The server re-checks the item
  // against the owner's current records and stores only the owner's own wording.
  z.strictObject({
    action: z.literal('identity_confirm'),
    item: identityItem,
    basis: identityBasis.pick({ profileKey: true, profileRevision: true }),
    kind: z.enum(kinds),
    text: z.string().trim().min(1).max(2000),
    reviewed: z.literal(true),
  }),
  identityReject,
  identityClear,
  identityRevalidate,
  marketFamilySave,
  marketFamilyDelete,
  marketRevalidate,
  connectionReviewCommand,
  connectionReviewClear,
  masterEntrySave,
  masterEntryDelete,
  documentSave,
  materialSave,
  profileSave,
  interviewSave,
  communicationSave,
  z.strictObject({
    action: z.literal('turn'),
    question: z.string().min(1).max(500),
    answer: z.string().trim().max(2000),
    skipped: z.boolean(),
  }),
  z.strictObject({ action: z.literal('job'), job: jobInput }),
  z.strictObject({
    action: z.literal('review'),
    id,
    reviews: z.array(reviewedRequirement).max(120),
    constraints: jobSchema.shape.constraints.max(100),
  }),
  z.strictObject({ action: z.literal('application_create'), job: id }),
  z.strictObject({
    action: z.literal('application_update'),
    id,
    ...applicationFields,
    correction: z.boolean().default(false),
  }),
  z.strictObject({
    action: z.literal('application_remove'),
    id,
    confirm: z.literal(true),
  }),
  z.strictObject({
    action: z.literal('draft_save'),
    ...draftFields,
    reviewConfirmed: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('draft_remove'),
    ...draftSlot,
    confirm: z.literal(true),
  }),
  z.strictObject({
    action: z.literal('briefing_schedule'),
    settings: briefingSchedule,
    confirmSearch: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('growth_select'),
    jobId: id,
    selected: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('growth_label'),
    jobId: id,
    quote: learningReference.quote,
    label: skillLabel.nullable(),
  }),
  z.strictObject({
    action: z.literal('learning_create'),
    ...learningReference,
    ...learningDetails,
    status: newTaskStatus,
  }),
  z.strictObject({
    action: z.literal('learning_update'),
    id,
    ...learningFields,
    status: taskStatus,
  }),
  z.strictObject({
    action: z.literal('learning_remove'),
    id,
    confirm: z.literal(true),
  }),
  z.strictObject({
    action: z.literal('disposition'),
    id,
    status: jobSchema.shape.disposition,
    feedback: z.string().max(1000),
  }),
]);
export type Command = z.infer<typeof commandSchema>;
export const commandEnvelope = z.strictObject({
  revision: z.int().nonnegative(),
  command: commandSchema,
});
export const researchSchema = z.object({
  title: z.string(),
  company: z.string(),
  url: sourceUrl,
  location: z.string(),
  excerpt: z.string(),
  sourceId: z.string().max(300).optional(),
  posted: z.string().max(40).optional(),
  // Other sources that returned the exact same vacancy URL; kept so every attribution survives.
  alsoAt: z
    .array(
      z.object({
        provider: z.enum(['arbeitnow', 'adzuna']),
        sourceId: z.string().max(300).optional(),
        url: sourceUrl,
      }),
    )
    .max(5)
    .optional(),
});
export const providerSchema = z.enum(['arbeitnow', 'adzuna']);
export type Provider = z.infer<typeof providerSchema>;
export const providerStatus = z.object({
  providers: z.array(z.object({ id: providerSchema, enabled: z.boolean() })),
});
export const coverageSchema = z.object({
  pagesSearched: z.number().int().min(0),
  maxPages: z.number().int().min(1),
  recordsScanned: z.number().int().min(0),
  duplicatesRemoved: z.number().int().min(0),
  matched: z.number().int().min(0),
  returned: z.number().int().min(0),
  skipped: z.number().int().min(0).optional(),
  providerTotal: z.number().int().min(0).optional(),
  status: z.enum(['complete', 'limit', 'partial']),
  stop: z.enum([
    'end',
    'page_limit',
    'record_limit',
    'byte_limit',
    'deadline',
    'error',
    'invalid_next',
    'repeated',
  ]),
});
export const feedSchema = z.object({
  provider: providerSchema,
  items: z.array(researchSchema),
  collected: z.string(),
  coverage: coverageSchema,
});
export type Feed = z.infer<typeof feedSchema>;
export const sourceOutcome = z.object({
  provider: providerSchema,
  status: z.enum(['ok', 'partial', 'empty', 'failed', 'disabled']),
  error: z.string().max(60).optional(),
  collected: z.string().optional(),
  items: z.array(researchSchema),
  returned: z.number().int().min(0),
  coverage: coverageSchema.optional(),
});
export const unifiedSchema = z.object({
  mode: z.literal('all'),
  // Terms for combined re-ranking are unclear, so results stay in separate provider groups.
  ordering: z.literal('grouped'),
  collected: z.string(),
  sources: z.array(sourceOutcome).max(4),
  counts: z.object({
    sourceReturned: z.number().int().min(0),
    duplicatesMerged: z.number().int().min(0),
    displayed: z.number().int().min(0),
  }),
});
export type Unified = z.infer<typeof unifiedSchema>;
export type SourceOutcome = z.infer<typeof sourceOutcome>;
