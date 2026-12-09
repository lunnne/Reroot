import { z } from 'zod';
import type { Fact, Job } from './journal';
import { assess, isReviewStale, type Level, type Status } from './assessment';
import {
  adjacentConcepts,
  adjacentFamilies,
  conceptKeysIn,
  conceptLabel,
  proposeSkill,
  sampleEntries,
  skillKey,
  summarize,
  TOOL_CONCEPTS,
  type SampleSummary,
} from './market';
import { hasContact, hasInstructionLike, hasSensitive, unsupportedClaims } from './identity';
import {
  evidenceTag,
  toCorrections,
  toRoleFamily,
  trustedReviews,
  type IdentityReviewRow,
  type MarketFamilyRow,
} from './memory';

/**
 * Connecting the dots (connection-v2): owner-confirmed evidence -> normalized skill -> exact stored
 * job lines (one line, or trusted observations of a saved role family) -> role -> a possible
 * selling point.
 *
 * A connection is a hypothesis the owner reviews. Proposals are always recomputed from the
 * owner's current records; only the owner's decision about one is stored (migration 0011). A
 * stored decision is trusted only while `checkConnection` still passes against the CURRENT
 * records. Word overlap is a mechanical hint, not proof of ability. Absence of evidence is
 * `unknown`, never `gap`; a gap exists only where the owner marked that exact line as a gap.
 *
 * v2 replaces the session-only v1 shape. No v1 record was ever stored, so there is nothing to
 * convert; a v1 value is simply refused (INVALID_SHAPE).
 */
export const CONNECTION_VERSION = 'connection-v2' as const;
/** Bumping this makes every stored decision stale: the rules that produced it changed. */
export const CONNECTION_RULES = 'connection-rules-2';
export const MAX_CONNECTION_FACTS = 6;
export const MAX_FAMILY_OBSERVATIONS = 24;
export const MIN_FAMILY_JOBS = 2;

/** Kinds that can evidence something the owner did or can do. Preferences and constraints cannot. */
export const EVIDENCE_KINDS = [
  'education', 'employment', 'achievement', 'project', 'technical', 'transferable', 'language', 'certification',
] as const;

export const relations = ['direct', 'transferable', 'adjacent', 'gap', 'unknown'] as const;
export const strengths = ['strong', 'moderate', 'weak'] as const;
export const connectionOrigins = ['rule', 'model', 'owner'] as const;
export const connectionStatuses = ['proposed', 'confirmed', 'rejected'] as const;
export type Relation = (typeof relations)[number];
export type Strength = (typeof strengths)[number];

const ref = z.strictObject({ jobId: z.uuid(), quote: z.string().min(1).max(2000) });
export const evidenceRef = z.strictObject({
  factId: z.uuid(),
  // The owner's own entry type, shown so the source is never hidden.
  source: z.enum(['manual', 'cv', 'interview']),
  // verified: a current identity review with a recorded chain produced this fact.
  // unverified: a review exists but is incomplete or changed; the fact itself is still the owner's.
  // none: an ordinary confirmed fact with no review history (nothing is invented for it).
  chain: z.enum(['verified', 'unverified', 'none']),
  reviewId: z.uuid().nullable(),
  // Fingerprint of the fact's kind, source, text and quote when this was computed.
  fingerprint: z.string().min(1).max(20),
});
export type EvidenceRef = z.infer<typeof evidenceRef>;

export const connection = z.strictObject({
  id: z.string().min(1).max(80),
  version: z.literal(CONNECTION_VERSION),
  // 1 to 6 confirmed facts for direct, transferable and adjacent; none for unknown; optional for gap.
  evidence: z.array(evidenceRef).max(MAX_CONNECTION_FACTS),
  skillKey,
  skillLabel: z.string().trim().min(1).max(80),
  // Where the skill reading of the target line came from: the owner's own label or a rule hypothesis.
  skillSource: z.enum(['owner', 'rule']),
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('job'), jobId: z.uuid(), quote: z.string().min(1).max(2000) }),
    z.strictObject({
      kind: z.literal('family'),
      roleFamilyId: z.uuid(),
      observations: z.array(ref).min(1).max(MAX_FAMILY_OBSERVATIONS),
    }),
  ]),
  // A job target may name the saved family it belongs to; a family target must name its own.
  roleFamilyId: z.uuid().nullable(),
  relation: z.enum(relations),
  // Qualitative only. null for gap and unknown. Never a percentage.
  strength: z.enum(strengths).nullable(),
  rationale: z.string().trim().min(1).max(600),
  limitation: z.string().trim().min(1).max(400),
  contradiction: z.string().trim().max(400).nullable(),
  verifyNext: z.string().trim().min(1).max(300),
  sellingPoint: z.string().trim().max(240).nullable(),
  origin: z.enum(connectionOrigins),
  status: z.enum(connectionStatuses),
  // Exact pins of everything the connection rests on. Any change makes a decision stale.
  basis: z.strictObject({
    profileKey: z.string(),
    profileRevision: z.int().nonnegative(),
    ruleVersion: z.string().max(40),
    targets: z
      .array(
        z.strictObject({
          jobId: z.uuid(),
          quote: z.string().min(1).max(2000),
          reviewRevision: z.int().nonnegative(),
          label: z.string().max(160),
        }),
      )
      .min(1)
      .max(MAX_FAMILY_OBSERVATIONS),
    family: z.strictObject({ id: z.uuid(), pin: z.string().max(40) }).nullable(),
  }),
});
export type Connection = z.infer<typeof connection>;

