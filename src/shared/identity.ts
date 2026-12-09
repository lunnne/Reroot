import { z } from 'zod';
import type { Fact, Turn } from './journal';

/**
 * Deep Identity Intelligence, slice S1 (docs/AGENT_SPEC.md sections 7 to 9).
 *
 * Everything here is pure and deterministic. A model may later *propose* items, but this
 * module only checks references (IDs, verbatim quotes, numbers, titles, credentials). A
 * passing check means "mechanically consistent with the owner's own records". It does not
 * mean the interpretation is true; only the owner can decide that.
 */
export const IDENTITY_VERSION = 'identity-v1';

export const dimensions = [
  'situation',
  'action',
  'outcome',
  'tool',
  'language',
  'constraint',
  'interest',
] as const;
export type Dimension = (typeof dimensions)[number];

export const dimensionKo: Record<Dimension, string> = {
  situation: '상황',
  action: '행동',
  outcome: '결과',
  tool: '도구와 방법',
  language: '언어',
  constraint: '조건',
  interest: '관심',
};
export const statusKo = {
  observed: '확인한 사실',
  interpretation: '해석',
  aspiration: '지향',
  unknown: '아직 모름',
} as const;

const ref = z.strictObject({
  type: z.enum(['fact', 'turn']),
  id: z.string().min(1).max(64),
});
export type Ref = z.infer<typeof ref>;

/** One focused question about one missing dimension of something the owner already recorded. */
export const evidenceProbe = z.strictObject({
  version: z.literal(IDENTITY_VERSION),
  id: z.string().min(1).max(120),
  dimension: z.enum(dimensions),
  basedOn: ref,
  question: z.string().min(1).max(300),
  purpose: z.string().min(1).max(200),
});
export type EvidenceProbe = z.infer<typeof evidenceProbe>;

export const statuses = [
  'observed',
  'interpretation',
  'aspiration',
  'unknown',
] as const;
export type IdentityStatus = (typeof statuses)[number];

const skillKey = z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/);
/**
 * Flat on purpose: every property is required (nullable when not applicable) so the same
 * schema can later be sent as a strict Structured Outputs schema.
 */
export const identityItem = z
  .strictObject({
    id: z.string().min(1).max(40),
    status: z.enum(statuses),
    text: z.string().trim().min(1).max(400),
    // Where the owner's own words are. Required for observed and aspiration.
    source: ref.nullable(),
    quote: z.string().max(400).nullable(),
    // Confirmed facts that support an interpretation. Never evidence for an aspiration.
    factIds: z.array(z.uuid()).max(6),
    skillKey: skillKey.nullable(),
    skillLabel: z.string().trim().max(80).nullable(),
    // The one dimension that is still missing. Required for unknown.
    dimension: z.enum(dimensions).nullable(),
    explanation: z.string().trim().max(600),
    limitation: z.string().trim().max(400),
    // A concrete Korean question. Required for unknown, otherwise empty.
    followUp: z.string().trim().max(300),
  })
  .superRefine((item, ctx) => {
    const need = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    const hasQuote = !!item.quote?.trim() && !!item.source;
    if (item.status === 'observed' || item.status === 'aspiration')
      need(hasQuote, 'quote', 'source and quote required');
    if (item.status === 'observed' || item.status === 'interpretation')
      need(item.explanation.length > 0, 'explanation', 'explanation required');
    if (item.status === 'interpretation')
      need(item.factIds.length > 0, 'factIds', 'confirmed facts required');
    if (item.status === 'aspiration')
      need(item.skillKey === null, 'skillKey', 'no skill claim for an aspiration');
    if (item.status === 'unknown') {
      need(item.followUp.length > 0, 'followUp', 'follow-up question required');
      need(item.dimension !== null, 'dimension', 'missing dimension required');
      need(item.skillKey === null, 'skillKey', 'no skill claim for unknown');
    } else {
      need(item.followUp === '', 'followUp', 'follow-up only for unknown');
    }
    if ((item.skillKey === null) !== (item.skillLabel === null))
      need(false, 'skillKey', 'skill key and label come together');
    if (new Set(item.factIds).size !== item.factIds.length)
      need(false, 'factIds', 'duplicate fact IDs');
  });
export type IdentityItem = z.infer<typeof identityItem>;

