import { z } from 'zod';
import { digest, ServiceIssue } from './ai';
import type { Fact, Job, Journal, Turn } from '../shared/journal';
import {
  IDENTITY_VERSION,
  checkIdentityItem,
  hasContact,
  hasInstructionLike,
  hasSensitive,
  sourceText,
  type IdentityItem,
  type IdentityState,
} from '../shared/identity';
import {
  MAX_FAMILIES,
  identitySlot,
  identityReviewRow,
  marketFamilyRow,
  reviewKey,
  sourceRef,
  type IdentityReviewRow,
  type MarketFamilyRow,
  type MarketObservationInput,
  marketFamilySave,
  marketFamilyDelete,
  marketRevalidate,
  identityReject,
  identityClear,
  identityRevalidate,
} from '../shared/memory';
import { checkTerm } from '../shared/market';
import { statuses } from '../shared/identity';

/**
 * Persistence for identity reviews and market memory. Every write is one statement list that the
 * caller batches together with the journal revision bump, so a decision and its revision commit
 * or fail as one. The server re-checks every reference against the owner's current records;
 * nothing the client sends is treated as authority.
 */

export const identityReviewsSQL = `SELECT id,status,decision,source_type,source_id,slot,quote,source_hash,fact_id,version,profile_revision,content,created_at
  FROM identity_reviews WHERE user_id=? ORDER BY rowid`;
export const marketFamiliesSQL = `SELECT id,name,relation,concept_keys,created_revision,updated_revision
  FROM market_role_families WHERE user_id=? ORDER BY created_revision,id`;
export const marketTermsSQL =
  'SELECT family_id,text,language,origin,confirmed FROM market_terms WHERE user_id=? ORDER BY rowid';
export const marketSampleSQL =
  'SELECT family_id,job_id FROM market_sample_jobs WHERE user_id=? ORDER BY rowid';
export const marketObservationsSQL = `SELECT family_id,job_id,quote,kind,category,skill_key,skill_label,origin,confirmed,ignored,job_review_revision
  FROM market_observations WHERE user_id=? ORDER BY rowid`;

type Row = Record<string, unknown>;
// Same text sourceText() uses for a fact, so a fingerprint matches what the quote was checked against.
const factText = (f: Fact) => f.text + '\n' + f.quote;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);

const evidenceOf = z.array(z.object({ factId: z.string(), hash: z.string().length(64) })).max(6);
const detailOf = z.object({
  text: z.string(),
  skillKey: z.string().nullable(),
  skillLabel: z.string().nullable(),
  dimension: z.string().nullable(),
  explanation: z.string(),
  limitation: z.string(),
  followUp: z.string(),
});
const contentOf = detailOf.extend({ evidence: evidenceOf.optional() });

export async function readIdentityReviews(
  rows: Row[],
  facts: Fact[],
  turns: Turn[],
  profileKey: string,
  profileRevision: number,
): Promise<IdentityReviewRow[]> {
  const state: IdentityState = { facts, turns, profileKey, profileRevision, revision: 0 };
  const out: IdentityReviewRow[] = [];
  for (const r of rows) {
    const source = { type: z.enum(['fact', 'turn']).parse(r.source_type), id: str(r.source_id) };
    const text = sourceText(source, state);
    // current: the owner's source still exists, still contains the quote and is unchanged.
    const content = contentOf.parse(JSON.parse(str(r.content)));
    const status = z.enum(statuses).parse(r.status);
    // Every cited fact must still exist, still be confirmed (an aspiration may cite a preference)
    // and be unchanged since the decision.
    const evidence = await Promise.all(
      (content.evidence ?? []).map(async (e) => {
        const fact = facts.find((f) => f.id === e.factId);
        return {
          factId: e.factId,
          current:
            !!fact && (status === 'aspiration' || fact.mode === 'fact') &&
            (await digest(factText(fact))) === e.hash,
        };
      }),
    );
    const recorded = content.evidence !== undefined;
    // current: source unchanged, evidence chain intact, written under the current rule version.
    const current =
      text !== undefined &&
      (await digest(text)) === str(r.source_hash) &&
      text.includes(str(r.quote)) &&
      str(r.version) === IDENTITY_VERSION &&
      evidence.every((e) => e.current) &&
      (status !== 'interpretation' || recorded);
    out.push(
      identityReviewRow.parse({
        id: str(r.id),
        status: r.status,
        decision: r.decision,
        source,
        slot: str(r.slot),
        quote: str(r.quote),
        factId: r.fact_id === null ? null : str(r.fact_id),
        version: str(r.version),
        profileRevision: num(r.profile_revision),
        createdAt: str(r.created_at),
        current,
        evidence,
        evidenceRecorded: recorded,
        trust: status === 'interpretation' && !recorded ? 'incomplete' : current ? 'verified' : 'changed',
        detail: detailOf.parse(content),
      }),
    );
  }
  return out;
}