export type ConnectionState = {
  facts: Fact[];
  jobs: Job[];
  identityReviews: IdentityReviewRow[];
  marketFamilies: MarketFamilyRow[];
  profileKey: string;
  profileRevision: number;
};

// ---------------------------------------------------------------------------------------
// Evidence and targets
// ---------------------------------------------------------------------------------------

const factText = (f: Fact) => f.text + '\n' + f.quote;
const isEvidenceFact = (f: Fact) =>
  f.mode === 'fact' && (EVIDENCE_KINDS as readonly string[]).includes(f.kind);
const factFingerprint = (f: Fact) => evidenceTag([f.kind, f.mode, f.source, f.text, f.quote]);

/** The fact as evidence, with its provenance stated honestly. Undefined when it is not usable. */
export function evidenceOf(f: Fact, state: ConnectionState): EvidenceRef | undefined {
  if (!isEvidenceFact(f)) return undefined;
  const reviews = state.identityReviews.filter((r) => r.factId === f.id && r.decision !== 'rejected');
  const trusted = trustedReviews(reviews)[0];
  return {
    factId: f.id,
    source: f.source,
    chain: trusted ? 'verified' : reviews.length ? 'unverified' : 'none',
    reviewId: trusted?.id ?? null,
    fingerprint: factFingerprint(f),
  };
}

/** Assessment and level lookups, computed once per job for one check. */
function context(state: ConnectionState) {
  const cache = new Map<string, ReturnType<typeof assess>>();
  const assessment = (job: Job) => {
    let a = cache.get(job.id);
    if (!a) cache.set(job.id, (a = assess(job, state.facts, state.profileKey, state.profileRevision)));
    return a;
  };
  return {
    /** The owner's own review state of one stored line. */
    level: (job: Job, quote: string): Level =>
      [...assessment(job).mandatory, ...assessment(job).preferred].find((i) => i.quote === quote)?.state ?? 'unknown',
    /** Conservative: a line is mandatory if the stored kind, the review or the owner label says so. */
    mandatory: (job: Job, quote: string, labelled?: string) =>
      labelled === 'mandatory' ||
      job.requirements.some((r) => r.quote === quote && r.kind === 'mandatory') ||
      job.reviews.some((r) => r.quote === quote && r.kind === 'mandatory') ||
      assessment(job).mandatory.some((i) => i.quote === quote),
  };
}
type Context = ReturnType<typeof context>;

export type Line =
  | { status: 'skill'; key: string; label: string; by: 'owner' | 'rule'; pin: string }
  | {
      status:
        | 'ignored' | 'other' | 'ambiguous' | 'negated' | 'credential' | 'condition' | 'unmapped'
        | 'stale_label' | 'conflict';
    };

/**
 * A job line's skill. A fresh confirmed owner label decides; labels of different families that
 * disagree are a conflict (never silently resolved) unless the caller names one family. A label
 * that went stale is not trusted and does not fall back to the rule reading: the owner must
 * re-check it. Only a line with no owner label at all gets the rule hypothesis.
 */
export function lineTarget(job: Job, quote: string, state: ConnectionState, familyId?: string): Line {
  const rows = state.marketFamilies
    .filter((f) => !familyId || f.id === familyId)
    .flatMap((f) => f.observations.filter((o) => o.jobId === job.id && o.quote === quote));
  const fresh = rows.filter((o) => !o.stale && o.confirmed);
  const readings = new Set(fresh.map((o) => (o.ignored ? '!ignored' : o.category === 'skill' && o.skillKey ? o.skillKey : '!other')));
  if (readings.size > 1) return { status: 'conflict' };
  if (fresh.length) {
    const o = fresh[0]!;
    if (o.ignored) return { status: 'ignored' };
    if (o.category !== 'skill' || !o.skillKey) return { status: 'other' };
    return {
      status: 'skill',
      key: o.skillKey,
      label: o.skillLabel ?? conceptLabel(o.skillKey) ?? o.skillKey,
      by: 'owner',
      pin: `o:${o.skillKey}:${o.kind}:${[...new Set(fresh.map((x) => x.reviewRevision))].sort().join(',')}`,
    };
  }
  if (rows.some((o) => o.stale)) return { status: 'stale_label' };
  const rule = proposeSkill(quote);
  if (rule.status === 'proposed')
    return {
      status: 'skill',
      key: rule.keys[0]!,
      label: conceptLabel(rule.keys[0]!) ?? rule.keys[0]!,
      by: 'rule',
      pin: `r:${rule.keys[0]}`,
    };
  return { status: rule.status };
}

const membershipPin = (f: MarketFamilyRow) => evidenceTag(['m', ...f.sampleJobIds]);
const adjacentTo = (a: string, b: string) => adjacentConcepts(a).includes(b) || adjacentConcepts(b).includes(a);

type Target = { job: Job; quote: string; line: Extract<Line, { status: 'skill' }>; mandatory: boolean };

const basisOf = (state: ConnectionState, targets: Target[], family: MarketFamilyRow | null): Connection['basis'] => ({
  profileKey: state.profileKey,
  profileRevision: state.profileRevision,
  ruleVersion: CONNECTION_RULES,
  targets: targets
    .map((t) => ({ jobId: t.job.id, quote: t.quote, reviewRevision: t.job.reviewRevision ?? 0, label: t.line.pin }))
    .sort((a, b) => (a.jobId + '\n' + a.quote < b.jobId + '\n' + b.quote ? -1 : 1)),
  family: family ? { id: family.id, pin: membershipPin(family) } : null,
});

