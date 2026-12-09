import { z } from 'zod';
import type { Fact, Job } from './journal';
import { hasContact, hasInstructionLike, hasSensitive } from './identity';
import { latestFirst, vacancyKey } from './growth';
import { reviewStatus } from './preparation';

/**
 * Market Intelligence, offline slice (S2). Everything here is deterministic and runs on data
 * the owner already stored. Nothing is persisted, fetched or sent. A rule result is a
 * PROPOSAL: a word matched, which does not mean the listing requires the skill in that sense.
 * A count describes only the owner's chosen sample, never the German market.
 */
export const MARKET_VERSION = 'market-v1';
export const MARKET_MIN_SAMPLE = 5;
export const MAX_QUERY_TERMS = 12;
export const MAX_TERM_WORDS = 4;

// ---------------------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------------------

export const termLanguages = ['de', 'en', 'ko', 'other'] as const;
export const origins = ['owner', 'rule', 'model', 'fixture'] as const;
export const relations = ['current', 'target', 'adjacent', 'exploratory'] as const;
export const requirementKinds = ['mandatory', 'preferred', 'responsibility', 'unclear'] as const;
export const categories = ['skill', 'credential', 'condition', 'unclear'] as const;
export type Kind = (typeof requirementKinds)[number];
export type Category = (typeof categories)[number];

export const skillKey = z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/);
export const roleTerm = z.strictObject({
  text: z.string().trim().min(1).max(40),
  language: z.enum(termLanguages),
  origin: z.enum(origins),
  confirmed: z.boolean(),
});
export type RoleTerm = z.infer<typeof roleTerm>;
/** Owner-editable. Potential in a role family is never readiness for one vacancy. */
export const roleFamily = z.strictObject({
  version: z.literal(MARKET_VERSION),
  id: z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/),
  name: z.string().trim().min(1).max(80),
  relation: z.enum(relations),
  terms: z.array(roleTerm).max(24),
  conceptKeys: z.array(skillKey).max(12),
});
export type RoleFamily = z.infer<typeof roleFamily>;

export const observation = z.strictObject({
  version: z.literal(MARKET_VERSION),
  familyId: z.string().min(1).max(40),
  jobId: z.uuid(),
  quote: z.string().min(1).max(2000),
  kind: z.enum(requirementKinds),
  category: z.enum(categories),
  skillKey: skillKey.nullable(),
  skillLabel: z.string().trim().max(80).nullable(),
  origin: z.enum(origins),
  confirmed: z.boolean(),
  // Provenance by reference: the stored job carries the text, date and link.
  source: z.strictObject({
    host: z.string().max(253),
    collected: z.string().max(40),
    verification: z.literal('unverified'),
  }),
});
export type RequirementObservation = z.infer<typeof observation>;

export const searchPlan = z.strictObject({
  version: z.literal(MARKET_VERSION),
  familyId: z.string(),
  relation: z.enum(relations),
  queryTerms: z.array(roleTerm).max(MAX_QUERY_TERMS),
  proposedTerms: z.array(roleTerm).max(24),
  blocked: z.array(z.strictObject({ text: z.string().max(80), reason: z.string() })).max(24),
  execution: z.literal('manual_only'),
});
export type SearchPlan = z.infer<typeof searchPlan>;

// ---------------------------------------------------------------------------------------
// Catalog: transparent, extensible, bilingual. Terms are prefixes so German compounds and
// inflections match; "exact" terms must also end at a word boundary (short tokens).
// ---------------------------------------------------------------------------------------