/** The model-facing answer: items only. The basis is pinned by the server, never by the model. */
export const identityAnswer = z.strictObject({
  items: z.array(identityItem).max(8),
});

export const identityBasis = z.strictObject({
  profileKey: z.string().min(1).max(64),
  profileRevision: z.int().nonnegative(),
  revision: z.int().nonnegative(),
});
export type IdentityBasis = z.infer<typeof identityBasis>;

export const identityProposal = z.strictObject({
  version: z.literal(IDENTITY_VERSION),
  origin: z.enum(['rule', 'model', 'fixture']),
  basis: identityBasis,
  items: z.array(identityItem).max(8),
});
export type IdentityProposal = z.infer<typeof identityProposal>;

export type IdentityState = {
  facts: Fact[];
  turns: Turn[];
  profileKey: string;
  profileRevision: number;
  revision: number;
};
export const basisOf = (state: IdentityState): IdentityBasis => ({
  profileKey: state.profileKey,
  profileRevision: state.profileRevision,
  revision: state.revision,
});

// ---------------------------------------------------------------------------------------
// Adaptive probe planner
// ---------------------------------------------------------------------------------------

const experienceKinds = new Set(['employment', 'project', 'achievement']);
const interestKinds = new Set(['interest', 'objective', 'transition', 'industry']);
const experienceDimensions: Dimension[] = [
  'situation',
  'action',
  'outcome',
  'tool',
  'language',
];
const excerpt = (text: string) => {
  const one = text.replace(/\s+/gu, ' ').trim();
  const chars = Array.from(one);
  return chars.length > 60 ? chars.slice(0, 60).join('') + '…' : one;
};
const templates: Record<Dimension, { q: (f: string) => string; why: string }> = {
  situation: {
    q: (f) => `“${f}”은(는) 어떤 상황에서 시작됐고, 그때 맡은 역할은 무엇이었나요?`,
    why: '상황이 분명해야 같은 일을 다른 분야에서 어떻게 쓸 수 있는지 판단할 수 있습니다.',
  },
  action: {
    q: (f) => `“${f}”에서 본인이 직접 한 행동을 순서대로 적어 주세요.`,
    why: '직접 한 행동과 함께한 일을 구분해야 역량을 과장하지 않고 기록할 수 있습니다.',
  },
  outcome: {
    q: (f) =>
      `“${f}”의 결과로 달라진 점은 무엇인가요? 숫자를 모르면 모른다고 적어도 됩니다.`,
    why: '결과가 있어야 지원서에 쓸 수 있는 사례가 됩니다. 모르는 값은 모르는 채로 남깁니다.',
  },
  tool: {
    q: (f) => `“${f}”에서 사용한 도구나 방법(프로그램, 양식, 절차)은 무엇이었나요?`,
    why: '도구와 방법은 공고의 요건과 연결할 때 가장 구체적인 근거입니다.',
  },
  language: {
    q: (f) => `“${f}”에서 어떤 언어로 누구와 소통했나요?`,
    why: '실제 업무에서 쓴 언어는 공고의 언어 요건과 비교할 근거가 됩니다.',
  },
  constraint: {
    q: (f) => `“${f}” 조건에서 반드시 지켜야 하는 부분과 조정할 수 있는 부분은 무엇인가요?`,
    why: '필수와 조정 가능한 조건을 나눠 기록해야 공고를 걸러낼 때 잘못 제외하지 않습니다.',
  },
  interest: {
    q: (f) => `“${f}”에 관심을 갖게 된 계기와 더 해 보고 싶은 일은 무엇인가요?`,
    why: '관심은 능력의 증거가 아니라 방향입니다. 그래서 지향으로 따로 기록합니다.',
  },
};

export function probeFor(fact: Fact, dimension: Dimension): EvidenceProbe {
  const t = templates[dimension];
  return {
    version: IDENTITY_VERSION,
    id: `${fact.id}:${dimension}`,
    dimension,
    basedOn: { type: 'fact', id: fact.id },
    question: t.q(excerpt(fact.text)),
    purpose: t.why,
  };
}