/** The exact basis and skill reading for one stored job line, or undefined when it has none. Used by proposal readers. */
export function jobTargetBasis(state: ConnectionState, jobId: string, quote: string) {
  const job = state.jobs.find((j) => j.id === jobId);
  if (!job || !job.requirements.some((r) => r.quote === quote)) return undefined;
  const line = lineTarget(job, quote, state);
  if (line.status !== 'skill') return undefined;
  return { line, basis: basisOf(state, [{ job, quote, line, mandatory: false }], null) };
}

/** A job the owner has actually reviewed against the current profile. */
const eligible = (job: Job, state: ConnectionState): 'ok' | 'unreviewed' | 'stale' =>
  job.disposition === 'dismissed' ? 'stale'
  : !job.reviews.length ? 'unreviewed'
  : isReviewStale(job, state.profileKey, state.profileRevision) ? 'stale'
  : 'ok';

/** Stable identity of a proposal: same target, skill, relation and evidence set give the same key. */
export const connectionKey = (c: Pick<Connection, 'target' | 'skillKey' | 'relation' | 'evidence'>) =>
  'c-' +
  evidenceTag([
    c.target.kind,
    c.target.kind === 'job' ? c.target.jobId + '\u0001' + c.target.quote : c.target.roleFamilyId,
    ...(c.target.kind === 'family' ? c.target.observations.map((o) => o.jobId + '\u0001' + o.quote) : []),
    c.skillKey,
    c.relation,
    ...c.evidence.map((e) => e.factId),
  ]);

// ---------------------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------------------

export type Rejection =
  | 'INVALID_SHAPE' | 'STALE_BASIS' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'NOT_EVIDENCE_KIND'
  | 'INVALID_CHAIN' | 'UNKNOWN_TARGET' | 'STALE_TARGET' | 'UNREVIEWED_TARGET' | 'QUOTE_NOT_STORED'
  | 'UNTRUSTED_OBSERVATION' | 'CONFLICTING_LABEL' | 'DUPLICATE_TARGET' | 'FAMILY_MISMATCH' | 'SAMPLE_TOO_SMALL'
  | 'INVALID_RELATION' | 'MANDATORY_NOT_MET' | 'GAP_NOT_MARKED' | 'OWNER_GAP' | 'STRENGTH_TOO_HIGH'
  | 'ADJACENCY_UNDOCUMENTED' | 'UNLINKED_SKILL' | 'UNSUPPORTED_CLAIM' | 'INSTRUCTION_LIKE' | 'SENSITIVE'
  | 'CONTACT';
export type Verdict = { ok: true; connection: Connection } | { ok: false; code: Rejection };

type Resolved = { ok: true; targets: Target[]; family: MarketFamilyRow | null } | { ok: false; code: Rejection };

function resolve(c: Connection, state: ConnectionState, ctx: Context): Resolved {
  const no = (code: Rejection): Resolved => ({ ok: false, code });
  const jobRef = (jobId: string, quote: string, familyId?: string, labelled?: string): Target | Resolved => {
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) return no('UNKNOWN_TARGET');
    const e = eligible(job, state);
    if (e === 'stale') return no('STALE_TARGET');
    if (e === 'unreviewed') return no('UNREVIEWED_TARGET');
    if (!job.requirements.some((r) => r.quote === quote)) return no('QUOTE_NOT_STORED');
    const line = lineTarget(job, quote, state, familyId);
    if (line.status === 'conflict') return no('CONFLICTING_LABEL');
    if (line.status !== 'skill') return no(familyId ? 'UNTRUSTED_OBSERVATION' : 'UNLINKED_SKILL');
    if (familyId && line.by !== 'owner') return no('UNTRUSTED_OBSERVATION');
    return { job, quote, line, mandatory: ctx.mandatory(job, quote, labelled) };
  };
  if (c.target.kind === 'job') {
    const family = c.roleFamilyId ? state.marketFamilies.find((f) => f.id === c.roleFamilyId) : undefined;
    if (c.roleFamilyId && !family) return no('UNKNOWN_TARGET');
    if (family && !family.sampleJobIds.includes(c.target.jobId)) return no('FAMILY_MISMATCH');
    const t = jobRef(c.target.jobId, c.target.quote, family?.id);
    return 'ok' in t ? t : { ok: true, targets: [t], family: family ?? null };
  }
  const t = c.target;
  const family = state.marketFamilies.find((f) => f.id === t.roleFamilyId);
  if (!family) return no('UNKNOWN_TARGET');
  if (c.roleFamilyId !== family.id) return no('FAMILY_MISMATCH');
  const seen = new Set<string>();
  const targets: Target[] = [];
  // Only a job that currently counts as one distinct vacancy of the sample may be cited: a repeated
  // posting, an unidentifiable link, a dismissed or unreviewed copy is not part of the sample.
  const counted = new Set(
    sampleEntries(
      { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision },
      new Set(family.sampleJobIds),
    )
      .filter((e) => e.status === 'included')
      .map((e) => e.job.id),
  );
  for (const o of t.observations) {
    const k = o.jobId + '\n' + o.quote;
    if (seen.has(k)) return no('DUPLICATE_TARGET');
    seen.add(k);
    if (!family.sampleJobIds.includes(o.jobId)) return no('FAMILY_MISMATCH');
    const stored = state.jobs.find((j) => j.id === o.jobId);
    if (stored && eligible(stored, state) === 'ok' && !counted.has(o.jobId)) return no('FAMILY_MISMATCH');
    const known = state.jobs.find((j) => j.id === o.jobId);
    if (known && !known.requirements.some((r) => r.quote === o.quote)) return no('QUOTE_NOT_STORED');
    const saved = family.observations.find((x) => x.jobId === o.jobId && x.quote === o.quote);
    if (!saved) return no('UNTRUSTED_OBSERVATION');
    const r = jobRef(o.jobId, o.quote, family.id, saved.kind);
    if ('ok' in r) return r;
    if (r.line.key !== c.skillKey) return no('UNLINKED_SKILL');
    targets.push(r);
  }
  // Distinct jobs, not distinct lines, and only from a sample large enough to count at all.
  if (new Set(targets.map((x) => x.job.id)).size < MIN_FAMILY_JOBS) return no('SAMPLE_TOO_SMALL');
  const sampleState = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  const summary = summarize(sampleState, new Set(family.sampleJobIds), toRoleFamily(family), toCorrections(family));
  if (!summary.frequency) return no('SAMPLE_TOO_SMALL');
  return { ok: true, targets, family };
}