type Term = { t: string; exact?: boolean };
export type Concept = {
  key: string;
  label: string;
  terms: Term[];
  /** Search wording for role families built on this concept. */
  roles: { en: string[]; de: string[]; ko: string[] };
  adjacent: string[];
};
const w = (...t: string[]): Term[] => t.map((x) => ({ t: x }));
const x = (...t: string[]): Term[] => t.map((y) => ({ t: y, exact: true }));
export const CATALOG: Concept[] = [
  {
    key: 'onboarding-training',
    label: '온보딩·교육',
    terms: w('onboarding', 'einarbeit', 'schulung', 'trainer', 'training', 'trained', 'anleit', '온보딩', '교육'),
    roles: {
      en: ['Onboarding Specialist', 'Training Coordinator'],
      de: ['Einarbeitung', 'Schulungskoordination'],
      ko: ['온보딩 담당'],
    },
    adjacent: ['operations-vendor', 'communication'],
  },
  {
    key: 'operations-vendor',
    label: '운영·공급업체 조율',
    terms: w(
      'operations', 'betriebsablauf', 'lieferant', 'vendor', 'supplier', 'einkauf', 'procurement',
      'disposition', 'inventory', 'bestand', 'logistik', '발주', '공급업체', '재고',
    ),
    roles: {
      en: ['Operations Coordinator', 'Procurement Assistant'],
      de: ['Betriebsorganisation', 'Einkaufssachbearbeitung'],
      ko: ['운영 코디네이터'],
    },
    adjacent: ['process-improvement', 'project-coordination'],
  },
  {
    key: 'process-improvement',
    label: '프로세스 개선',
    terms: w('process improvement', 'prozessoptimier', 'prozessverbesser', 'workflow', 'automation', 'automatisier', '프로세스 개선', '자동화'),
    roles: {
      en: ['Process Improvement Associate', 'Workflow Analyst'],
      de: ['Prozessoptimierung', 'Prozessmanagement'],
      ko: ['프로세스 개선 담당'],
    },
    adjacent: ['data-analysis', 'operations-vendor'],
  },
  {
    key: 'communication',
    label: '소통',
    terms: w('communication', 'kommunikation', 'stakeholder', '소통'),
    roles: { en: ['Communications Coordinator'], de: ['Kommunikation'], ko: ['커뮤니케이션 담당'] },
    adjacent: ['customer-support'],
  },
  {
    key: 'customer-support',
    label: '고객 대응',
    terms: w('customer', 'kunden', 'client support', 'kundenservice', '고객'),
    roles: { en: ['Customer Support Specialist'], de: ['Kundenservice', 'Kundenbetreuung'], ko: ['고객 지원'] },
    adjacent: ['communication'],
  },
  {
    key: 'project-coordination',
    label: '프로젝트 조율',
    terms: w('project', 'projekt', 'coordination', 'koordination', '조율'),
    roles: { en: ['Project Coordinator'], de: ['Projektkoordination'], ko: ['프로젝트 코디네이터'] },
    adjacent: ['operations-vendor', 'process-improvement'],
  },
  {
    key: 'data-analysis',
    label: '데이터 분석',
    terms: w('analysis', 'analytics', 'analyse', 'auswertung', 'reporting', '분석'),
    roles: { en: ['Data Analyst', 'Reporting Analyst'], de: ['Datenanalyse', 'Reporting'], ko: ['데이터 분석'] },
    adjacent: ['process-improvement'],
  },
  { key: 'sql', label: 'SQL', terms: x('sql', 'postgresql', 'mysql', 'sqlite'), roles: { en: [], de: [], ko: [] }, adjacent: [] },
  { key: 'python', label: 'Python', terms: x('python'), roles: { en: [], de: [], ko: [] }, adjacent: [] },
  { key: 'excel', label: 'Excel', terms: x('excel'), roles: { en: [], de: [], ko: [] }, adjacent: [] },
  { key: 'german', label: '업무 독일어', terms: w('deutsch', 'german', '독일어'), roles: { en: [], de: [], ko: [] }, adjacent: [] },
  { key: 'english', label: '업무 영어', terms: w('englisch', 'english', '영어'), roles: { en: [], de: [], ko: [] }, adjacent: [] },
];
const catalogByKey = new Map(CATALOG.map((c) => [c.key, c]));
export const conceptLabel = (key: string) => catalogByKey.get(key)?.label;

const edge = '(?<![\\p{L}\\p{N}])';
const compile = (term: Term) =>
  new RegExp(
    edge + term.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (term.exact ? '(?![\\p{L}\\p{N}])' : ''),
    'iu',
  );
const matchers = CATALOG.map((c) => ({ c, res: c.terms.map(compile) }));