export function readMarketFamilies(
  families: Row[],
  terms: Row[],
  sample: Row[],
  observations: Row[],
  jobs: Job[],
): MarketFamilyRow[] {
  const revisionOf = new Map(jobs.map((j) => [j.id, j.reviewRevision ?? 0]));
  return families.map((f) =>
    marketFamilyRow.parse({
      id: str(f.id),
      name: str(f.name),
      relation: f.relation,
      conceptKeys: z.array(z.string()).parse(JSON.parse(str(f.concept_keys))),
      terms: terms
        .filter((t) => t.family_id === f.id)
        .map((t) => ({
          text: str(t.text),
          language: t.language,
          origin: t.origin,
          confirmed: t.confirmed === 1,
        })),
      sampleJobIds: sample.filter((s) => s.family_id === f.id).map((s) => str(s.job_id)),
      observations: observations
        .filter((o) => o.family_id === f.id)
        .map((o) => ({
          jobId: str(o.job_id),
          quote: str(o.quote),
          kind: o.kind,
          category: o.category,
          skillKey: str(o.skill_key) || null,
          skillLabel: str(o.skill_label) || null,
          origin: o.origin,
          confirmed: o.confirmed === 1,
          ignored: o.ignored === 1,
          reviewRevision: num(o.job_review_revision),
          stale: revisionOf.get(str(o.job_id)) !== num(o.job_review_revision),
        })),
      createdRevision: num(f.created_revision),
      updatedRevision: num(f.updated_revision),
    }),
  );
}

// ---------------------------------------------------------------------------------------
// Identity reviews
// ---------------------------------------------------------------------------------------

const issue = (code: string, status: 409 | 422 | 404) => new ServiceIssue(code, status);

export async function identityReviewStatement(
  db: D1Database,
  user: string,
  a: {
    item: IdentityItem;
    decision: 'confirmed' | 'corrected' | 'rejected';
    factId: string | null;
    state: Journal;
  },
) {
  const source = sourceRef(a.item);
  const text = source ? sourceText(source, a.state) : undefined;
  if (!source || text === undefined) throw issue('INVALID_IDENTITY', 422);
  const evidence = await Promise.all(
    a.item.factIds.map(async (id) => {
      const fact = a.state.facts.find((f) => f.id === id);
      if (!fact) throw issue('INVALID_IDENTITY', 422);
      return { factId: id, hash: await digest(factText(fact)) };
    }),
  );
  const content = JSON.stringify({
    evidence,
    text: a.item.text,
    skillKey: a.item.skillKey,
    skillLabel: a.item.skillLabel,
    dimension: a.item.dimension,
    explanation: a.item.explanation,
    limitation: a.item.limitation,
    followUp: a.item.followUp,
  });
  return db
    .prepare(
      `INSERT INTO identity_reviews(user_id,id,status,decision,source_type,source_id,slot,quote,source_hash,fact_id,version,profile_key,profile_revision,content,created_revision,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id,status,source_type,source_id,slot,quote) DO UPDATE SET
         decision=excluded.decision, fact_id=excluded.fact_id, source_hash=excluded.source_hash,
         version=excluded.version, profile_key=excluded.profile_key, profile_revision=excluded.profile_revision,
         content=excluded.content, created_revision=excluded.created_revision, created_at=excluded.created_at`,
    )
    .bind(
      user,
      crypto.randomUUID(),
      a.item.status,
      a.decision,
      source.type,
      source.id,
      identitySlot(a.item),
      a.item.quote ?? '',
      await digest(text),
      a.factId,
      IDENTITY_VERSION,
      a.state.profileKey,
      a.state.profileRevision,
      content,
      a.state.revision + 1,
      new Date().toISOString(),
    );
}