/**
 * Mechanical validation against the owner's CURRENT records. It proves references, ownership,
 * freshness and rule consistency. It cannot prove that a rationale is semantically true.
 */
export function checkConnection(raw: unknown, state: ConnectionState): Verdict {
  const parsed = connection.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const c = parsed.data;
  const no = (code: Rejection): Verdict => ({ ok: false, code });
  if (c.basis.profileKey !== state.profileKey || c.basis.profileRevision !== state.profileRevision || c.basis.ruleVersion !== CONNECTION_RULES)
    return no('STALE_BASIS');

  // Relation shape. Absence of evidence is `unknown`; `gap` needs an explicit owner gap.
  const supports = c.relation === 'direct' || c.relation === 'transferable' || c.relation === 'adjacent';
  if (supports && (c.evidence.length === 0 || c.strength === null)) return no('INVALID_RELATION');
  if (c.relation === 'unknown' && (c.evidence.length > 0 || c.strength !== null || c.contradiction || c.sellingPoint))
    return no('INVALID_RELATION');
  if (c.relation === 'gap' && (!c.contradiction || c.strength !== null || c.sellingPoint)) return no('INVALID_RELATION');
  if (!supports && c.strength !== null) return no('INVALID_RELATION');
  if (c.relation === 'adjacent' && c.strength !== 'weak') return no('STRENGTH_TOO_HIGH');
  if (c.relation === 'transferable' && c.strength === 'strong') return no('STRENGTH_TOO_HIGH');
  if (c.sellingPoint && !(c.relation === 'direct' || c.relation === 'transferable')) return no('INVALID_RELATION');
  if (new Set(c.evidence.map((e) => e.factId)).size !== c.evidence.length) return no('INVALID_SHAPE');

  // Evidence: owned, currently confirmed, an evidence kind, unchanged and honest about its chain.
  const facts: Fact[] = [];
  for (const e of c.evidence) {
    const fact = state.facts.find((f) => f.id === e.factId);
    if (!fact) return no('FOREIGN_FACT');
    if (fact.mode !== 'fact') return no('UNCONFIRMED_FACT');
    if (!isEvidenceFact(fact)) return no('NOT_EVIDENCE_KIND');
    const now = evidenceOf(fact, state)!;
    if (e.source !== now.source || e.chain !== now.chain || e.reviewId !== now.reviewId || e.fingerprint !== now.fingerprint)
      return no('INVALID_CHAIN');
    facts.push(fact);
  }

  const ctx = context(state);
  const r = resolve(c, state, ctx);
  if (!r.ok) return no(r.code);
  const { targets, family } = r;
  if (targets.some((t) => t.line.key !== c.skillKey) || targets.some((t) => t.line.by !== c.skillSource))
    return no('UNLINKED_SKILL');
  if (JSON.stringify(c.basis) !== JSON.stringify(basisOf(state, targets, family))) return no('STALE_BASIS');

  // The owner's own review of every referenced line decides gap, met and direct.
  const levels = targets.map((t) => ctx.level(t.job, t.quote));
  const anyGap = levels.includes('gap');
  if (c.relation === 'gap' && !levels.every((l) => l === 'gap')) return no('GAP_NOT_MARKED');
  if (c.relation === 'unknown' && anyGap) return no('INVALID_RELATION');
  if (supports && anyGap && (!c.contradiction || c.strength !== 'weak')) return no('OWNER_GAP');

  const concepts = facts.map((f) => conceptKeysIn(factText(f)));
  const sharing = concepts.filter((k) => k.includes(c.skillKey)).length;
  if (c.relation === 'direct') {
    if (sharing !== facts.length || !TOOL_CONCEPTS.has(c.skillKey)) return no('INVALID_RELATION');
    // Every mandatory line must be marked met by the owner; an unreviewed one never counts.
    if (targets.some((t, i) => t.mandatory && levels[i] !== 'met')) return no('MANDATORY_NOT_MET');
    if (c.strength === 'strong' && (facts.length < 2 || levels.some((l) => l !== 'met'))) return no('STRENGTH_TOO_HIGH');
  }
  if (c.relation === 'transferable' && c.strength === 'moderate' && sharing < 2) return no('STRENGTH_TOO_HIGH');
  if (c.relation === 'adjacent') {
    if (sharing > 0) return no('INVALID_RELATION');
    // Adjacency must be one the catalog documents, for every cited fact.
    if (concepts.some((k) => !k.some((x) => adjacentTo(x, c.skillKey)))) return no('ADJACENCY_UNDOCUMENTED');
  }

  // Text the proposal wrote: nothing sensitive, nothing that instructs, nothing the sources lack.
  const authored = [c.rationale, c.limitation, c.contradiction ?? '', c.verifyNext, c.sellingPoint ?? '', c.skillLabel];
  if (authored.some(hasContact)) return no('CONTACT');
  if (authored.some(hasSensitive)) return no('SENSITIVE');
  if (authored.some(hasInstructionLike)) return no('INSTRUCTION_LIKE');
  const sources = [...facts.map(factText), ...targets.map((t) => t.quote)].join('\n');
  if (authored.some((text) => unsupportedClaims(text, sources).length)) return no('UNSUPPORTED_CLAIM');
  return { ok: true, connection: c };
}