const credentialWords =
  /\b(certificat\w*|certified|certification|credentials?|licen[cs]e\w*|degree|diploma|bachelor|master|abschluss|hochschulabschluss|zertifikat\w*|zertifizier\w*|anerkennung|approbation|führerschein|berufszulassung|ausbildung|studium)\b|자격증|학위|석사|학사|면허/iu;
const conditionWords =
  /\b(remote|hybrid|on[ -]site|homeoffice|commut\w*|relocat\w*|reisebereitschaft|schicht\w*|shift\w*|overtime|wochenstunden|working hours|hours per week|vollzeit|teilzeit|full[ -]time|part[ -]time|arbeitszeit\w*|standort|arbeitsort|salar(?:y|ies)|gehalt|vergütung|entgelt|visa|visum|sponsorship|work (?:permit|authori[sz]ation)|right to work|arbeitserlaubnis|aufenthaltstitel)\b|근무 형태|재택|교대/iu;
const negation =
  /\b(no|not|without|never|kein(?:e|en|er|es)?|nicht|ohne|nie)\b|필요 없|불필요|없이|무관/iu;

export type Proposal = {
  category: Category;
  /** Candidate keys the words suggest. More than one means the owner must choose. */
  keys: string[];
  status: 'proposed' | 'ambiguous' | 'unmapped' | 'negated' | 'credential' | 'condition';
};

/** Rule proposal for one stored requirement line. It reads only the line itself. */
export function proposeSkill(line: string): Proposal {
  // Text that talks to a reader is never turned into a label; the owner decides.
  if (hasInstructionLike(line)) return { category: 'unclear', keys: [], status: 'unmapped' };
  if (credentialWords.test(line)) return { category: 'credential', keys: [], status: 'credential' };
  if (conditionWords.test(line)) return { category: 'condition', keys: [], status: 'condition' };
  const keys = matchers.filter(({ res }) => res.some((r) => r.test(line))).map(({ c }) => c.key);
  if (!keys.length) return { category: 'unclear', keys: [], status: 'unmapped' };
  // "No SQL needed" must never read as a SQL requirement.
  if (negation.test(line)) return { category: 'unclear', keys, status: 'negated' };
  // Several skills in one line ("and", "or", a slash) are not split on the owner's behalf.
  if (keys.length > 1) return { category: 'skill', keys, status: 'ambiguous' };
  return { category: 'skill', keys, status: 'proposed' };
}

// ---------------------------------------------------------------------------------------
// Owner corrections (session-local until a migration is approved)
// ---------------------------------------------------------------------------------------

export type Correction = {
  /** A catalog key, a custom key, or null to say "no skill". */
  skillKey: string | null;
  skillLabel: string | null;
  category: Category;
  kind?: Kind;
  ignore?: boolean;
};
export const correctionId = (jobId: string, quote: string) => `${jobId}\n${quote}`;
export type Corrections = ReadonlyMap<string, Correction>;

const slug = (label: string) =>
  'custom-' +
  label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
/** An owner-typed label becomes a custom key. Labels with no latin letters get a stable hash. */
export function customKey(label: string): string {
  const s = slug(label);
  if (s.length > 'custom-'.length + 1) return s;
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return 'custom-' + h.toString(36);
}

// ---------------------------------------------------------------------------------------
// Sample and demand
// ---------------------------------------------------------------------------------------

export type SampleState = {
  jobs: Job[];
  profileKey: string;
  profileRevision: number;
};
export type EntryStatus =
  | 'included'
  | 'example'
  | 'duplicate'
  | 'dismissed'
  | 'missing'
  | 'stale';
export type Entry = { job: Job; status: EntryStatus };

const hostOf = (raw: string) => (URL.canParse(raw) ? new URL(raw).host : '');

/**
 * Same inclusion rules as Growth: one reliable vacancy counts once; no stored review, a
 * review made before the last profile change, a dismissed job, a repeated link and a job
 * without an identifiable link do not enter a count (the last one stays visible as an
 * example). Newest review wins among duplicates.
 */
