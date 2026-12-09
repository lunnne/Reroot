import { z } from 'zod';
import {
  IDENTITY_VERSION,
  identityBasis,
  identityItem,
  statuses,
  type IdentityItem,
} from './identity';
import {
  categories,
  origins,
  relations,
  requirementKinds,
  roleTerm,
  skillKey,
  type Correction,
  type RoleFamily,
} from './market';

/**
 * Durable identity reviews and market memory (issue #34): the owner's decisions, stored with
 * exact evidence references. Computed results (counts, proposals) are never stored. The server
 * validates every command again; nothing here is authority by itself.
 */
export const MAX_FAMILIES = 20;
export const MAX_SAMPLE = 50;
export const MAX_CORRECTIONS = 400;

const basis = identityBasis.pick({ profileKey: true, profileRevision: true });

// ---------------------------------------------------------------------------------------
// Identity reviews
// ---------------------------------------------------------------------------------------

export const reviewDecisions = ['confirmed', 'corrected', 'rejected'] as const;

/** The key that decides whether a stored review hides a proposal. Same on server and client. */
/** Short non-cryptographic fingerprint (cyrb53) of the cited evidence set. An identity key, not a secret. */
export function evidenceTag(ids: readonly string[]) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const ch of [...ids].sort().join(',')) {
    const c = ch.charCodeAt(0);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
/** Skill key (or dimension) plus the evidence set: a different cited set is a different proposal. */
export const identitySlot = (item: Pick<IdentityItem, 'status' | 'skillKey' | 'dimension' | 'factIds'>) =>
  item.status === 'unknown'
    ? `dimension:${item.dimension ?? ''}`
    : (item.skillKey ?? '') + (item.factIds.length ? '#' + evidenceTag(item.factIds) : '');
/** The owner's source for an item: its own source, else the first cited confirmed fact. */
export function sourceRef(item: Pick<IdentityItem, 'source' | 'factIds'>) {
  if (item.source) return item.source;
  const id = item.factIds[0];
  return id ? { type: 'fact' as const, id } : undefined;
}
export const reviewKey = (item: IdentityItem) => {
  const source = sourceRef(item);
  return [item.status, source?.type ?? '', source?.id ?? '', identitySlot(item), item.quote ?? ''].join('\u0001');
};

export const identityReject = z.strictObject({
  action: z.literal('identity_reject'),
  item: identityItem,
  basis,
});
/** The owner re-states which confirmed facts an incomplete (older) interpretation review rests on. */
export const identityRevalidate = z.strictObject({
  action: z.literal('identity_review_revalidate'),
  id: z.uuid(),
  factIds: z.array(z.uuid()).min(1).max(6),
  basis,
});
export const identityClear = z.strictObject({
  action: z.literal('identity_review_clear'),
  id: z.uuid(),
});

/** What the page reads back. `current` is false when the cited evidence changed since. */
export const identityReviewRow = z.strictObject({
  id: z.uuid(),
  status: z.enum(statuses),
  decision: z.enum(reviewDecisions),
  source: z.strictObject({ type: z.enum(['fact', 'turn']), id: z.string() }),
  slot: z.string(),
  quote: z.string(),
  factId: z.string().nullable(),
  version: z.string(),
  profileRevision: z.int().nonnegative(),
  createdAt: z.string(),
  current: z.boolean(),
  // The cited confirmed facts, as recorded at decision time. Empty for reviews that cite none or
  // were stored before evidence was recorded (nothing is invented for those).
  evidence: z.array(z.strictObject({ factId: z.string(), current: z.boolean() })).max(6),
  evidenceRecorded: z.boolean(),
  // verified: source, evidence chain and rule version all check out now. incomplete: an
  // interpretation stored before its evidence was recorded (never reconstructed). changed: the
  // source, a cited fact or the rule version no longer matches.
  trust: z.enum(['verified', 'incomplete', 'changed']),
  detail: z.strictObject({
    text: z.string(),
    skillKey: z.string().nullable(),
    skillLabel: z.string().nullable(),
    dimension: z.string().nullable(),
    explanation: z.string(),
    limitation: z.string(),
    followUp: z.string(),
  }),
});
export type IdentityReviewRow = z.infer<typeof identityReviewRow>;

export const reviewDetail = (item: IdentityItem): IdentityReviewRow['detail'] => ({
  text: item.text,
  skillKey: item.skillKey,
  skillLabel: item.skillLabel,
  dimension: item.dimension,
  explanation: item.explanation,
  limitation: item.limitation,
  followUp: item.followUp,
});

const rowKey = (r: Pick<IdentityReviewRow, 'status' | 'source' | 'slot' | 'quote'>) =>
  [r.status, r.source.type, r.source.id, r.slot, r.quote].join('');

/** True when a stored review still describes the proposal: same evidence, same meaning. */
export const hides = (reviews: IdentityReviewRow[], item: IdentityItem) =>
  reviews.some((r) => r.current && rowKey(r) === reviewKey(item));

export const IDENTITY_REVIEW_VERSION = IDENTITY_VERSION;

// ---------------------------------------------------------------------------------------
// Market memory
// ---------------------------------------------------------------------------------------

const familyName = z.string().trim().min(1).max(80);
export const marketObservationInput = z.strictObject({
  jobId: z.uuid(),
  quote: z.string().min(1).max(2000),
  kind: z.enum(requirementKinds),
  category: z.enum(categories),
  skillKey: skillKey.nullable(),
  skillLabel: z.string().trim().max(80).nullable(),
  origin: z.enum(origins),
  confirmed: z.boolean(),
  ignored: z.boolean(),
  // The job review revision the owner saw when making (or last confirming) this label. The server
  // compares it with the job: a label made against an older review is refused, and a saved label
  // that is already stale is kept as it is (still stale) until the owner revalidates or removes it.
  reviewRevision: z.int().nonnegative(),
});
export type MarketObservationInput = z.infer<typeof marketObservationInput>;

export const marketFamilySave = z.strictObject({
  action: z.literal('market_family_save'),
  // Absent for a new family: the server issues the ID.
  id: z.uuid().optional(),
  name: familyName,
  relation: z.enum(relations),
  conceptKeys: z.array(skillKey).max(12),
  terms: z.array(roleTerm).max(24),
  sampleJobIds: z.array(z.uuid()).max(MAX_SAMPLE),
  observations: z.array(marketObservationInput).max(MAX_CORRECTIONS),
  basis,
});
export const marketFamilyDelete = z.strictObject({
  action: z.literal('market_family_delete'),
  id: z.uuid(),
});
// Revalidation names the exact quotes the owner re-read; nothing else is re-pinned.
export const marketRevalidate = z.strictObject({
  action: z.literal('market_revalidate'),
  id: z.uuid(),
  items: z.array(z.strictObject({ jobId: z.uuid(), quote: z.string().min(1).max(2000) })).min(1).max(MAX_CORRECTIONS),
});

export const marketFamilyRow = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  relation: z.enum(relations),
  conceptKeys: z.array(z.string()),
  terms: z.array(roleTerm),
  sampleJobIds: z.array(z.uuid()),
  observations: z.array(
    marketObservationInput.extend({
      // True when the job's review changed after the label was saved. Excluded from counts.
      stale: z.boolean(),
    }),
  ),
  createdRevision: z.int().positive(),
  updatedRevision: z.int().positive(),
});
export type MarketFamilyRow = z.infer<typeof marketFamilyRow>;