/** Refuses when a current review already settled this exact proposal as a confirmed fact. */
export function assertNotConfirmed(state: Journal, item: IdentityItem) {
  const key = reviewKey(item);
  const settled = state.identityReviews.find(
    (r) =>
      r.current &&
      r.decision !== 'rejected' &&
      [r.status, r.source.type, r.source.id, r.slot, r.quote].join('\u0001') === key,
  );
  if (settled) throw issue('ALREADY_CONFIRMED', 409);
}

function pinned(
  basis: { profileKey: string; profileRevision: number },
  state: Journal,
  code: 'IDENTITY_STALE' | 'MARKET_STALE',
) {
  if (basis.profileKey !== state.profileKey || basis.profileRevision !== state.profileRevision)
    throw issue(code, 409);
}

// ---------------------------------------------------------------------------------------
// Market memory
// ---------------------------------------------------------------------------------------

const clean = (text: string) =>
  !!text.trim() && !hasContact(text) && !hasSensitive(text) && !hasInstructionLike(text);

function checkObservation(
  o: MarketObservationInput,
  jobs: Job[],
  sample: Set<string>,
  saved: MarketFamilyRow['observations'][number] | undefined,
) {
  const job = jobs.find((j) => j.id === o.jobId);
  const bad = () => issue('INVALID_OBSERVATION', 422);
  if (!job || !sample.has(o.jobId)) throw bad();
  if (!job.requirements.some((r) => r.quote === o.quote)) throw bad();
  if ((o.skillKey === null) !== (o.skillLabel === null)) throw bad();
  if (o.skillKey !== null && o.category !== 'skill') throw bad();
  if (o.skillLabel !== null && !clean(o.skillLabel)) throw bad();
  if (o.ignored && !(o.confirmed && o.origin === 'owner' && o.skillKey === null)) throw bad();
  if (o.confirmed && o.origin !== 'owner' && o.origin !== 'rule') throw bad();
  if (o.origin === 'owner' && !o.confirmed) throw bad();
  // Review pin, decided on the server from the stored job and the saved row, never from the client.
  const current = job.reviewRevision ?? 0;
  const sameLabel =
    !!saved &&
    saved.kind === o.kind && saved.category === o.category && saved.skillKey === o.skillKey &&
    saved.skillLabel === o.skillLabel && saved.origin === o.origin &&
    saved.confirmed === o.confirmed && saved.ignored === o.ignored;
  // A saved label that is already stale can only be kept exactly as it is (it stays stale), removed,
  // or deliberately corrected (different content, made against the current review). Re-pinning the
  // same label is revalidation of that exact quote and has its own command.
  if (saved?.stale && sameLabel && o.reviewRevision !== saved.reviewRevision) throw issue('MARKET_STALE', 409);
  // Fresh label: made against the review that is stored now.
  if (o.reviewRevision === current) return { job, pin: current };
  if (sameLabel && saved?.reviewRevision === o.reviewRevision) return { job, pin: o.reviewRevision };
  throw issue('MARKET_STALE', 409);
}

