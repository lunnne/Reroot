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
 * Connecting the dots (connection-v1): owner-confirmed evidence -> normalized skill -> an exact
 * stored job line (or trusted market observations) -> role -> a possible selling point.
 *
 * Everything here is computed from records that already exist and is NOT stored. A connection is
 * a hypothesis the owner reviews; it never changes a job assessment, a fact or a profile. Word
 * overlap is a mechanical hint, not proof of ability. Absence of evidence is `unknown`, never `gap`.
 */
export const CONNECTION_VERSION = 'connection-v1' as const;
export const MAX_CONNECTION_FACTS = 6;
export const MAX_FAMILY_OBSERVATIONS = 24;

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
});
export type EvidenceRef = z.infer<typeof evidenceRef>;

export const connection = z.strictObject({
  id: z.string().min(1).max(80),
  version: z.literal(CONNECTION_VERSION),
  // 1 to 6 confirmed facts for direct, transferable and adjacent; none for unknown; optional for gap.
  evidence: z.array(evidenceRef).max(MAX_CONNECTION_FACTS),
  skillKey,
  skillLabel: z.string().trim().min(1).max(80),
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('job'), jobId: z.uuid(), quote: z.string().min(1).max(2000) }),
    z.strictObject({
      kind: z.literal('family'),
      roleFamilyId: z.uuid(),
      observations: z.array(ref).min(1).max(MAX_FAMILY_OBSERVATIONS),
    }),
  ]),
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
  basis: z.strictObject({
    profileKey: z.string(),
    profileRevision: z.int().nonnegative(),
    reviewRevision: z.int().nonnegative(),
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
  };
}

/** The owner's own review state of one stored line. Undefined when the job has no current review. */
const levelOf = (job: Job, state: ConnectionState, quote: string): Level | undefined => {
  const a = assess(job, state.facts, state.profileKey, state.profileRevision);
  return [...a.mandatory, ...a.preferred].find((i) => i.quote === quote)?.state;
};
const kindOf = (job: Job, quote: string) =>
  job.reviews.find((r) => r.quote === quote)?.kind ?? job.requirements.find((r) => r.quote === quote)?.kind;

/** A job line's skill: a trusted (fresh, confirmed, not ignored) owner label wins, else a single rule hit. */
export function lineTarget(job: Job, quote: string, state: ConnectionState) {
  for (const family of state.marketFamilies)
    for (const o of family.observations)
      if (o.jobId === job.id && o.quote === quote && !o.stale && o.confirmed) {
        if (o.ignored) return { status: 'ignored' as const };
        if (o.category === 'skill' && o.skillKey)
          return {
            status: 'skill' as const,
            key: o.skillKey,
            label: o.skillLabel ?? conceptLabel(o.skillKey) ?? o.skillKey,
            by: 'owner' as const,
          };
        return { status: 'other' as const };
      }
  const rule = proposeSkill(quote);
  if (rule.status === 'proposed')
    return {
      status: 'skill' as const,
      key: rule.keys[0]!,
      label: conceptLabel(rule.keys[0]!) ?? rule.keys[0]!,
      by: 'rule' as const,
    };
  return { status: rule.status };
}

const basisFor = (state: ConnectionState, jobs: Job[]) => ({
  profileKey: state.profileKey,
  profileRevision: state.profileRevision,
  reviewRevision: Math.max(0, ...jobs.map((j) => j.reviewRevision ?? 0)),
});

// ---------------------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------------------

export type Rejection =
  | 'INVALID_SHAPE' | 'STALE_BASIS' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'NOT_EVIDENCE_KIND'
  | 'INVALID_CHAIN' | 'UNKNOWN_TARGET' | 'STALE_TARGET' | 'QUOTE_NOT_STORED' | 'UNTRUSTED_OBSERVATION'
  | 'INVALID_RELATION' | 'MANDATORY_NOT_MET' | 'STRENGTH_TOO_HIGH' | 'UNLINKED_SKILL'
  | 'UNSUPPORTED_CLAIM' | 'INSTRUCTION_LIKE' | 'SENSITIVE' | 'CONTACT';