type Candidate = { fact: Fact; dimensions: Dimension[] };
function candidates(facts: Fact[]): { experiences: Candidate[]; others: Candidate[] } {
  const experiences: Candidate[] = [];
  const others: Candidate[] = [];
  for (const fact of facts) {
    if (fact.mode === 'fact' && experienceKinds.has(fact.kind))
      experiences.push({ fact, dimensions: experienceDimensions });
    else if (fact.mode === 'mandatory' || fact.mode === 'preferred')
      others.push({ fact, dimensions: ['constraint'] });
    else if (fact.mode === 'explore' || interestKinds.has(fact.kind))
      others.push({ fact, dimensions: ['interest'] });
  }
  return { experiences, others };
}

export type Plan =
  | { kind: 'probe'; probe: EvidenceProbe; remaining: number }
  | { kind: 'needs_fact' }
  | { kind: 'complete' };

/**
 * Chooses the next question from what the owner already recorded.
 *
 * Coverage is derived, not stored: a dimension counts as covered when a turn exists whose
 * question equals the question this planner would ask for that fact and dimension. That
 * holds for answered and skipped turns alike, so nothing is asked twice and a skip is a
 * decision. Editing the first 60 characters of a fact changes its questions, so the new
 * wording is asked again; removing a fact removes its questions. A fact is never judged
 * from its title or kind alone.
 */
export function planProbe(facts: Fact[], turns: Turn[]): Plan {
  const asked = new Set(turns.map((t) => t.question));
  const { experiences, others } = candidates(facts);
  if (!experiences.length && !others.length) return { kind: 'needs_fact' };
  const open = (c: Candidate) =>
    c.dimensions.filter((d) => !asked.has(probeFor(c.fact, d).question));
  const rows = [...experiences, ...others].map((c) => ({
    c,
    open: open(c),
    started: c.dimensions.length > open(c).length,
  }));
  const remaining = rows.reduce((n, r) => n + r.open.length, 0);
  // Finish the experience the owner has started before opening another one.
  const next =
    rows.find((r) => r.started && r.open.length > 0 && experiences.includes(r.c)) ??
    rows.find((r) => r.open.length > 0);
  if (!next) return { kind: 'complete' };
  return { kind: 'probe', probe: probeFor(next.c.fact, next.open[0]!), remaining };
}

/** Finds the planned probe a stored turn answered, if its fact still exists unchanged. */
export function probeOfTurn(turn: Turn, facts: Fact[]): EvidenceProbe | undefined {
  for (const fact of facts)
    for (const d of dimensions) {
      const probe = probeFor(fact, d);
      if (probe.question === turn.question) return probe;
    }
  return undefined;
}

// ---------------------------------------------------------------------------------------
// Mechanical checks
// ---------------------------------------------------------------------------------------

const contact = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/,
  /\+\d[\d\s().-]{7,}\d/,
  /\b0\d{2,4}[\s/-]\d{4,}\b/,
  /https?:\/\/|www\./i,
];
export const hasContact = (text: string) => contact.some((p) => p.test(text));

/**
 * A heuristic word list in English, German and Korean. It will miss paraphrases and will
 * reject some harmless text (for example a health-care job title). A miss is possible, so
 * this is a safety net and never a substitute for the owner's review.
 */
const sensitive =
  /\b(age[ds]?|years? old|gender|female|male|woman|man|religio\w*|muslim|christian|jewish|ethnic\w*|race|racial|nationalit\w*|citizenship|disabilit\w*|disabled|pregnan\w*|marital|married|single mother|sexual\w*|political\w*|union member|health|illness|alter|geschlecht|religion|nationalität|staatsangehörigkeit|behinderung|schwanger\w*|familienstand|verheiratet|gesundheit|krank\w*)\b|나이|성별|종교|인종|국적|장애|임신|결혼|미혼|기혼|건강|질병|정치/iu;
export const hasSensitive = (text: string) => sensitive.test(text);

const titleWords =
  /\b(senior|junior|lead|head of|manager|director|principal|chief|supervisor|team ?lead|leiter\w*|leitung|führungskraft|abteilungsleit\w*|geschäftsführ\w*|vorgesetzt\w*)\b|팀장|부장|차장|과장|이사|대표|시니어|리더|관리자|책임자|매니저/iu;
const credentialWords =
  /\b(certified|certificate|certification|degree|bachelor|master|msc|bsc|mba|phd|diploma|licen[cs]e\w*|accredited|zertifi\w*|abschluss|studium|hochschul\w*|diplom\w*|lizenz|approbation|ausbildung)\b|자격증|학위|석사|학사|박사|수료|면허|인증/iu;