export function sampleEntries(state: SampleState, selected: ReadonlySet<string>): Entry[] {
  const identities = new Set<string>();
  return state.jobs
    .filter((j) => selected.has(j.id))
    .sort(latestFirst)
    .map((job): Entry => {
      if (job.disposition === 'dismissed') return { job, status: 'dismissed' };
      const review = reviewStatus(job, state.profileKey, state.profileRevision);
      if (review !== 'current') return { job, status: review };
      const key = vacancyKey(job.url);
      if (!key) return { job, status: 'example' };
      if (identities.has(key)) return { job, status: 'duplicate' };
      identities.add(key);
      return { job, status: 'included' };
    });
}

export function observations(
  entries: Entry[],
  familyId: string,
  corrections: Corrections = new Map(),
): RequirementObservation[] {
  const out: RequirementObservation[] = [];
  for (const { job, status } of entries) {
    if (status !== 'included' && status !== 'example') continue;
    for (const r of job.requirements) {
      const fix = corrections.get(correctionId(job.id, r.quote));
      if (fix?.ignore) continue;
      const rule = proposeSkill(r.quote);
      const owner = fix !== undefined;
      const key = owner ? fix.skillKey : rule.status === 'proposed' ? rule.keys[0]! : null;
      out.push({
        version: MARKET_VERSION,
        familyId,
        jobId: job.id,
        quote: r.quote,
        kind: fix?.kind ?? r.kind,
        category: owner ? fix.category : rule.category,
        skillKey: key,
        skillLabel: key ? (owner ? fix.skillLabel : (conceptLabel(key) ?? null)) : null,
        origin: owner ? 'owner' : 'rule',
        confirmed: owner,
        source: {
          host: hostOf(job.url),
          collected: job.collected,
          verification: 'unverified',
        },
      });
    }
  }
  return out;
}

export type SkillRow = {
  key: string;
  label: string;
  /** null while the sample is too small for any count. */
  jobs: number | null;
  confirmedJobs: number | null;
  mandatory: number | null;
  preferred: number | null;
  responsibility: number | null;
  unclear: number | null;
  examples: Array<{ jobId: string; title: string; quote: string; kind: Kind; confirmed: boolean }>;
};
export type SampleSummary = {
  version: typeof MARKET_VERSION;
  familyId: string;
  basis: { profileKey: string; profileRevision: number; reviews: Array<{ jobId: string; reviewRevision: number }> };
  threshold: number;
  selected: number;
  denominator: number;
  excluded: Record<'duplicate' | 'dismissed' | 'missing' | 'stale' | 'unidentified', number>;
  dates?: { first: string; last: string };
  sources: Array<{ host: string; jobs: number }>;
  frequency: boolean;
  skills: SkillRow[];
  credentials: Array<{ jobId: string; title: string; quote: string }>;
  conditions: Array<{ jobId: string; title: string; quote: string }>;
  needsOwner: { ambiguous: number; unmapped: number; negated: number };
  limitations: string[];
};