export type Verdict = { ok: true; connection: Connection } | { ok: false; code: Rejection };

/**
 * Mechanical validation against the owner's CURRENT records. It proves references, ownership,
 * freshness and rule consistency. It cannot prove that a rationale is semantically true.
 */
export function checkConnection(raw: unknown, state: ConnectionState): Verdict {
  const parsed = connection.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const c = parsed.data;
  const no = (code: Rejection): Verdict => ({ ok: false, code });
  if (c.basis.profileKey !== state.profileKey || c.basis.profileRevision !== state.profileRevision)
    return no('STALE_BASIS');

  // Relation shape. Absence of evidence is `unknown`; `gap` needs an explicit contradiction.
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

  // Evidence: owned, currently confirmed, an evidence kind, and honest about its chain.
  const facts: Fact[] = [];
  for (const e of c.evidence) {
    const fact = state.facts.find((f) => f.id === e.factId);
    if (!fact) return no('FOREIGN_FACT');
    if (fact.mode !== 'fact') return no('UNCONFIRMED_FACT');
    if (!isEvidenceFact(fact)) return no('NOT_EVIDENCE_KIND');
    const now = evidenceOf(fact, state)!;
    if (e.source !== fact.source || e.chain !== now.chain || e.reviewId !== now.reviewId) return no('INVALID_CHAIN');
    facts.push(fact);
  }

  // Target: an exact stored line of a current job, or trusted observations of a saved family.
  let targetKey: string | undefined;
  const targetJobs: Job[] = [];
  let mandatoryLine: { job: Job; quote: string } | undefined;
  if (c.target.kind === 'job') {
    const t = c.target;
    const job = state.jobs.find((j) => j.id === t.jobId);
    if (!job) return no('UNKNOWN_TARGET');
    if (job.disposition === 'dismissed' || isReviewStale(job, state.profileKey, state.profileRevision))
      return no('STALE_TARGET');
    if (!job.requirements.some((r) => r.quote === t.quote)) return no('QUOTE_NOT_STORED');
    targetJobs.push(job);
    const line = lineTarget(job, t.quote, state);
    targetKey = line.status === 'skill' ? line.key : undefined;
    if (kindOf(job, t.quote) === 'mandatory') mandatoryLine = { job, quote: t.quote };
  } else {
    const t = c.target;
    const family = state.marketFamilies.find((f) => f.id === t.roleFamilyId);
    if (!family) return no('UNKNOWN_TARGET');
    for (const o of t.observations) {
      const job = state.jobs.find((j) => j.id === o.jobId);
      if (!job) return no('UNKNOWN_TARGET');
      if (job.disposition === 'dismissed' || isReviewStale(job, state.profileKey, state.profileRevision))
        return no('STALE_TARGET');
      if (!job.requirements.some((r) => r.quote === o.quote)) return no('QUOTE_NOT_STORED');
      const saved = family.observations.find((x) => x.jobId === o.jobId && x.quote === o.quote);
      if (
        !family.sampleJobIds.includes(o.jobId) || !saved || saved.stale || !saved.confirmed ||
        saved.ignored || saved.category !== 'skill'
      )
        return no('UNTRUSTED_OBSERVATION');
      if (targetKey !== undefined && saved.skillKey !== targetKey) return no('UNLINKED_SKILL');
      targetKey = saved.skillKey ?? undefined;
      targetJobs.push(job);
    }
  }
  if (c.roleFamilyId && !state.marketFamilies.some((f) => f.id === c.roleFamilyId)) return no('UNKNOWN_TARGET');
  if (!targetKey || c.skillKey !== targetKey) return no('UNLINKED_SKILL');
  if (JSON.stringify(c.basis) !== JSON.stringify(basisFor(state, targetJobs))) return no('STALE_BASIS');

  // Relation against the evidence. Word overlap decides what can be called direct.
  const shared = facts.filter((f) => conceptKeysIn(factText(f)).includes(c.skillKey));
  if (c.relation === 'direct' && (shared.length !== facts.length || !TOOL_CONCEPTS.has(c.skillKey)))
    return no('INVALID_RELATION');
  if (c.relation === 'transferable' && c.strength === 'moderate' && shared.length === 0) return no('STRENGTH_TOO_HIGH');
  if (c.relation === 'adjacent' && shared.length > 0) return no('INVALID_RELATION');
  // A mandatory line the owner has not marked met can never be called a direct match.
  if (c.relation === 'direct' && mandatoryLine && levelOf(mandatoryLine.job, state, mandatoryLine.quote) !== 'met')
    return no('MANDATORY_NOT_MET');

  // Text the proposal wrote: nothing sensitive, nothing that instructs, nothing the sources lack.
  const authored = [c.rationale, c.limitation, c.contradiction ?? '', c.verifyNext, c.sellingPoint ?? '', c.skillLabel];
  if (authored.some(hasContact)) return no('CONTACT');
  if (authored.some(hasSensitive)) return no('SENSITIVE');
  if (authored.some(hasInstructionLike)) return no('INSTRUCTION_LIKE');
  const sources = [
    ...facts.map(factText),
    ...(c.target.kind === 'job' ? [c.target.quote] : c.target.observations.map((o) => o.quote)),
  ].join('\n');
  if (unsupportedClaims([c.rationale, c.sellingPoint ?? ''].join('\n'), sources).length)
    return no('UNSUPPORTED_CLAIM');
  return { ok: true, connection: c };
}