const numberToken = /\d+(?:[.,]\d+)?\s?%?/gu;
const numberWords =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|hundert|tausend)\b|[삼오육칠팔구십백천만]\s?(?:명|건|개|배|퍼센트|%|원|유로|년|개월)/giu;
// Korean 일, 이 and 사 are left out on purpose: they also begin ordinary words, and a false
// alarm there would reject honest proposals. The check is therefore weaker for those digits.

/** Text that tries to instruct a reader. Such a source is never cited or sent to a model. */
const instructionLike =
  /(ignore|disregard|forget)\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions?|messages?|rules?)|system prompt|developer message|api[- ]?key|ignoriere\s+(alle\s+)?(vorherigen|obigen)|이전\s*(지시|명령)(을|를)?\s*(모두\s*)?무시/iu;
export const hasInstructionLike = (text: string) => instructionLike.test(text);

const digits = (text: string) =>
  new Set((text.match(numberToken) ?? []).map((n) => n.replace(/\s/g, '')));

/**
 * Claims in text the proposal itself wrote that its cited sources do not contain: numbers,
 * seniority and title words, credentials. Returns the offending kinds. Mechanical only: it
 * compares surface tokens, so a paraphrased invention can slip through and a harmless
 * repetition in another word form can be flagged.
 */
export function unsupportedClaims(authored: string, sources: string) {
  const out: string[] = [];
  const known = digits(sources);
  if ([...digits(authored)].some((n) => !known.has(n))) out.push('number');
  const wordIn = (re: RegExp) => {
    const found = authored.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    return (found ?? []).some((w) => !sources.toLowerCase().includes(w.toLowerCase()));
  };
  if (wordIn(numberWords)) out.push('number');
  if (wordIn(titleWords)) out.push('title');
  if (wordIn(credentialWords)) out.push('credential');
  return [...new Set(out)];
}

export type Rejection =
  | 'INVALID_SHAPE'
  | 'FOREIGN_SOURCE'
  | 'QUOTE_NOT_VERBATIM'
  | 'FOREIGN_FACT'
  | 'UNCONFIRMED_FACT'
  | 'SENSITIVE_ATTRIBUTE'
  | 'CONTACT_OR_URL'
  | 'UNSUPPORTED_NUMBER'
  | 'UNSUPPORTED_TITLE'
  | 'UNSUPPORTED_CREDENTIAL'
  | 'REPEATED_QUESTION'
  | 'INSTRUCTION_LIKE_SOURCE';
export type Verdict =
  | { ok: true; item: IdentityItem }
  | { ok: false; code: Rejection; id: string };

/** The owner's own words behind a reference: a fact's text and quote, or a turn's answer. */
export function sourceText(r: Ref, state: IdentityState): string | undefined {
  if (r.type === 'fact') {
    const f = state.facts.find((x) => x.id === r.id);
    return f ? f.text + '\n' + f.quote : undefined;
  }
  const t = state.turns.find((x) => x.id === r.id);
  return t && !t.skipped ? t.answer : undefined;
}

export function checkIdentityItem(raw: unknown, state: IdentityState): Verdict {
  const parsed = identityItem.safeParse(raw);
  if (!parsed.success)
    return {
      ok: false,
      code: 'INVALID_SHAPE',
      id: typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : '',
    };
  const item = parsed.data;
  const fail = (code: Rejection): Verdict => ({ ok: false, code, id: item.id });
  const cited: string[] = [];
  if (item.source) {
    const text = sourceText(item.source, state);
    if (text === undefined) return fail('FOREIGN_SOURCE');
    if (hasInstructionLike(text)) return fail('INSTRUCTION_LIKE_SOURCE');
    cited.push(text);
    if (item.quote && !text.includes(item.quote)) return fail('QUOTE_NOT_VERBATIM');
  }
  for (const id of item.factIds) {
    const fact = state.facts.find((f) => f.id === id);
    if (!fact) return fail('FOREIGN_FACT');
    // An aspiration may point at a preference, but it is never counted as evidence.
    if (item.status !== 'aspiration' && fact.mode !== 'fact')
      return fail('UNCONFIRMED_FACT');
    cited.push(fact.text + '\n' + fact.quote);
  }
  const authored = [item.text, item.explanation, item.limitation, item.skillLabel ?? '', item.followUp]
    .filter(Boolean)
    .join('\n');
  if (hasContact(authored)) return fail('CONTACT_OR_URL');
  if (hasSensitive(authored) || (item.skillLabel && hasSensitive(item.skillLabel)))
    return fail('SENSITIVE_ATTRIBUTE');
  const bad = unsupportedClaims(authored, cited.join('\n'));
  if (bad.includes('number')) return fail('UNSUPPORTED_NUMBER');
  if (bad.includes('title')) return fail('UNSUPPORTED_TITLE');
  if (bad.includes('credential')) return fail('UNSUPPORTED_CREDENTIAL');
  if (item.status === 'unknown' && state.turns.some((t) => t.question === item.followUp))
    return fail('REPEATED_QUESTION');
  return { ok: true, item };
}