const STALE_CODES: ReadonlySet<Rejection> = new Set([
  'STALE_BASIS', 'STALE_TARGET', 'UNREVIEWED_TARGET', 'UNTRUSTED_OBSERVATION', 'INVALID_CHAIN', 'FOREIGN_FACT',
  'UNCONFIRMED_FACT', 'UNKNOWN_TARGET', 'QUOTE_NOT_STORED', 'FAMILY_MISMATCH', 'CONFLICTING_LABEL', 'SAMPLE_TOO_SMALL',
  // A label that changed under a stored decision shows up as a different skill reading.
  'UNLINKED_SKILL',
]);
/** True when a connection no longer matches the owner's current records. Its text is kept. */
export const isStale = (c: Connection, state: ConnectionState) => {
  const v = checkConnection(c, state);
  return !v.ok && STALE_CODES.has(v.code);
};

// ---------------------------------------------------------------------------------------
// Rule baseline
// ---------------------------------------------------------------------------------------

const clip = (text: string, n: number) => (text.length > n ? text.slice(0, n - 1).trimEnd() + '…' : text);
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export type Skipped = {
  jobId: string;
  quote: string;
  reason: Exclude<Line['status'], 'skill'>;
};
export type Baseline = {
  connections: Connection[];
  skipped: Skipped[];
  /** A stale, unreviewed or dismissed job is never connected, and the page says why. */
  jobs: Array<{ jobId: string; status: 'connected' | 'stale' | 'not_reviewed' | 'dismissed' }>;
};

/** One proposal for a skill and its target lines: the strongest honest relation, or `unknown`. */
function propose(
  state: ConnectionState,
  ctx: Context,
  skill: { key: string; label: string; by: 'owner' | 'rule' },
  targets: Target[],
  family: MarketFamilyRow | null,
  evidenceFacts: Fact[],
  concepts: Map<string, string[]>,
  withFamilyTarget: boolean,
): Connection {
  const first = targets[0]!;
  const levels = targets.map((t) => ctx.level(t.job, t.quote));
  const scope = withFamilyTarget ? '저장한 직무군의 여러 공고 요건' : '이 요건';
  const quoteShort = clip(oneLine(first.quote), 80);
  const base = {
    version: CONNECTION_VERSION,
    skillKey: skill.key,
    skillLabel: skill.label,
    skillSource: skill.by,
    target: withFamilyTarget
      ? { kind: 'family' as const, roleFamilyId: family!.id, observations: targets.map((t) => ({ jobId: t.job.id, quote: t.quote })) }
      : { kind: 'job' as const, jobId: first.job.id, quote: first.quote },
    roleFamilyId: family?.id ?? null,
    origin: 'rule' as const,
    status: 'proposed' as const,
    basis: basisOf(state, targets, family),
  };
  const finish = (c: Omit<Connection, 'id'>): Connection => ({ ...c, id: connectionKey(c) });
  const ref = (fs: Fact[]) => fs.map((f) => evidenceOf(f, state)!);
  if (levels.every((l) => l === 'gap'))
    return finish({
      ...base, evidence: [], relation: 'gap', strength: null,
      rationale: `${scope}을 내가 직접 “차이”로 표시했습니다. 규칙은 이 표시를 뒤집지 않습니다.`,
      limitation: '내 표시를 그대로 보여 줄 뿐입니다. 근거가 생기면 공고 연구에서 다시 검토해야 합니다.',
      contradiction: '내가 요건 검토에서 “차이”로 표시했습니다.',
      verifyNext: `“${quoteShort}”에 해당하는 경험이 새로 생겼는지 확인하고, 있다면 경력 노트에 먼저 기록하세요.`,
      sellingPoint: null,
    });
  const anyGap = levels.includes('gap');
  const shared = evidenceFacts.filter((f) => concepts.get(f.id)!.includes(skill.key)).slice(0, MAX_CONNECTION_FACTS);
  const adjacent = evidenceFacts
    .filter((f) => !concepts.get(f.id)!.includes(skill.key) && concepts.get(f.id)!.some((k) => adjacentTo(k, skill.key)))
    .slice(0, MAX_CONNECTION_FACTS);
  // An owner "gap" on some line is kept visible: any positive link on it is weak and carries it.
  const contradiction = anyGap ? '내가 일부 요건을 “차이”로 표시했습니다. 이 연결은 그 표시를 바꾸지 않습니다.' : null;
  if (shared.length) {
    const tool = TOOL_CONCEPTS.has(skill.key);
    const unmetMandatory = targets.some((t, i) => t.mandatory && levels[i] !== 'met');
    const relation: Relation = tool && !unmetMandatory && !anyGap ? 'direct' : 'transferable';
    const allMet = levels.every((l) => l === 'met');
    const strength: Strength = anyGap ? 'weak'
      : relation === 'direct' ? (shared.length > 1 && allMet ? 'strong' : 'moderate')
      : shared.length > 1 ? 'moderate' : 'weak';
    const text = oneLine(shared[0]!.text);
    return finish({
      ...base, evidence: ref(shared), relation, strength, contradiction,
      rationale:
        relation === 'direct'
          ? `내가 확인한 경력 “${clip(text, 120)}”에 같은 도구·언어 표현이 있어 ${scope}과 맞닿습니다.`
          : tool
            ? `내가 확인한 경력 “${clip(text, 120)}”에 같은 표현이 있지만 필수 요건을 아직 충족으로 확인하지 않아 직접 일치로 보지 않습니다.`
            : `내가 확인한 경력 “${clip(text, 120)}”과 ${scope}이 같은 활동 영역의 단어를 공유합니다. 일하는 환경이 다를 수 있어 전이 가능성으로만 봅니다.`,
      limitation:
        '단어가 겹친다는 규칙 판단입니다. 실제 숙련도, 업무 범위, 자격은 보여 주지 않습니다.' +
        (withFamilyTarget ? ' 저장한 표본의 공고에서 읽은 요건이며 시장 전체의 모습이라고 볼 수 없습니다.' : ''),
      verifyNext: `“${quoteShort}”에 맞는 실제 작업 예시 한 가지(상황·행동·결과)를 인터뷰에서 기록해 근거를 강화하세요.`,
      sellingPoint: `확인한 경력: “${clip(text, 140)}” — ${skill.label} 요건과 관련될 수 있습니다.`,
    });
  }
  if (adjacent.length && !anyGap) {
    const text = oneLine(adjacent[0]!.text);
    return finish({
      ...base, evidence: ref(adjacent), relation: 'adjacent', strength: 'weak', contradiction: null,
      rationale: `내가 확인한 경력 “${clip(text, 120)}”은 ${skill.label}과 인접한 영역으로 분류되지만 ${scope}의 단어는 없습니다. 탐색용 가설입니다.`,
      limitation: '인접 영역이라는 분류일 뿐 충족한다는 뜻이 아닙니다. 약한 연결로만 표시합니다.' + (withFamilyTarget ? ' 표본은 시장 전체의 모습이라고 볼 수 없습니다.' : ''),
      verifyNext: `이 경험에서 “${quoteShort}”와 실제로 겹치는 부분이 있는지 직접 적어 보세요.`,
      sellingPoint: null,
    });
  }
  return finish({
    ...base, evidence: [], relation: 'unknown', strength: null, contradiction: null,
    rationale: '확인한 경력 근거에서 이어지는 내용을 찾지 못했습니다. 근거가 없다는 것은 경험이 없다는 뜻이 아니라 아직 모른다는 뜻입니다.',
    limitation: '규칙은 기록된 단어만 읽습니다. 기록하지 않은 경험은 보이지 않습니다.',
    verifyNext: `“${quoteShort}”와 관련된 경험이 있는지, 있다면 어떤 상황에서 무엇을 했는지 인터뷰에서 한 가지 답해 보세요.`,
    sellingPoint: null,
  });
}