export function marketSaveStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: z.infer<typeof marketFamilySave>,
) {
  pinned(cmd.basis, state, 'MARKET_STALE');
  const existing = cmd.id ? state.marketFamilies.find((f) => f.id === cmd.id) : undefined;
  if (cmd.id && !existing) throw issue('NOT_FOUND', 404);
  if (!existing && state.marketFamilies.length >= MAX_FAMILIES) throw issue('FAMILY_LIMIT', 422);
  if (!clean(cmd.name)) throw issue('INVALID_FAMILY', 422);
  if (state.marketFamilies.some((f) => f.id !== cmd.id && f.name.toLowerCase() === cmd.name.toLowerCase()))
    throw issue('DUPLICATE_FAMILY', 409);
  const keys = new Set<string>();
  for (const t of cmd.terms) {
    const k = t.text.trim().toLowerCase();
    if (keys.has(k) || !checkTerm(t.text, state.facts).ok) throw issue('INVALID_TERM', 422);
    if (t.confirmed && t.origin !== 'owner' && t.origin !== 'rule') throw issue('INVALID_TERM', 422);
    keys.add(k);
  }
  const sample = new Set(cmd.sampleJobIds);
  if (sample.size !== cmd.sampleJobIds.length || cmd.sampleJobIds.some((id) => !state.jobs.some((j) => j.id === id)))
    throw issue('INVALID_SAMPLE', 422);
  const seen = new Set<string>();
  const observed = cmd.observations.map((o) => {
    const k = `${o.jobId}\n${o.quote}`;
    if (seen.has(k)) throw issue('INVALID_OBSERVATION', 422);
    seen.add(k);
    const saved = existing?.observations.find((x) => x.jobId === o.jobId && x.quote === o.quote);
    return { o, ...checkObservation(o, state.jobs, sample, saved) };
  });
  const id = existing ? existing.id : crypto.randomUUID();
  const revision = state.revision + 1;
  const stmts = [
    existing
      ? db
          .prepare(
            'UPDATE market_role_families SET name=?,relation=?,concept_keys=?,updated_revision=? WHERE user_id=? AND id=?',
          )
          .bind(cmd.name, cmd.relation, JSON.stringify(cmd.conceptKeys), revision, user, id)
      : db
          .prepare(
            'INSERT INTO market_role_families(user_id,id,name,relation,concept_keys,created_revision,updated_revision) VALUES(?,?,?,?,?,?,?)',
          )
          .bind(user, id, cmd.name, cmd.relation, JSON.stringify(cmd.conceptKeys), revision, revision),
    ...['market_terms', 'market_sample_jobs', 'market_observations'].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE user_id=? AND family_id=?`).bind(user, id),
    ),
    ...cmd.terms.map((t) =>
      db
        .prepare(
          'INSERT INTO market_terms(user_id,family_id,term_key,text,language,origin,confirmed) VALUES(?,?,?,?,?,?,?)',
        )
        .bind(user, id, t.text.trim().toLowerCase(), t.text.trim(), t.language, t.origin, Number(t.confirmed)),
    ),
    ...cmd.sampleJobIds.map((job) =>
      db.prepare('INSERT INTO market_sample_jobs(user_id,family_id,job_id) VALUES(?,?,?)').bind(user, id, job),
    ),
    ...observed.map(({ o, pin }) =>
      db
        .prepare(
          `INSERT INTO market_observations(user_id,family_id,job_id,quote,kind,category,skill_key,skill_label,origin,confirmed,ignored,job_review_revision,updated_revision)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          user,
          id,
          o.jobId,
          o.quote,
          o.kind,
          o.category,
          o.skillKey ?? '',
          o.skillLabel ?? '',
          o.origin,
          Number(o.confirmed),
          Number(o.ignored),
          pin,
          revision,
        ),
    ),
  ];
  return stmts;
}

export function marketRevalidateStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: z.infer<typeof marketRevalidate>,
) {
  const family = state.marketFamilies.find((f) => f.id === cmd.id);
  if (!family) throw issue('NOT_FOUND', 404);
  const stmts = [];
  const wanted = new Set(cmd.items.map((i) => `${i.jobId}
${i.quote}`));
  const known = new Set(family.observations.map((o) => `${o.jobId}
${o.quote}`));
  if (wanted.size !== cmd.items.length || [...wanted].some((k) => !known.has(k))) throw issue('INVALID_OBSERVATION', 422);
  for (const o of family.observations.filter((x) => wanted.has(`${x.jobId}
${x.quote}`))) {
    const job = state.jobs.find((j) => j.id === o.jobId);
    const here = !!job && job.requirements.some((r) => r.quote === o.quote);
    stmts.push(
      here
        ? db
            .prepare(
              'UPDATE market_observations SET job_review_revision=?,updated_revision=? WHERE user_id=? AND family_id=? AND job_id=? AND quote=?',
            )
            .bind(job.reviewRevision ?? 0, state.revision + 1, user, family.id, o.jobId, o.quote)
        : db
            .prepare('DELETE FROM market_observations WHERE user_id=? AND family_id=? AND job_id=? AND quote=?')
            .bind(user, family.id, o.jobId, o.quote),
    );
  }
  return stmts;
}