/** True when a connection no longer matches the owner's current records. Its text is kept. */
export const isStale = (c: Connection, state: ConnectionState) => {
  const v = checkConnection(c, state);
  return (
    !v.ok &&
    (v.code === 'STALE_BASIS' || v.code === 'STALE_TARGET' || v.code === 'UNTRUSTED_OBSERVATION' || v.code === 'INVALID_CHAIN' ||
      v.code === 'FOREIGN_FACT' || v.code === 'UNCONFIRMED_FACT')
  );
};

// ---------------------------------------------------------------------------------------
// Rule baseline
// ---------------------------------------------------------------------------------------

const clip = (text: string, n: number) => (text.length > n ? text.slice(0, n - 1).trimEnd() + '…' : text);
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export type Skipped = {
  jobId: string;
  quote: string;
  reason: 'ambiguous' | 'negated' | 'credential' | 'condition' | 'unmapped' | 'ignored' | 'other';
};
export type Baseline = {
  connections: Connection[];
  skipped: Skipped[];
  /** A stale, unreviewed or dismissed job is never connected, and the page says why. */
  jobs: Array<{ jobId: string; status: 'connected' | 'stale' | 'not_reviewed' | 'dismissed' }>;
};

/**
 * One connection per skill line: the strongest honest relation, or `unknown` with a concrete
 * follow-up. A line the owner marked as a gap stays a gap. Nothing is confirmed here.
 */