// ---- adapters between the market-v1 preview shape and a stored family ----------------------

/** A stored family's UI ID: market-v1 IDs are short slugs, so the UUID is prefixed. */
export const familyUiId = (uuid: string) => `f-${uuid}`;
export const storedFamilyId = (uiId: string) =>
  /^f-[0-9a-f-]{36}$/.test(uiId) ? uiId.slice(2) : undefined;

export function toRoleFamily(row: MarketFamilyRow): RoleFamily {
  return {
    version: 'market-v1',
    id: familyUiId(row.id),
    name: row.name,
    relation: row.relation,
    conceptKeys: row.conceptKeys,
    terms: row.terms,
  };
}

/** Owner corrections of the CURRENT (not stale) saved observations, as the preview expects. */
export function toCorrections(row: MarketFamilyRow): Map<string, Correction> {
  const out = new Map<string, Correction>();
  for (const o of row.observations) {
    if (o.stale || !o.confirmed) continue;
    out.set(`${o.jobId}\n${o.quote}`, {
      skillKey: o.skillKey,
      skillLabel: o.skillLabel,
      category: o.category,
      kind: o.kind,
      ignore: o.ignored,
    });
  }
  return out;
}

/** Reviews that may feed later features (S3). Incomplete, changed or old-version reviews are left out. */
export const trustedReviews = (rows: IdentityReviewRow[]) => rows.filter((r) => r.trust === 'verified');

export const MEMORY_COMMANDS = [identityReject, identityRevalidate, identityClear, marketFamilySave, marketFamilyDelete, marketRevalidate] as const;