/**
 * The owner re-states the confirmed facts an older interpretation review rests on. Nothing is
 * reconstructed: the IDs come from the owner, are checked against current facts, and are
 * fingerprinted now. Only a review without a recorded chain can be revalidated this way.
 */
async function identityRevalidateStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: z.infer<typeof identityRevalidate>,
) {
  pinned(cmd.basis, state, 'IDENTITY_STALE');
  const review = state.identityReviews.find((r) => r.id === cmd.id);
  if (!review) throw issue('NOT_FOUND', 404);
  if (review.trust !== 'incomplete') throw issue('REVIEW_COMPLETE', 409);
  if (new Set(cmd.factIds).size !== cmd.factIds.length) throw issue('INVALID_IDENTITY', 422);
  const facts = cmd.factIds.map((id) => state.facts.find((f) => f.id === id));
  if (facts.some((f) => !f || f.mode !== 'fact')) throw issue('INVALID_IDENTITY', 422);
  const text = sourceText(review.source, state);
  if (text === undefined || !text.includes(review.quote)) throw issue('INVALID_IDENTITY', 422);
  const slot = identitySlot({
    status: review.status,
    skillKey: review.detail.skillKey,
    dimension: review.detail.dimension as IdentityItem['dimension'],
    factIds: cmd.factIds,
  });
  const clash = state.identityReviews.some(
    (r) => r.id !== review.id && r.status === review.status && r.source.type === review.source.type &&
      r.source.id === review.source.id && r.slot === slot && r.quote === review.quote,
  );
  if (clash) throw issue('REVIEW_EXISTS', 409);
  const evidence = await Promise.all(
    facts.map(async (f) => ({ factId: f!.id, hash: await digest(factText(f!)) })),
  );
  return [
    db
      .prepare(
        'UPDATE identity_reviews SET slot=?,content=?,source_hash=?,version=?,profile_key=?,profile_revision=? WHERE user_id=? AND id=?',
      )
      .bind(
        slot,
        JSON.stringify({ ...review.detail, evidence }),
        await digest(text),
        IDENTITY_VERSION,
        state.profileKey,
        state.profileRevision,
        user,
        review.id,
      ),
  ];
}

/** Statements for the commands that only touch the memory tables. */
export async function memoryStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd:
    | z.infer<typeof identityReject>
    | z.infer<typeof identityClear>
    | z.infer<typeof identityRevalidate>
    | z.infer<typeof marketFamilySave>
    | z.infer<typeof marketFamilyDelete>
    | z.infer<typeof marketRevalidate>,
) {
  if (cmd.action === 'identity_reject') {
    pinned(cmd.basis, state, 'IDENTITY_STALE');
    const verdict = checkIdentityItem(cmd.item, state);
    if (!verdict.ok) throw issue('INVALID_IDENTITY', 422);
    assertNotConfirmed(state, verdict.item);
    return [
      await identityReviewStatement(db, user, {
        item: verdict.item,
        decision: 'rejected',
        factId: null,
        state,
      }),
    ];
  }
  if (cmd.action === 'identity_review_revalidate') return identityRevalidateStatements(db, user, state, cmd);
  if (cmd.action === 'identity_review_clear') {
    const review = state.identityReviews.find((r) => r.id === cmd.id);
    if (!review) throw issue('NOT_FOUND', 404);
    // A confirmed review leaves with its fact. Only a rejection can be reconsidered here.
    if (review.decision !== 'rejected') throw issue('REVIEW_CONFIRMED', 409);
    return [db.prepare('DELETE FROM identity_reviews WHERE user_id=? AND id=?').bind(user, cmd.id)];
  }
  if (cmd.action === 'market_family_save') return marketSaveStatements(db, user, state, cmd);
  if (cmd.action === 'market_revalidate') return marketRevalidateStatements(db, user, state, cmd);
  if (!state.marketFamilies.some((f) => f.id === cmd.id)) throw issue('NOT_FOUND', 404);
  return [db.prepare('DELETE FROM market_role_families WHERE user_id=? AND id=?').bind(user, cmd.id)];
}

export const MEMORY_ACTIONS = new Set([
  'identity_reject',
  'identity_review_revalidate',
  'identity_review_clear',
  'market_family_save',
  'market_family_delete',
  'market_revalidate',
]);