/** One connection per skill line of every reviewed, current job. Nothing is confirmed here. */
export function buildConnections(state: ConnectionState): Baseline {
  const ctx = context(state);
  const evidenceFacts = state.facts.filter(isEvidenceFact);
  const concepts = new Map(evidenceFacts.map((f) => [f.id, conceptKeysIn(factText(f))]));
  const out: Connection[] = [];
  const skipped: Skipped[] = [];
  const jobsOut: Baseline['jobs'] = [];
  for (const job of state.jobs) {
    const e = eligible(job, state);
    if (job.disposition === 'dismissed') jobsOut.push({ jobId: job.id, status: 'dismissed' });
    else if (e === 'unreviewed') jobsOut.push({ jobId: job.id, status: 'not_reviewed' });
    else if (e === 'stale') jobsOut.push({ jobId: job.id, status: 'stale' });
    else jobsOut.push({ jobId: job.id, status: 'connected' });
    if (e !== 'ok') continue;
    for (const r of job.requirements) {
      // Without a named family a conflict between families is reported, not resolved.
      const line = lineTarget(job, r.quote, state);
      if (line.status !== 'skill') {
        skipped.push({ jobId: job.id, quote: r.quote, reason: line.status });
        continue;
      }
      const target: Target = { job, quote: r.quote, line, mandatory: ctx.mandatory(job, r.quote) };
      out.push(propose(state, ctx, line, [target], null, evidenceFacts, concepts, false));
    }
  }
  return { connections: out, skipped, jobs: jobsOut };
}

/**
 * Family-target proposals from the CURRENT trusted observations of a saved family: only when the
 * sample is large enough to count (five distinct identifiable jobs) and the skill appears in at
 * least two of them. Each distinct job counts once. No market-wide claim; job readiness stays
 * with each job's own assessment.
 */