export function summarize(
  state: SampleState,
  selected: ReadonlySet<string>,
  family: Pick<RoleFamily, 'id'>,
  corrections: Corrections = new Map(),
): SampleSummary {
  const entries = sampleEntries(state, selected);
  const included = entries.filter((e) => e.status === 'included');
  const all = observations(entries, family.id, corrections);
  const countable = new Set(included.map((e) => e.job.id));
  const titles = new Map(entries.map((e) => [e.job.id, e.job.title]));
  const frequency = included.length >= MARKET_MIN_SAMPLE;
  const rows = new Map<string, SkillRow & { sets: Record<'jobs' | 'conf' | Kind, Set<string>> }>();
  for (const o of all) {
    if (o.category !== 'skill' || !o.skillKey) continue;
    let row = rows.get(o.skillKey);
    if (!row) {
      row = {
        key: o.skillKey,
        label: o.skillLabel ?? o.skillKey,
        jobs: null, confirmedJobs: null, mandatory: null, preferred: null, responsibility: null, unclear: null,
        examples: [],
        sets: { jobs: new Set(), conf: new Set(), mandatory: new Set(), preferred: new Set(), responsibility: new Set(), unclear: new Set() },
      };
      rows.set(o.skillKey, row);
    }
    row.examples.push({ jobId: o.jobId, title: titles.get(o.jobId) ?? '', quote: o.quote, kind: o.kind, confirmed: o.confirmed });
    if (countable.has(o.jobId)) {
      row.sets.jobs.add(o.jobId);
      if (o.confirmed) row.sets.conf.add(o.jobId);
      row.sets[o.kind].add(o.jobId);
    }
  }
  const skills = [...rows.values()]
    .map(({ sets, ...row }) => ({
      ...row,
      jobs: frequency ? sets.jobs.size : null,
      confirmedJobs: frequency ? sets.conf.size : null,
      mandatory: frequency ? sets.mandatory.size : null,
      preferred: frequency ? sets.preferred.size : null,
      responsibility: frequency ? sets.responsibility.size : null,
      unclear: frequency ? sets.unclear.size : null,
    }))
    .sort((a, b) => (b.jobs ?? 0) - (a.jobs ?? 0) || a.key.localeCompare(b.key));
  const pick = (c: Category) =>
    all.filter((o) => o.category === c).map((o) => ({ jobId: o.jobId, title: titles.get(o.jobId) ?? '', quote: o.quote }));
  const hosts = new Map<string, number>();
  for (const e of included) hosts.set(hostOf(e.job.url), (hosts.get(hostOf(e.job.url)) ?? 0) + 1);
  const dates = included.map((e) => e.job.collected).sort();
  const proposals = all.filter((o) => !o.confirmed).map((o) => proposeSkill(o.quote).status);
  const n = (s: Proposal['status']) => proposals.filter((p) => p === s).length;
  return {
    version: MARKET_VERSION,
    familyId: family.id,
    basis: {
      profileKey: state.profileKey,
      profileRevision: state.profileRevision,
      reviews: entries.map((e) => ({ jobId: e.job.id, reviewRevision: e.job.reviewRevision ?? 0 })),
    },
    threshold: MARKET_MIN_SAMPLE,
    selected: entries.length,
    denominator: included.length,
    excluded: {
      duplicate: entries.filter((e) => e.status === 'duplicate').length,
      dismissed: entries.filter((e) => e.status === 'dismissed').length,
      missing: entries.filter((e) => e.status === 'missing').length,
      stale: entries.filter((e) => e.status === 'stale').length,
      unidentified: entries.filter((e) => e.status === 'example').length,
    },
    dates: dates.length ? { first: dates[0]!, last: dates[dates.length - 1]! } : undefined,
    sources: [...hosts].map(([host, jobs]) => ({ host, jobs })).sort((a, b) => b.jobs - a.jobs || a.host.localeCompare(b.host)),
    frequency,
    skills,
    credentials: pick('credential'),
    conditions: pick('condition'),
    needsOwner: { ambiguous: n('ambiguous'), unmapped: n('unmapped'), negated: n('negated') },
    limitations: [
      '직접 고른 저장 공고 표본의 결과이며 독일 전체 시장이 아닙니다.',
      '공고의 현재 게시 여부는 확인하지 않았습니다.',
      '단어가 일치한 규칙 제안이며, 확인 열의 값만 직접 확인한 것입니다.',
      '자격증, 학위, 근무 조건은 역량 빈도와 따로 표시합니다.',
    ],
  };
}

// ---------------------------------------------------------------------------------------
// Role families and the bounded search plan
// ---------------------------------------------------------------------------------------

const langOf = (text: string): RoleTerm['language'] =>
  /[가-힣]/u.test(text) ? 'ko' : /[äöüß]|ung\b|keit\b|einkauf|kunden|betrieb/iu.test(text) ? 'de' : 'en';