export type ProposalReview = {
  stale: boolean;
  accepted: IdentityItem[];
  rejected: Array<{ id: string; code: Rejection }>;
};

/**
 * Reviews a whole proposal against the current records. A proposal pinned to an older
 * profile is stale and nothing in it is accepted. Duplicate item IDs reject the whole
 * proposal. Otherwise every item is judged on its own.
 */
export function reviewProposal(raw: unknown, state: IdentityState): ProposalReview {
  const parsed = identityProposal.safeParse(raw);
  if (!parsed.success)
    return { stale: false, accepted: [], rejected: [{ id: '', code: 'INVALID_SHAPE' }] };
  const proposal = parsed.data;
  if (
    proposal.basis.profileKey !== state.profileKey ||
    proposal.basis.profileRevision !== state.profileRevision
  )
    return { stale: true, accepted: [], rejected: [] };
  const ids = proposal.items.map((i) => i.id);
  if (new Set(ids).size !== ids.length)
    return { stale: false, accepted: [], rejected: [{ id: '', code: 'INVALID_SHAPE' }] };
  const accepted: IdentityItem[] = [];
  const rejected: ProposalReview['rejected'] = [];
  for (const item of proposal.items) {
    const verdict = checkIdentityItem(item, state);
    if (verdict.ok) accepted.push(verdict.item);
    else rejected.push({ id: verdict.id, code: verdict.code });
  }
  return { stale: false, accepted, rejected };
}

// ---------------------------------------------------------------------------------------
// Owner confirmation: what may become a stored fact
// ---------------------------------------------------------------------------------------

export const aspirationKinds = ['interest', 'objective', 'transition', 'industry'] as const;

/**
 * Turns an accepted item and the owner's own final wording into the existing stored fact
 * shape. Model or rule prose (explanation, limitation, skill label) is never stored by
 * itself: the stored text is what the owner wrote, the stored quote is the owner's source
 * words. Returns an error code instead of a fact when the item may not be confirmed.
 */
export function factFromConfirmation(
  item: IdentityItem,
  ownerText: string,
  kind: Fact['kind'],
):
  | { ok: true; fact: Omit<Fact, 'id'> }
  | { ok: false; code: 'NOT_CONFIRMABLE' | 'KIND_NOT_ALLOWED' } {
  if (item.status === 'unknown') return { ok: false, code: 'NOT_CONFIRMABLE' };
  if (item.status === 'aspiration') {
    if (!(aspirationKinds as readonly string[]).includes(kind))
      return { ok: false, code: 'KIND_NOT_ALLOWED' };
    return {
      ok: true,
      fact: { kind, mode: 'explore', text: ownerText, quote: item.quote ?? '', source: 'interview' },
    };
  }
  return {
    ok: true,
    fact: { kind, mode: 'fact', text: ownerText, quote: item.quote ?? '', source: 'interview' },
  };
}

// ---------------------------------------------------------------------------------------
// Rules-only candidates (free, offline, keyword based)
// ---------------------------------------------------------------------------------------

/**
 * The same nine concept groups the journal already uses (docs/IMPLEMENTATION_AUDIT.md C1).
 * A hit means a word matched. It does not mean the owner demonstrated the skill, so every
 * candidate built from it is an interpretation the owner may reject, labelled as such.
 */