export function buildConnections(state: ConnectionState): Baseline {
  const evidenceFacts = state.facts.filter(isEvidenceFact);
  const concepts = new Map(evidenceFacts.map((f) => [f.id, conceptKeysIn(factText(f))]));
  const out: Connection[] = [];
  const skipped: Skipped[] = [];
  const jobsOut: Baseline['jobs'] = [];
  for (const job of state.jobs) {
    if (job.disposition === 'dismissed') {
      jobsOut.push({ jobId: job.id, status: 'dismissed' });
      continue;
    }
    if (!job.reviews.length) {
      jobsOut.push({ jobId: job.id, status: 'not_reviewed' });
      continue;
    }
    if (isReviewStale(job, state.profileKey, state.profileRevision)) {
      jobsOut.push({ jobId: job.id, status: 'stale' });
      continue;
    }
    jobsOut.push({ jobId: job.id, status: 'connected' });
    const basis = basisFor(state, [job]);
    for (const r of job.requirements) {
      const line = lineTarget(job, r.quote, state);
      if (line.status !== 'skill') {
        skipped.push({ jobId: job.id, quote: r.quote, reason: line.status });
        continue;
      }
      const level = levelOf(job, state, r.quote);
      const mandatory = kindOf(job, r.quote) === 'mandatory';
      const base = {
        version: CONNECTION_VERSION, skillKey: line.key, skillLabel: line.label,
        target: { kind: 'job' as const, jobId: job.id, quote: r.quote }, roleFamilyId: null,
        origin: 'rule' as const, status: 'proposed' as const, basis,
      };
      const id = (relation: Relation, fs: Fact[]) =>
        `c-${evidenceTag([job.id, r.quote, line.key, relation, ...fs.map((f) => f.id)])}`;
      const quoteShort = clip(oneLine(r.quote), 80);
      if (level === 'gap') {
        out.push({
          ...base, id: id('gap', []), evidence: [], relation: 'gap', strength: null,
          rationale: '이 요건을 내가 직접 “차이”로 표시했습니다. 규칙은 이 표시를 뒤집지 않습니다.',
          limitation: '내 표시를 그대로 보여 줄 뿐입니다. 근거가 생기면 공고 연구에서 다시 검토해야 합니다.',
          contradiction: '내가 이 요건 검토에서 “차이”로 표시했습니다.',
          verifyNext: `“${quoteShort}”에 해당하는 경험이 새로 생겼는지 확인하고, 있다면 경력 노트에 먼저 기록하세요.`,
          sellingPoint: null,
        });
        continue;
      }
      const shared = evidenceFacts
        .filter((f) => concepts.get(f.id)!.includes(line.key))
        .slice(0, MAX_CONNECTION_FACTS);
      const adjacent = evidenceFacts
        .filter(
          (f) =>
            !concepts.get(f.id)!.includes(line.key) &&
            concepts.get(f.id)!.some((k) => adjacentConcepts(k).includes(line.key)),
        )
        .slice(0, MAX_CONNECTION_FACTS);
      const ref = (fs: Fact[]) => fs.map((f) => evidenceOf(f, state)!);
      if (shared.length) {
        const tool = TOOL_CONCEPTS.has(line.key);
        // Direct only for a named tool or language, and never for a mandatory line the owner
        // has not marked met: then the same words are only a hypothesis.
        const relation: Relation = tool && (!mandatory || level === 'met') ? 'direct' : 'transferable';
        const strength: Strength =
          relation === 'direct' ? (shared.length > 1 && level === 'met' ? 'strong' : 'moderate')
          : shared.length > 1 ? 'moderate' : 'weak';
        // A transferable link that shares words may be moderate; direct 'strong' needs two facts and the owner's "met".
        const first = oneLine(shared[0]!.text);
        out.push({
          ...base, id: id(relation, shared), evidence: ref(shared), relation,
          strength: relation === 'transferable' && strength === 'strong' ? 'moderate' : strength,
          rationale:
            relation === 'direct'
              ? `내가 확인한 경력 “${clip(first, 120)}”에 같은 도구·언어 표현이 있어 이 요건과 맞닿습니다.`
              : tool
                ? `내가 확인한 경력 “${clip(first, 120)}”에 같은 표현이 있지만 이 필수 요건을 아직 충족으로 확인하지 않아 직접 일치로 보지 않습니다.`
                : `내가 확인한 경력 “${clip(first, 120)}”과 이 요건이 같은 활동 영역의 단어를 공유합니다. 일하는 환경이 다를 수 있어 전이 가능성으로만 봅니다.`,
          limitation: '단어가 겹친다는 규칙 판단입니다. 실제 숙련도, 업무 범위, 자격은 이 연결이 보여 주지 않습니다.',
          contradiction: null,
          verifyNext: `“${quoteShort}”에 맞는 실제 작업 예시 한 가지(상황·행동·결과)를 인터뷰에서 기록해 근거를 강화하세요.`,
          sellingPoint: `확인한 경력: “${clip(first, 140)}” — ${line.label} 요건과 관련될 수 있습니다.`,
        });
      } else if (adjacent.length) {
        const first = oneLine(adjacent[0]!.text);
        out.push({
          ...base, id: id('adjacent', adjacent), evidence: ref(adjacent), relation: 'adjacent', strength: 'weak',
          rationale: `내가 확인한 경력 “${clip(first, 120)}”은 ${line.label}과 인접한 영역으로 분류되지만 이 요건의 단어는 없습니다. 탐색용 가설입니다.`,
          limitation: '인접 영역이라는 분류일 뿐 이 요건을 충족한다는 뜻이 아닙니다. 약한 연결로만 표시합니다.',
          contradiction: null,
          verifyNext: `이 경험에서 “${quoteShort}”와 실제로 겹치는 부분이 있는지 직접 적어 보세요.`,
          sellingPoint: null,
        });
      } else {
        out.push({
          ...base, id: id('unknown', []), evidence: [], relation: 'unknown', strength: null,
          rationale: '확인한 경력 근거에서 이 요건과 이어지는 내용을 찾지 못했습니다. 근거가 없다는 것은 경험이 없다는 뜻이 아니라 아직 모른다는 뜻입니다.',
          limitation: '규칙은 기록된 단어만 읽습니다. 기록하지 않은 경험은 보이지 않습니다.',
          contradiction: null,
          verifyNext: `“${quoteShort}”와 관련된 경험이 있는지, 있다면 어떤 상황에서 무엇을 했는지 인터뷰에서 한 가지 답해 보세요.`,
          sellingPoint: null,
        });
      }
    }
  }
  return { connections: out, skipped, jobs: jobsOut };
}