export function buildFamilyConnections(state: ConnectionState): Connection[] {
  const ctx = context(state);
  const evidenceFacts = state.facts.filter(isEvidenceFact);
  const concepts = new Map(evidenceFacts.map((f) => [f.id, conceptKeysIn(factText(f))]));
  const sampleState = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  const out: Connection[] = [];
  for (const family of state.marketFamilies) {
    const sample = new Set(family.sampleJobIds);
    const summary = summarize(sampleState, sample, toRoleFamily(family), toCorrections(family));
    if (!summary.frequency) continue;
    const included = new Set(
      sampleEntries(sampleState, sample).filter((e) => e.status === 'included').map((e) => e.job.id),
    );
    for (const skill of summary.skills) {
      const targets: Target[] = [];
      const jobsSeen = new Set<string>();
      for (const job of [...state.jobs].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        if (!included.has(job.id) || jobsSeen.has(job.id) || eligible(job, state) !== 'ok') continue;
        for (const o of family.observations) {
          if (o.jobId !== job.id || jobsSeen.has(job.id)) continue;
          const line = lineTarget(job, o.quote, state, family.id);
          if (line.status !== 'skill' || line.by !== 'owner' || line.key !== skill.key) continue;
          if (!job.requirements.some((r) => r.quote === o.quote)) continue;
          jobsSeen.add(job.id);
          targets.push({ job, quote: o.quote, line, mandatory: ctx.mandatory(job, o.quote, o.kind) });
        }
      }
      if (targets.length < MIN_FAMILY_JOBS) continue;
      const picked = targets.slice(0, MAX_FAMILY_OBSERVATIONS);
      out.push(propose(state, ctx, picked[0]!.line, picked, family, evidenceFacts, concepts, true));
    }
  }
  return out;
}

/** Every proposal the rules can currently make, job-level and family-level. */
export const allProposals = (state: ConnectionState): Connection[] => [
  ...buildConnections(state).connections,
  ...buildFamilyConnections(state),
];

// ---------------------------------------------------------------------------------------
// Owner decisions (stored in connection_reviews; server-issued, re-validated on every read)
// ---------------------------------------------------------------------------------------

export const reviewDecisions = ['confirmed', 'corrected', 'rejected'] as const;
export const connectionEdit = z.strictObject({
  rationale: z.string().trim().min(1).max(600).optional(),
  sellingPoint: z.string().trim().max(240).nullable().optional(),
});
export type ConnectionEdit = z.infer<typeof connectionEdit>;

/** The owner's own wording replaces the rule text; origin becomes owner. Not valid until checked. */
export const applyEdit = (c: Connection, edit: ConnectionEdit): Connection => ({
  ...c,
  origin: 'owner',
  rationale: edit.rationale ?? c.rationale,
  sellingPoint: edit.sellingPoint === undefined ? c.sellingPoint : edit.sellingPoint,
});

export const storedConnection = z.strictObject({
  id: z.uuid(),
  key: z.string().min(1).max(80),
  decision: z.enum(reviewDecisions),
  // What the rules proposed, kept next to the owner's final version.
  proposal: connection,
  connection,
  createdRevision: z.int().positive(),
  updatedRevision: z.int().positive(),
  createdAt: z.string(),
  // Computed on read from the owner's current records. current: usable; stale: the records
  // changed; invalid: the stored text no longer passes the checks.
  state: z.enum(['current', 'stale', 'invalid']),
  code: z.string().nullable(),
});
export type StoredConnection = z.infer<typeof storedConnection>;

export function storedState(c: Connection, state: ConnectionState) {
  const v = checkConnection(c, state);
  return v.ok
    ? { state: 'current' as const, code: null }
    : { state: STALE_CODES.has(v.code) ? ('stale' as const) : ('invalid' as const), code: v.code };
}

/**
 * The only way later features (S4 growth, S5 documents) may read connections: links the owner
 * confirmed or corrected that STILL pass validation against the current records. Rule or model
 * proposals, rejections, stale and invalid decisions, and unknown/gap entries are never returned.
 */
export const trustedConnections = (rows: StoredConnection[], state: ConnectionState): Connection[] =>
  rows
    // The stored state also covers what only the database can know (link tables that no longer match).
    .filter((r) => r.decision !== 'rejected' && r.state === 'current')
    .map((r) => checkConnection(r.connection, state))
    .flatMap((v) =>
      v.ok && v.connection.relation !== 'unknown' && v.connection.relation !== 'gap'
        ? [{ ...v.connection, status: 'confirmed' as const }]
        : [],
    );

// ---------------------------------------------------------------------------------------
// Navigation (computed, never stored)
// ---------------------------------------------------------------------------------------

export type Band = 'review' | 'verify' | 'blocked';
const bandOf = (s: Status): Band => (s === 'worth_reviewing' ? 'review' : s === 'needs_check' ? 'verify' : 'blocked');

export type ForwardJob = {
  jobId: string;
  title: string;
  company: string;
  band: Band;
  status: Status;
  unknownMandatory: string[];
  evidenceIds: string[];
  reasons: string[];
};
export type ForwardFamily = {
  key: string;
  label: string;
  origin: 'saved' | 'hypothesis';
  familyId: string | null;
  relation: MarketFamilyRow['relation'];
  evidence: Array<{ factId: string; text: string }>;
  /** Role-level potential is a hypothesis. It is never vacancy readiness. */
  potential: 'hypothesis';
  jobs: ForwardJob[];
};

function jobEntry(job: Job, state: ConnectionState): ForwardJob {
  const a = assess(job, state.facts, state.profileKey, state.profileRevision);
  return {
    jobId: job.id,
    title: job.title,
    company: job.company,
    band: bandOf(a.status),
    status: a.status,
    unknownMandatory: a.mandatory.filter((i) => i.state === 'unknown' || i.unsupported).map((i) => i.quote),
    evidenceIds: a.evidenceIds,
    reasons: a.reasons,
  };
}