/** A term may name a role or a skill. It may not carry contact data, sensitive words or CV text. */
export function checkTerm(text: string, facts: Fact[] = []): { ok: true } | { ok: false; reason: string } {
  const t = text.trim();
  if (!t) return { ok: false, reason: '비어 있습니다.' };
  if (Array.from(t).length > 40) return { ok: false, reason: '40자를 넘습니다.' };
  if (t.split(/\s+/u).length > MAX_TERM_WORDS) return { ok: false, reason: '단어가 너무 많아 문장처럼 보입니다.' };
  if (hasContact(t)) return { ok: false, reason: '연락처나 링크는 검색어에 넣지 않습니다.' };
  if (hasSensitive(t)) return { ok: false, reason: '민감한 속성은 검색어에 넣지 않습니다.' };
  if (hasInstructionLike(t)) return { ok: false, reason: '지시문처럼 보이는 표현입니다.' };
  if (/\d{4,}/u.test(t)) return { ok: false, reason: '긴 숫자는 식별 정보일 수 있습니다.' };
  const lower = t.toLowerCase();
  if (t.split(/\s+/u).length >= 3 && facts.some((f) => f.text.toLowerCase().includes(lower)))
    return { ok: false, reason: '내 경력 문장의 일부를 그대로 검색어로 보내지 않습니다.' };
  return { ok: true };
}

export function familyFromConcept(key: string, relation: RoleFamily['relation'] = 'exploratory'): RoleFamily | undefined {
  const c = catalogByKey.get(key);
  if (!c || !c.roles.en.length) return undefined;
  const mk = (text: string, language: RoleTerm['language']): RoleTerm => ({ text, language, origin: 'rule', confirmed: false });
  return {
    version: MARKET_VERSION,
    id: key,
    name: c.label,
    relation,
    conceptKeys: [key],
    terms: [...c.roles.en.map((t) => mk(t, 'en')), ...c.roles.de.map((t) => mk(t, 'de')), ...c.roles.ko.map((t) => mk(t, 'ko'))],
  };
}

/**
 * Adjacent families suggested from the owner's CONFIRMED facts only. Every one is exploratory
 * until the owner says otherwise. A keyword hit is a hint, not a statement about ability.
 */
export function adjacentFamilies(facts: Fact[]): RoleFamily[] {
  const confirmed = facts.filter((f) => f.mode === 'fact');
  const hit = new Set<string>();
  for (const { c, res } of matchers)
    if (confirmed.some((f) => res.some((r) => r.test(f.text + ' ' + f.quote)))) hit.add(c.key);
  const out = new Map<string, RoleFamily>();
  for (const key of hit)
    for (const next of [key, ...(catalogByKey.get(key)?.adjacent ?? [])]) {
      const f = familyFromConcept(next, 'exploratory');
      if (f) out.set(next, f);
    }
  return [...out.values()];
}

export function buildSearchPlan(family: RoleFamily, facts: Fact[] = []): SearchPlan {
  const seen = new Set<string>();
  const proposed: RoleTerm[] = [];
  const query: RoleTerm[] = [];
  const blocked: SearchPlan['blocked'] = [];
  for (const term of family.terms) {
    const key = term.text.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const verdict = checkTerm(term.text, facts);
    if (!verdict.ok) {
      blocked.push({ text: term.text.slice(0, 80), reason: verdict.reason });
      continue;
    }
    const clean = { ...term, text: term.text.trim() };
    // Only a term the owner confirmed may leave the preview, and never more than the bound.
    if (clean.confirmed && query.length < MAX_QUERY_TERMS) query.push(clean);
    else proposed.push(clean);
  }
  return {
    version: MARKET_VERSION,
    familyId: family.id,
    relation: family.relation,
    queryTerms: query,
    proposedTerms: proposed,
    blocked,
    execution: 'manual_only',
  };
}

export const withTerm = (family: RoleFamily, text: string, origin: RoleTerm['origin'] = 'owner'): RoleFamily => ({
  ...family,
  terms: [...family.terms, { text: text.trim(), language: langOf(text), origin, confirmed: origin === 'owner' }].slice(0, 24),
});

/** Catalog concepts whose words appear in a text. Word overlap only: a hint, never a finding. */
export function conceptKeysIn(text: string): string[] {
  return matchers.filter(({ res }) => res.some((r) => r.test(text))).map(({ c }) => c.key);
}
/** Catalog concepts the catalog lists as adjacent to one concept. */
export const adjacentConcepts = (key: string): string[] => catalogByKey.get(key)?.adjacent ?? [];
/** Concepts that name a concrete tool or language: an exact word is a stronger sign than for activities. */
export const TOOL_CONCEPTS: ReadonlySet<string> = new Set(['sql', 'python', 'excel', 'german', 'english']);