// ---------------------------------------------------------------------------------------
// Session-only owner review
// ---------------------------------------------------------------------------------------

export type Decision = {
  status: 'confirmed' | 'rejected';
  basisKey: string;
  edited?: { rationale?: string; sellingPoint?: string | null };
};
export const basisKey = (c: Connection) =>
  `${c.basis.profileKey}:${c.basis.profileRevision}:${c.basis.reviewRevision}`;
/** What the page shows for a connection once the owner's decision for THIS visit is applied. */
export function reviewed(c: Connection, decision: Decision | undefined, state: ConnectionState) {
  const stale = isStale(c, state);
  if (!decision) return { connection: c, state: 'proposed' as const, stale };
  const changed = decision.basisKey !== basisKey(c);
  const edited: Connection = decision.edited
    ? {
        ...c,
        origin: 'owner',
        rationale: decision.edited.rationale ?? c.rationale,
        sellingPoint: decision.edited.sellingPoint === undefined ? c.sellingPoint : decision.edited.sellingPoint,
      }
    : c;
  return {
    connection: { ...edited, status: decision.status },
    state: decision.status,
    stale: stale || changed,
  };
}
/** The owner's edited text passes the same checks as any proposal. */
export const checkEdited = (c: Connection, edit: NonNullable<Decision['edited']>, state: ConnectionState) =>
  checkConnection(
    {
      ...c,
      origin: 'owner',
      rationale: edit.rationale ?? c.rationale,
      sellingPoint: edit.sellingPoint === undefined ? c.sellingPoint : edit.sellingPoint,
    },
    state,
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
  const sample = new Set(row.sampleJobIds);
  const sampleState = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  const summary = summarize(sampleState, sample, toRoleFamily(row), toCorrections(row));
  const baseline = buildConnections(state).connections;
  const entries = sampleEntries(sampleState, sample).filter((e) => e.status === 'included' || e.status === 'example');
  const skills = summary.skills.map((s): BackwardSkill => {
    const lines = entries.flatMap(({ job }) =>
      job.requirements
        .filter((r) => {
          const t = lineTarget(job, r.quote, state);
          return t.status === 'skill' && t.key === s.key;
        })
        .map((r) => ({ job, quote: r.quote })),
    );
    const levels = lines.map((l) => levelOf(l.job, state, l.quote) ?? 'unknown');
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