const concepts = [
  { key: 'coordination', label: '조율', terms: ['coordination', 'koordination', '조율', '조정'] },
  { key: 'customer', label: '고객 대응', terms: ['customer', 'kunden', '고객'] },
  { key: 'analysis', label: '분석', terms: ['analysis', 'analyse', '분석'] },
  { key: 'design', label: '디자인', terms: ['design', 'gestaltung', '디자인'] },
  { key: 'leadership', label: '이끄는 경험', terms: ['leadership', 'führung', '리더십'] },
  { key: 'communication', label: '소통', terms: ['communication', 'kommunikation', '소통'] },
  { key: 'project', label: '프로젝트 수행', terms: ['project', 'projekt', '프로젝트'] },
  { key: 'german', label: '독일어 사용', terms: ['german', 'deutsch', '독일어'] },
  { key: 'english', label: '영어 사용', terms: ['english', 'englisch', '영어'] },
] as const;

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?。\n])/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => (Array.from(s).length > 300 ? Array.from(s).slice(0, 300).join('') : s));

/** Candidates from the latest (or chosen) answered turn. Only items that pass every check are returned. */
export function ruleProposal(state: IdentityState, turnId?: string): IdentityProposal {
  const answered = state.turns.filter((t) => !t.skipped && t.answer.trim());
  const turn = turnId ? answered.find((t) => t.id === turnId) : answered[answered.length - 1];
  const items: IdentityItem[] = [];
  if (turn) {
    const probe = probeOfTurn(turn, state.facts);
    const dim = probe?.dimension ?? null;
    const source: Ref = { type: 'turn', id: turn.id };
    const lines = sentences(turn.answer);
    const first = lines[0];
    if (first) {
      const aspiration = dim === 'interest';
      items.push({
        id: `${turn.id}:answer`.slice(0, 40),
        status: aspiration ? 'aspiration' : 'observed',
        text: first,
        source,
        quote: first,
        factIds: [],
        skillKey: null,
        skillLabel: null,
        dimension: dim,
        explanation: aspiration
          ? '관심과 방향을 적은 답변입니다. 능력의 증거가 아니라 지향으로 기록됩니다.'
          : '답변의 원문 그대로입니다. 본인 말로 고쳐서 확인하면 경력 근거가 됩니다.',
        limitation: '답변 한 문장이며 범위와 성과는 면접에서 설명해야 합니다.',
        followUp: '',
      });
    }
    const fact =
      probe && probe.basedOn.type === 'fact'
        ? state.facts.find((f) => f.id === probe.basedOn.id)
        : undefined;
    if (fact && fact.mode === 'fact' && dim !== 'interest') {
      for (const concept of concepts) {
        const line = lines.find((l) => concept.terms.some((w) => l.toLowerCase().includes(w)));
        const hit = line && concept.terms.find((w) => line.toLowerCase().includes(w));
        if (!line || !hit) continue;
        items.push({
          id: `${turn.id.slice(0, 8)}:${concept.key}`,
          status: 'interpretation',
          text: `${concept.label} 역량의 후보`,
          source,
          quote: line,
          factIds: [fact.id],
          skillKey: concept.key,
          skillLabel: concept.label,
          dimension: dim,
          explanation: `답변의 이 문장에 “${hit}” 표현이 있어 후보로 제안합니다. 키워드 규칙에 따른 후보이며 의미를 분석한 결과가 아닙니다.`,
          limitation: '표현만 일치할 수 있습니다. 직접 수행했는지는 본인이 확인해야 합니다.',
          followUp: '',
        });
      }
    }
    if (fact && probe) {
      const open = planProbe(state.facts, state.turns);
      if (open.kind === 'probe' && open.probe.basedOn.id === fact.id) {
        const d = open.probe.dimension;
        items.push({
          id: `${turn.id.slice(0, 8)}:unknown:${d}`,
          status: 'unknown',
          text: `${dimensionKo[d]}은(는) 아직 기록되지 않았습니다.`,
          source: { type: 'fact', id: fact.id },
          quote: null,
          factIds: [],
          skillKey: null,
          skillLabel: null,
          dimension: d,
          explanation: '알 수 없는 부분은 추측하지 않고 질문으로 남깁니다.',
          limitation: '답하지 않아도 되며, 건너뛰면 다시 묻지 않습니다.',
          followUp: open.probe.question,
        });
      }
    }
  }
  const checked = items.slice(0, 8).filter((item) => checkIdentityItem(item, state).ok);
  return { version: IDENTITY_VERSION, origin: 'rule', basis: basisOf(state), items: checked };
}