/** Confirmed experience -> plausible role families -> saved vacancies by existing assessment band. */
export function forwardView(state: ConnectionState): ForwardFamily[] {
  const evidenceFacts = state.facts.filter(isEvidenceFact);
  const supporting = (keys: string[]) =>
    evidenceFacts
      .filter((f) => conceptKeysIn(factText(f)).some((k) => keys.includes(k)))
      .slice(0, MAX_CONNECTION_FACTS)
      .map((f) => ({ factId: f.id, text: oneLine(f.text) }));
  const live = state.jobs.filter((j) => j.disposition !== 'dismissed');
  const out: ForwardFamily[] = [];
  const savedConcepts = new Set<string>();
  for (const row of state.marketFamilies) {
    for (const k of row.conceptKeys) savedConcepts.add(k);
    out.push({
      key: `saved:${row.id}`, label: row.name, origin: 'saved', familyId: row.id, relation: row.relation,
      evidence: supporting(row.conceptKeys), potential: 'hypothesis',
      jobs: live.filter((j) => row.sampleJobIds.includes(j.id)).map((j) => jobEntry(j, state)),
    });
  }
  for (const f of adjacentFamilies(state.facts)) {
    if (f.conceptKeys.every((k) => savedConcepts.has(k))) continue;
    out.push({
      key: `hypothesis:${f.id}`, label: f.name, origin: 'hypothesis', familyId: null, relation: 'exploratory',
      evidence: supporting(f.conceptKeys), potential: 'hypothesis',
      jobs: live
        .filter((j) => j.requirements.some((r) => proposeSkill(r.quote).keys.some((k) => f.conceptKeys.includes(k))))
        .map((j) => jobEntry(j, state)),
    });
  }
  return out;
}

export type BackwardSkill = {
  key: string;
  label: string;
  /** Only the owner's own reviews decide this. A connection never raises it. */
  ownerState: Level;
  /** The strongest rule hypothesis for this skill in the sample, shown separately. */
  hypothesis: { relation: Relation; strength: Strength | null; connectionId: string } | null;
  jobs: number | null;
  mandatory: number | null;
  preferred: number | null;
  examples: Array<{ jobId: string; title: string; quote: string }>;
  next: string;
};
export type Backward = {
  family: { id: string; name: string };
  summary: SampleSummary;
  skills: BackwardSkill[];
  applyWhileLearning: ForwardJob[];
};

const order: Record<Relation, number> = { direct: 0, transferable: 1, adjacent: 2, gap: 3, unknown: 4 };

/** The owner-selected saved family -> trusted requirement observations -> state, evidence and next step. */
export function backwardView(state: ConnectionState, familyId: string): Backward | undefined {
  const row = state.marketFamilies.find((f) => f.id === familyId);
  if (!row) return undefined;
  const ctx = context(state);
  const sample = new Set(row.sampleJobIds);
  const sampleState = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  const summary = summarize(sampleState, sample, toRoleFamily(row), toCorrections(row));
  const baseline = buildConnections(state).connections;
  const entries = sampleEntries(sampleState, sample).filter((e) => e.status === 'included' || e.status === 'example');
  const skills = summary.skills.map((s): BackwardSkill => {
    const lines = entries.flatMap(({ job }) =>
      job.requirements
        .filter((r) => {
          // This family's own labels apply here, so a conflict elsewhere does not matter.
          const t = lineTarget(job, r.quote, state, row.id);
          return t.status === 'skill' && t.key === s.key;
        })
        .map((r) => ({ job, quote: r.quote })),
    );
    const levels = lines.map((l) => ctx.level(l.job, l.quote));
    const ownerState: Level = levels.includes('gap')
      ? 'gap'
      : levels.length && levels.every((l) => l === 'met')
        ? 'met'
        : levels.some((l) => l === 'met' || l === 'partial')
          ? 'partial'
          : 'unknown';
    const mine = baseline
      .filter(
        (c) =>
          c.skillKey === s.key &&
          c.target.kind === 'job' &&
          lines.some((l) => c.target.kind === 'job' && l.job.id === c.target.jobId && l.quote === c.target.quote),
      )
      .sort((a, b) => order[a.relation] - order[b.relation])[0];
    const next =
      ownerState === 'gap'
        ? '차이로 표시한 요건입니다. 새 경험이 생겼는지 확인하세요. 학습 계획은 다음 단계에서 세웁니다.'
        : ownerState === 'met'
          ? '충족으로 확인했습니다. 근거가 최신인지만 가끔 확인하세요.'
          : (mine?.verifyNext ?? '공고 연구에서 이 요건을 검토해 근거를 연결하세요.');
    return {
      key: s.key, label: s.label, ownerState,
      hypothesis: mine ? { relation: mine.relation, strength: mine.strength, connectionId: mine.id } : null,
      jobs: s.jobs, mandatory: s.mandatory, preferred: s.preferred,
      examples: s.examples.map((e) => ({ jobId: e.jobId, title: e.title, quote: e.quote })), next,
    };
  });
  // Documented sort: mandatory count, then job count, then label. Only when counts are shown.
  if (summary.frequency)
    skills.sort(
      (a, b) =>
        (b.mandatory ?? 0) - (a.mandatory ?? 0) || (b.jobs ?? 0) - (a.jobs ?? 0) || a.label.localeCompare(b.label, 'ko'),
    );
  return {
    family: { id: row.id, name: row.name },
    summary,
    skills,
    applyWhileLearning: state.jobs
      .filter((j) => sample.has(j.id) && j.disposition !== 'dismissed')
      .map((j) => jobEntry(j, state))
      .filter((j) => j.band !== 'blocked'),
  };
}
