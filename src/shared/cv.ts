import { z } from 'zod';
import { assess, type Level } from './assessment';
import { trustedConnections, type ConnectionState, type StoredConnection } from './connections';
import { hasInstructionLike, unsupportedClaims } from './identity';
import type { Fact, Job } from './journal';
import { conceptKeysIn, conceptLabel } from './market';

/**
 * S5: the owner's structured master record, and complete CV and cover-letter documents built from
 * it. Everything here is deterministic and offline: no model, no provider, no translation.
 *
 * Rules the validators enforce mechanically:
 * - titles, employers, dates, levels and headings equal the master record exactly; a document
 *   cannot edit them (the owner edits the master record);
 * - a line that claims experience either equals a confirmed fact exactly or is the owner's own
 *   edit, which stays unverified until the owner checks it and is blocked from "reviewed" when it
 *   adds a number, a title word or a credential that no cited source contains;
 * - a missing piece is a visible placeholder, never a guess;
 * - the clean export contains no provenance and only reviewed text.
 *
 * Limits (disclosed in the UI): fact text is used as the owner wrote it, so a document in another
 * language needs the owner's own polishing; claim checks compare surface tokens only.
 */
export const MASTER_VERSION = 'master-v1' as const;
export const DOCUMENT_VERSION = 'document-v1' as const;
export const MAX_ENTRY_FACTS = 8;
export const MAX_BULLETS = 4;

// ---------------------------------------------------------------------------------------
// Master record
// ---------------------------------------------------------------------------------------

export const entryKinds = ['header', 'employment', 'education', 'project', 'language', 'qualification', 'skill'] as const;
export type EntryKind = (typeof entryKinds)[number];

const plain = (max: number) =>
  z.string().trim().min(1).max(max).refine((v) => !hasInstructionLike(v), 'instruction-like text');
const optional = (max: number) =>
  z.string().trim().max(max).refine((v) => !hasInstructionLike(v), 'instruction-like text');
/** Year with optional month: the precision the owner gave is preserved, never padded. */
export const datePoint = z.strictObject({
  year: z.int().min(1950).max(2100),
  month: z.int().min(1).max(12).optional(),
});
export type DatePoint = z.infer<typeof datePoint>;
export const endPoint = z.union([datePoint, z.literal('present')]);
const span = { start: datePoint.nullable(), end: endPoint.nullable() };

export const entryContent = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('header'),
    name: plain(120),
    location: optional(120),
    email: optional(120),
    phone: optional(40),
    links: z.array(z.string().trim().url().max(300)).max(4),
  }),
  z.strictObject({ kind: z.literal('employment'), title: plain(160), employer: plain(160), location: optional(120), ...span }),
  z.strictObject({
    kind: z.literal('education'),
    degree: plain(160),
    institution: plain(160),
    status: z.enum(['completed', 'ongoing', 'unknown']),
    ...span,
  }),
  z.strictObject({ kind: z.literal('project'), name: plain(160), role: optional(120), ...span }),
  z.strictObject({ kind: z.literal('language'), name: plain(60), level: plain(80) }),
  z.strictObject({ kind: z.literal('qualification'), name: plain(160), issuer: optional(160), date: datePoint.nullable() }),
  z.strictObject({ kind: z.literal('skill'), name: plain(80), group: optional(60) }),
]);
export type EntryContent = z.infer<typeof entryContent>;

export const entryInput = z.strictObject({
  content: entryContent,
  factIds: z.array(z.uuid()).max(MAX_ENTRY_FACTS),
});

export const masterEntry = z.strictObject({
  id: z.uuid(),
  content: entryContent,
  factIds: z.array(z.uuid()).max(MAX_ENTRY_FACTS),
  createdRevision: z.int().positive(),
  updatedRevision: z.int().positive(),
});
export type MasterEntry = z.infer<typeof masterEntry>;

export type EntryRejection = 'INVALID_SHAPE' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'DUPLICATE_FACT' | 'DATE_ORDER';

const ord = (p: DatePoint) => p.year * 12 + (p.month ?? 1);
/** Mechanical check of an owner-entered entry against the owner's current facts. */
export function checkEntry(raw: unknown, facts: Fact[]): { ok: true; value: z.infer<typeof entryInput> } | { ok: false; code: EntryRejection } {
  const parsed = entryInput.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const v = parsed.data;
  if (new Set(v.factIds).size !== v.factIds.length) return { ok: false, code: 'DUPLICATE_FACT' };
  for (const id of v.factIds) {
    const f = facts.find((x) => x.id === id);
    if (!f) return { ok: false, code: 'FOREIGN_FACT' };
    if (f.mode !== 'fact') return { ok: false, code: 'UNCONFIRMED_FACT' };
  }
  const c = v.content;
  if ('start' in c && c.start && c.end && c.end !== 'present' && ord(c.end) < ord(c.start))
    return { ok: false, code: 'DATE_ORDER' };
  return { ok: true, value: v };
}

/** Fields the owner left empty. They become visible placeholders in a document, never guesses. */
export function missingFields(c: EntryContent): string[] {
  const out: string[] = [];
  if ('start' in c && !c.start) out.push('start');
  if ('end' in c && !c.end) out.push('end');
  if (c.kind === 'qualification' && !c.date) out.push('date');
  return out;
}

/**
 * A transparent starting point, not a result: one entry per existing confirmed fact of a
 * structured kind. Titles, employers, institutions and dates stay empty for the owner to enter;
 * nothing is read out of free text.
 */
export type EntryProposal = { kind: EntryKind; factIds: string[]; text: string };
export function proposeEntries(facts: Fact[], entries: MasterEntry[]): EntryProposal[] {
  const used = new Set(entries.flatMap((e) => e.factIds));
  const map: Partial<Record<Fact['kind'], EntryKind>> = {
    employment: 'employment', education: 'education', project: 'project', language: 'language',
    certification: 'qualification', technical: 'skill',
  };
  return facts
    .filter((f) => f.mode === 'fact' && map[f.kind] && !used.has(f.id))
    .map((f) => ({ kind: map[f.kind]!, factIds: [f.id], text: f.text }));
}

// ---------------------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------------------

export const languages = ['de', 'en'] as const;
export type Lang = (typeof languages)[number];
export const variants = ['generic', 'tailored'] as const;
export const sectionKinds = ['summary', 'experience', 'education', 'projects', 'skills', 'languages', 'qualifications'] as const;
export type SectionKind = (typeof sectionKinds)[number];

export const HEADINGS: Record<Lang, Record<SectionKind, string>> = {
  de: {
    summary: 'Profil', experience: 'Berufserfahrung', education: 'Ausbildung', projects: 'Projekte',
    skills: 'Kenntnisse', languages: 'Sprachen', qualifications: 'Qualifikationen',
  },
  en: {
    summary: 'Profile', experience: 'Experience', education: 'Education', projects: 'Projects',
    skills: 'Skills', languages: 'Languages', qualifications: 'Qualifications',
  },
};

const T = {
  de: {
    present: 'heute',
    noPeriod: '[Zeitraum fehlt]',
    summary: '[Kurzprofil: 2–3 Sätze aus Ihren bestätigten Erfahrungen ergänzen]',
    greeting: 'Sehr geehrte Damen und Herren,',
    opening: (role: string, company: string) => `hiermit bewerbe ich mich auf die Stelle „${role}“ bei ${company}.`,
    evidenceLead: 'Aus meiner bisherigen Tätigkeit bringe ich Folgendes mit:',
    evidenceNone: '[Relevante Erfahrung: ergänzen. Zu dieser Stelle gibt es noch keine passenden bestätigten Belege]',
    motivation: '[Motivation: Warum diese Stelle und dieser Arbeitgeber? In eigenen Worten ergänzen]',
    closing: 'Über eine Einladung zu einem Gespräch freue ich mich.',
    farewell: 'Mit freundlichen Grüßen',
    name: '[Name ergänzen]',
  },
  en: {
    present: 'present',
    noPeriod: '[period missing]',
    summary: '[Profile: add 2–3 sentences based on your confirmed experience]',
    greeting: 'Dear Hiring Team,',
    opening: (role: string, company: string) => `I am applying for the position "${role}" at ${company}.`,
    evidenceLead: 'From my previous work I bring the following:',
    evidenceNone: '[Relevant experience: add it. No confirmed evidence matches this role yet]',
    motivation: '[Motivation: why this role and this employer? Add in your own words]',
    closing: 'I would welcome the opportunity to discuss my application in an interview.',
    farewell: 'Kind regards',
    name: '[add your name]',
  },
} as const;

export const templateKeys = ['summary', 'greeting', 'opening', 'evidence_lead', 'evidence_none', 'motivation', 'closing', 'farewell', 'name'] as const;
export type TemplateKey = (typeof templateKeys)[number];
/** The wording of a template line. The validator recomputes it, so a template line cannot drift. */
export function templateText(key: TemplateKey, lang: Lang, ctx: { company?: string; role?: string; name?: string } = {}): string {
  const t = T[lang];
  switch (key) {
    case 'summary': return t.summary;
    case 'greeting': return t.greeting;
    case 'opening': return t.opening(ctx.role ?? '', ctx.company ?? '');
    case 'evidence_lead': return t.evidenceLead;
    case 'evidence_none': return t.evidenceNone;
    case 'motivation': return t.motivation;
    case 'closing': return t.closing;
    case 'farewell': return t.farewell;
    case 'name': return ctx.name || t.name;
  }
}

export const line = z.strictObject({
  id: z.string().min(1).max(60),
  text: z.string().max(2000),
  origin: z.enum(['fact', 'template', 'owner_edit']),
  /** Only for origin 'template'. */
  template: z.enum(templateKeys).optional(),
  factIds: z.array(z.uuid()).max(MAX_ENTRY_FACTS),
  /** The owner checked this line. An owner edit starts unverified. */
  verified: z.boolean(),
});
export type Line = z.infer<typeof line>;

export const item = z.strictObject({
  id: z.string().min(1).max(60),
  entryId: z.uuid().nullable(),
  title: z.string().max(200),
  org: z.string().max(200),
  period: z.string().max(60),
  detail: z.string().max(200),
  lines: z.array(line).max(12),
});
export type Item = z.infer<typeof item>;

export const cvDocument = z.strictObject({
  version: z.literal(DOCUMENT_VERSION),
  type: z.literal('cv'),
  language: z.enum(languages),
  variant: z.enum(variants),
  applicationId: z.uuid().nullable(),
  jobId: z.uuid().nullable(),
  header: z.strictObject({ name: z.string(), location: z.string(), email: z.string(), phone: z.string(), links: z.array(z.string()) }).nullable(),
  sections: z.array(z.strictObject({ kind: z.enum(sectionKinds), heading: z.string().max(60), items: z.array(item).max(30) })).max(7),
});
export type CvDocument = z.infer<typeof cvDocument>;

export const letterDocument = z.strictObject({
  version: z.literal(DOCUMENT_VERSION),
  type: z.literal('letter'),
  language: z.enum(languages),
  variant: z.literal('tailored'),
  applicationId: z.uuid(),
  jobId: z.uuid(),
  recipient: z.strictObject({ company: z.string().max(200), role: z.string().max(300) }),
  sender: z.strictObject({ name: z.string(), location: z.string() }).nullable(),
  greeting: line,
  paragraphs: z.array(z.strictObject({ id: z.string().min(1).max(60), lines: z.array(line).min(1).max(12) })).max(8),
  farewell: line,
  signature: line,
});
export type LetterDocument = z.infer<typeof letterDocument>;
export const documentSchema = z.discriminatedUnion('type', [cvDocument, letterDocument]);
export type Doc = z.infer<typeof documentSchema>;

// ---------------------------------------------------------------------------------------
// State, formatting
// ---------------------------------------------------------------------------------------

export type CvState = {
  facts: Fact[];
  jobs: Job[];
  entries: MasterEntry[];
  profileKey: string;
  profileRevision: number;
  /** For tailoring only. Rejected, stale or invalid connections are never read. */
  connectionState?: ConnectionState;
  connections?: StoredConnection[];
};

const two = (n: number) => String(n).padStart(2, '0');
export function formatPoint(p: DatePoint | 'present', lang: Lang): string {
  if (p === 'present') return T[lang].present;
  return p.month ? `${two(p.month)}/${p.year}` : String(p.year);
}
export function formatPeriod(start: DatePoint | null, end: DatePoint | 'present' | null, lang: Lang): string {
  if (!start && !end) return T[lang].noPeriod;
  if (!start) return `${T[lang].noPeriod} – ${end ? formatPoint(end, lang) : ''}`.trim();
  if (!end) return `${formatPoint(start, lang)} – ${lang === 'de' ? '[Ende fehlt]' : '[end missing]'}`;
  const a = formatPoint(start, lang);
  const b = formatPoint(end, lang);
  return a === b ? a : `${a} – ${b}`;
}

/** The exact fields a document item must carry for an entry. */
export function derive(entry: MasterEntry, lang: Lang): Pick<Item, 'title' | 'org' | 'period' | 'detail'> {
  const c = entry.content;
  switch (c.kind) {
    case 'employment': return { title: c.title, org: [c.employer, c.location].filter(Boolean).join(', '), period: formatPeriod(c.start, c.end, lang), detail: '' };
    case 'education': return { title: c.degree, org: c.institution, period: formatPeriod(c.start, c.end, lang), detail: c.status === 'ongoing' ? (lang === 'de' ? 'laufend' : 'ongoing') : '' };
    case 'project': return { title: c.name, org: c.role, period: formatPeriod(c.start, c.end, lang), detail: '' };
    case 'language': return { title: c.name, org: '', period: '', detail: c.level };
    case 'qualification': return { title: c.name, org: c.issuer, period: c.date ? formatPoint(c.date, lang) : T[lang].noPeriod, detail: '' };
    case 'skill': return { title: c.name, org: '', period: '', detail: c.group };
    case 'header': return { title: c.name, org: c.location, period: '', detail: '' };
  }
}

const sectionOf: Partial<Record<EntryKind, SectionKind>> = {
  employment: 'experience', education: 'education', project: 'projects',
  skill: 'skills', language: 'languages', qualification: 'qualifications',
};
const sectionOrder: SectionKind[] = ['summary', 'experience', 'education', 'projects', 'skills', 'languages', 'qualifications'];
const sortKey = (e: MasterEntry) => {
  const c = e.content;
  if (!('start' in c) || !c.start) return -1;
  const end = c.end === 'present' ? 9999 * 12 : c.end ? ord(c.end) : ord(c.start);
  return end;
};

// ---------------------------------------------------------------------------------------
// Tailoring: which confirmed evidence is shown first, and why
// ---------------------------------------------------------------------------------------

export type Why = {
  lineId: string;
  reason: 'requirement' | 'connection' | 'order';
  /** The exact stored requirement line, when the reason is one. */
  quote: string | null;
  jobId: string | null;
  skillLabel: string | null;
  factIds: string[];
};
export type Unknown = { quote: string; state: Level; mandatory: boolean };
export type Built<D extends Doc> = { document: D; why: Why[]; unknowns: Unknown[]; limits: string[] };

export type Target = { job: Job; concepts: Map<string, string> /* concept key -> first requirement quote */ };
export function targetOf(job: Job | undefined): Target | undefined {
  if (!job) return undefined;
  const concepts = new Map<string, string>();
  for (const r of job.requirements) for (const k of conceptKeysIn(r.quote)) if (!concepts.has(k)) concepts.set(k, r.quote);
  return { job, concepts };
}

export const factText = (f: Fact) => f.text + '\n' + f.quote;
const confirmed = (state: CvState, id: string) => state.facts.find((f) => f.id === id && f.mode === 'fact');

/** Skills the owner confirmed as connections for this job, from still-valid decisions only. */
export function connectionSkills(state: CvState, jobId: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!state.connectionState || !state.connections) return out;
  for (const c of trustedConnections(state.connections, state.connectionState)) {
    if (c.target.kind === 'job' && c.target.jobId === jobId)
      for (const e of c.evidence) out.set(e.factId, c.skillKey);
  }
  return out;
}

export type Scored = { fact: Fact; score: number; reason: Why['reason']; quote: string | null; label: string | null };
export function scoreFacts(state: CvState, ids: string[], target: Target | undefined, linked: Map<string, string>): Scored[] {
  return ids.flatMap((id): Scored[] => {
    const fact = confirmed(state, id);
    if (!fact) return [];
    if (!target) return [{ fact, score: 0, reason: 'order' as const, quote: null, label: null }];
    const hit = conceptKeysIn(factText(fact)).find((k) => target.concepts.has(k));
    if (hit) return [{ fact, score: 2, reason: 'requirement' as const, quote: target.concepts.get(hit)!, label: conceptLabel(hit) ?? hit }];
    const key = linked.get(id);
    if (key) return [{ fact, score: 1, reason: 'connection' as const, quote: null, label: conceptLabel(key) ?? key }];
    return [{ fact, score: 0, reason: 'order' as const, quote: null, label: null }];
  });
}

export const factLine = (id: string, f: Fact): Line => ({ id, text: f.text, origin: 'fact', factIds: [f.id], verified: true });
const tplLine = (id: string, key: TemplateKey, lang: Lang, ctx = {}): Line => ({
  id, text: templateText(key, lang, ctx), origin: 'template', template: key, factIds: [], verified: true,
});

export function mandatoryUnknowns(state: CvState, job: Job | undefined): Unknown[] {
  if (!job) return [];
  const a = assess(job, state.facts, state.profileKey, state.profileRevision);
  return [
    ...a.mandatory.filter((i) => i.state !== 'met').map((i) => ({ quote: i.quote, state: i.state, mandatory: true })),
  ];
}

export const LIMITS = [
  '문장은 내가 쓴 경력 기록을 그대로 사용합니다. 번역하거나 다듬지 않으므로 독일어·영어 문서는 직접 손봐야 합니다.',
  '요건과 단어가 겹친다고 해서 역량이 확인된 것은 아닙니다. 근거 기록이 있는 문장만 사용합니다.',
  '숫자·직함·자격 같은 표현이 근거에 없으면 검토 완료로 표시할 수 없습니다. 기계 검사는 단어 표면만 비교합니다.',
];

export function buildCv(
  state: CvState,
  opts: { language: Lang; job?: Job; applicationId?: string },
): Built<CvDocument> {
  const lang = opts.language;
  const target = targetOf(opts.job);
  const linked = opts.job ? connectionSkills(state, opts.job.id) : new Map<string, string>();
  const why: Why[] = [];
  const header = state.entries.find((e) => e.content.kind === 'header')?.content;
  const sections: CvDocument['sections'] = [];

  const objective = state.facts.find((f) => f.mode === 'fact' && f.kind === 'objective');
  sections.push({
    kind: 'summary',
    heading: HEADINGS[lang].summary,
    items: [{
      id: 'summary', entryId: null, title: '', org: '', period: '', detail: '',
      lines: [objective ? factLine('summary-1', objective) : tplLine('summary-1', 'summary', lang)],
    }],
  });

  for (const kind of sectionOrder.slice(1)) {
    const entries = state.entries.filter((e) => sectionOf[e.content.kind] === kind);
    if (!entries.length) continue;
    const scored = entries.map((e) => ({ e, facts: scoreFacts(state, e.factIds, target, linked) }));
    const best = (x: (typeof scored)[number]) => Math.max(0, ...x.facts.map((s) => s.score));
    scored.sort((a, b) =>
      target && (kind === 'experience' || kind === 'projects' || kind === 'skills')
        ? best(b) - best(a) || sortKey(b.e) - sortKey(a.e)
        : sortKey(b.e) - sortKey(a.e),
    );
    sections.push({
      kind,
      heading: HEADINGS[lang][kind],
      items: scored.map(({ e, facts }) => {
        let shown = [...facts].sort((a, b) => b.score - a.score);
        // Tailored: drop evidence with no tie to the job, but never leave an entry without any.
        if (target) {
          const kept = shown.filter((s) => s.score > 0);
          shown = kept.length ? kept : shown.slice(0, 1);
        }
        shown = shown.slice(0, MAX_BULLETS);
        const lines = shown.map((s, i) => {
          const id = `${e.id}-${i + 1}`;
          why.push({
            lineId: id, reason: s.reason, quote: s.quote, jobId: opts.job?.id ?? null, skillLabel: s.label, factIds: [s.fact.id],
          });
          return factLine(id, s.fact);
        });
        return { id: e.id, entryId: e.id, ...derive(e, lang), lines };
      }),
    });
  }

  const document: CvDocument = {
    version: DOCUMENT_VERSION,
    type: 'cv',
    language: lang,
    variant: opts.job ? 'tailored' : 'generic',
    applicationId: opts.job ? (opts.applicationId ?? null) : null,
    jobId: opts.job?.id ?? null,
    header: header && header.kind === 'header'
      ? { name: header.name, location: header.location, email: header.email, phone: header.phone, links: header.links }
      : null,
    sections,
  };
  return { document, why, unknowns: mandatoryUnknowns(state, opts.job), limits: LIMITS };
}

export function buildLetter(
  state: CvState,
  opts: { language: Lang; job: Job; applicationId: string },
): Built<LetterDocument> {
  const lang = opts.language;
  const { job } = opts;
  const target = targetOf(job)!;
  const linked = connectionSkills(state, job.id);
  const header = state.entries.find((e) => e.content.kind === 'header')?.content;
  const name = header && header.kind === 'header' ? header.name : '';
  const ctx = { company: job.company, role: job.title, name };
  const why: Why[] = [];

  // Evidence for the letter: the same confirmed facts, ranked by tie to this job. Only facts with a
  // tie are used; a letter with none says so with a visible placeholder instead of padding.
  const pool = [...new Set(state.entries.filter((e) => e.content.kind === 'employment' || e.content.kind === 'project').flatMap((e) => e.factIds))];
  const picked = scoreFacts(state, pool, target, linked).filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  const evidence = picked.map((s, i) => {
    const id = `letter-fact-${i + 1}`;
    why.push({ lineId: id, reason: s.reason, quote: s.quote, jobId: job.id, skillLabel: s.label, factIds: [s.fact.id] });
    return factLine(id, s.fact);
  });
  const why2 = state.facts.find((f) => f.mode === 'fact' && (f.kind === 'transition' || f.kind === 'objective'));
  const document: LetterDocument = {
    version: DOCUMENT_VERSION,
    type: 'letter',
    language: lang,
    variant: 'tailored',
    applicationId: opts.applicationId,
    jobId: job.id,
    recipient: { company: job.company, role: job.title },
    sender: header && header.kind === 'header' ? { name: header.name, location: header.location } : null,
    greeting: tplLine('greeting', 'greeting', lang),
    paragraphs: [
      { id: 'p-opening', lines: [tplLine('opening', 'opening', lang, ctx)] },
      {
        id: 'p-evidence',
        lines: evidence.length
          ? [tplLine('evidence-lead', 'evidence_lead', lang), ...evidence]
          : [tplLine('evidence-none', 'evidence_none', lang)],
      },
      { id: 'p-motivation', lines: [why2 ? factLine('motivation-fact', why2) : tplLine('motivation', 'motivation', lang)] },
      { id: 'p-closing', lines: [tplLine('closing', 'closing', lang)] },
    ],
    farewell: tplLine('farewell', 'farewell', lang),
    signature: tplLine('signature', 'name', lang, ctx),
  };
  return { document, why, unknowns: mandatoryUnknowns(state, job), limits: LIMITS };
}

// ---------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------

export type DocRejection =
  | 'INVALID_SHAPE'
  | 'HEADING_CHANGED'
  | 'UNKNOWN_ENTRY'
  | 'ENTRY_FIELD_CHANGED'
  | 'FOREIGN_FACT'
  | 'UNCONFIRMED_FACT'
  | 'FACT_TEXT_CHANGED'
  | 'TEMPLATE_CHANGED'
  | 'UNKNOWN_JOB'
  | 'RECIPIENT_CHANGED'
  | 'HEADER_CHANGED'
  | 'INSTRUCTION_LIKE'
  | 'DUPLICATE_ID';

export const lines = (d: Doc): Line[] =>
  d.type === 'cv'
    ? d.sections.flatMap((s) => s.items.flatMap((i) => i.lines))
    : [d.greeting, ...d.paragraphs.flatMap((p) => p.lines), d.farewell, d.signature];

const PLACEHOLDER = /\[[^\]\n]{1,160}\]/g;
export const placeholdersIn = (text: string) => text.match(PLACEHOLDER) ?? [];

/**
 * Hard validity against the owner's CURRENT records. It proves that structured fields equal the
 * master record, that fact-origin lines equal a confirmed fact, and that template lines are the
 * fixed wording. It does not prove that an owner's own wording is true; see `reviewReadiness`.
 */
export function checkDocument(raw: unknown, state: CvState): { ok: true; document: Doc } | { ok: false; code: DocRejection } {
  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const d = parsed.data;
  const no = (code: DocRejection) => ({ ok: false as const, code });
  const ids = lines(d).map((l) => l.id);
  if (new Set(ids).size !== ids.length) return no('DUPLICATE_ID');
  const job = d.jobId ? state.jobs.find((j) => j.id === d.jobId) : undefined;
  if (d.jobId && !job) return no('UNKNOWN_JOB');
  const header = state.entries.find((e) => e.content.kind === 'header')?.content;
  const ctx = { company: job?.company, role: job?.title, name: header && header.kind === 'header' ? header.name : '' };

  for (const l of lines(d)) {
    if (hasInstructionLike(l.text)) return no('INSTRUCTION_LIKE');
    if (l.origin === 'fact') {
      if (l.factIds.length !== 1) return no('FACT_TEXT_CHANGED');
      const f = state.facts.find((x) => x.id === l.factIds[0]);
      if (!f) return no('FOREIGN_FACT');
      if (f.mode !== 'fact') return no('UNCONFIRMED_FACT');
      if (f.text !== l.text) return no('FACT_TEXT_CHANGED');
    } else {
      for (const id of l.factIds) {
        const f = state.facts.find((x) => x.id === id);
        if (!f) return no('FOREIGN_FACT');
        if (f.mode !== 'fact') return no('UNCONFIRMED_FACT');
      }
      if (l.origin === 'template' && (!l.template || l.text !== templateText(l.template, d.language, ctx)))
        return no('TEMPLATE_CHANGED');
    }
  }

  if (d.type === 'cv') {
    const wantHeader = header && header.kind === 'header'
      ? { name: header.name, location: header.location, email: header.email, phone: header.phone, links: header.links }
      : null;
    if (JSON.stringify(d.header) !== JSON.stringify(wantHeader)) return no('HEADER_CHANGED');
    for (const s of d.sections) {
      if (s.heading !== HEADINGS[d.language][s.kind]) return no('HEADING_CHANGED');
      for (const it of s.items) {
        if (it.entryId === null) {
          if (s.kind !== 'summary' || it.title || it.org || it.period || it.detail) return no('UNKNOWN_ENTRY');
          continue;
        }
        const entry = state.entries.find((e) => e.id === it.entryId);
        if (!entry || sectionOf[entry.content.kind] !== s.kind) return no('UNKNOWN_ENTRY');
        const want = derive(entry, d.language);
        if (it.title !== want.title || it.org !== want.org || it.period !== want.period || it.detail !== want.detail)
          return no('ENTRY_FIELD_CHANGED');
      }
    }
  } else {
    if (!job || d.recipient.company !== job.company || d.recipient.role !== job.title) return no('RECIPIENT_CHANGED');
    const wantSender = header && header.kind === 'header' ? { name: header.name, location: header.location } : null;
    if (JSON.stringify(d.sender) !== JSON.stringify(wantSender)) return no('HEADER_CHANGED');
  }
  return { ok: true, document: d };
}

export type Readiness = {
  /** True when the owner may mark the document reviewed. */
  ready: boolean;
  unverified: string[];
  unsupported: Array<{ lineId: string; claims: string[] }>;
  /** Not blockers: shown, and a clean export needs an intentional decision. */
  placeholders: string[];
  foreignLanguage: string[];
};

const HANGUL = /[가-힣]/u;

/** Sources an owner's own wording may rely on: the facts the document cites and its master fields. */
function sourcesOf(d: Doc, state: CvState): string {
  const factIds = new Set(lines(d).flatMap((l) => l.factIds));
  const parts: string[] = [];
  for (const id of factIds) {
    const f = state.facts.find((x) => x.id === id);
    if (f) parts.push(factText(f));
  }
  if (d.type === 'cv') {
    for (const s of d.sections) for (const it of s.items) parts.push(it.title, it.org, it.period, it.detail);
    if (d.header) parts.push(d.header.name, d.header.location);
  } else {
    parts.push(d.recipient.company, d.recipient.role);
    if (d.sender) parts.push(d.sender.name, d.sender.location);
  }
  return parts.join('\n');
}

export function reviewReadiness(d: Doc, state: CvState): Readiness {
  const sources = sourcesOf(d, state);
  const unverified: string[] = [];
  const unsupported: Readiness['unsupported'] = [];
  const placeholders: string[] = [];
  const foreignLanguage: string[] = [];
  const structured = d.type === 'cv' ? d.sections.flatMap((s) => s.items.flatMap((i) => [i.title, i.org, i.period, i.detail])) : [];
  for (const t of structured) placeholders.push(...placeholdersIn(t));
  for (const l of lines(d)) {
    placeholders.push(...placeholdersIn(l.text));
    if (l.origin === 'owner_edit') {
      if (!l.verified) unverified.push(l.id);
      const claims = unsupportedClaims(l.text, sources);
      if (claims.length) unsupported.push({ lineId: l.id, claims });
    }
    if (l.origin !== 'template' && HANGUL.test(l.text)) foreignLanguage.push(l.id);
  }
  return {
    ready: unverified.length === 0 && unsupported.length === 0,
    unverified,
    unsupported,
    placeholders,
    foreignLanguage,
  };
}

// ---------------------------------------------------------------------------------------
// Versions: basis pins and staleness
// ---------------------------------------------------------------------------------------

export type Basis = {
  profileKey: string;
  profileRevision: number;
  entries: Array<{ id: string; updatedRevision: number }>;
  job: { id: string; reviewRevision: number } | null;
};

export function basisOf(d: Doc, state: CvState): Basis {
  const used = d.type === 'cv'
    ? [...new Set(d.sections.flatMap((s) => s.items.flatMap((i) => (i.entryId ? [i.entryId] : []))))]
    : [];
  const header = state.entries.find((e) => e.content.kind === 'header');
  const ids = header ? [...new Set([...used, header.id])] : used;
  const job = d.jobId ? state.jobs.find((j) => j.id === d.jobId) : undefined;
  return {
    profileKey: state.profileKey,
    profileRevision: state.profileRevision,
    entries: ids
      .map((id) => ({ id, updatedRevision: state.entries.find((e) => e.id === id)?.updatedRevision ?? 0 }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
    job: job ? { id: job.id, reviewRevision: job.reviewRevision ?? 0 } : null,
  };
}

export type VersionState = { state: 'current' } | { state: 'stale' | 'invalid'; reasons: string[] };
/** Computed on read from the owner's current records. Stored text is never rewritten. */
export function versionState(d: Doc, pinned: Basis, state: CvState): VersionState {
  const now = basisOf(d, state);
  const changed: string[] = [];
  if (now.profileKey !== pinned.profileKey || now.profileRevision !== pinned.profileRevision) changed.push('PROFILE_CHANGED');
  if (JSON.stringify(now.entries) !== JSON.stringify(pinned.entries)) changed.push('MASTER_CHANGED');
  if (JSON.stringify(now.job) !== JSON.stringify(pinned.job)) changed.push('JOB_REVIEW_CHANGED');
  const check = checkDocument(d, state);
  // A record the version was made from changed: it is stale (its text is kept), and the structural
  // reason is added when the document also no longer matches. Only a mismatch with no change in the
  // owner's records is invalid, because nothing explains it.
  if (changed.length) return { state: 'stale', reasons: check.ok ? changed : [...changed, check.code] };
  if (!check.ok) return { state: 'invalid', reasons: [check.code] };
  return { state: 'current' };
}

export const storedVersion = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid().nullable(),
  language: z.enum(languages),
  documentType: z.enum(['cv', 'letter']),
  variant: z.enum(variants),
  seq: z.int().positive(),
  reviewStatus: z.enum(['draft', 'reviewed']),
  document: documentSchema,
  basis: z.unknown(),
  createdRevision: z.int().positive(),
  createdAt: z.string(),
  state: z.enum(['current', 'stale', 'invalid']),
  reasons: z.array(z.string()),
});
export type StoredVersion = z.infer<typeof storedVersion>;

// ---------------------------------------------------------------------------------------
// Clean export: reviewed text only, no provenance
// ---------------------------------------------------------------------------------------

export type ExportBlock = { ok: true } | { ok: false; reasons: string[] };
/**
 * A clean export needs a reviewed version that is still current. Placeholders and text in another
 * language do not forbid it, but the caller must show them and get an intentional decision.
 */
export function exportable(v: StoredVersion): ExportBlock {
  const reasons: string[] = [];
  if (v.reviewStatus !== 'reviewed') reasons.push('NOT_REVIEWED');
  if (v.state !== 'current') reasons.push('NOT_CURRENT');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

/** Plain text of a document in reading order: no ids, no provenance, no markup. */
export function plainText(d: Doc): string {
  if (d.type === 'letter') {
    return [
      d.sender ? [d.sender.name, d.sender.location].filter(Boolean).join('\n') : '',
      `${d.recipient.company}`,
      d.greeting.text,
      ...d.paragraphs.map((p) => p.lines.map((l) => l.text).join(' ')),
      d.farewell.text,
      d.signature.text,
    ].filter(Boolean).join('\n\n');
  }
  const head = d.header ? [d.header.name, [d.header.location, d.header.email, d.header.phone, ...d.header.links].filter(Boolean).join(' · ')].filter(Boolean).join('\n') : '';
  const body = d.sections.map((s) =>
    [s.heading, ...s.items.map((i) => [[i.title, i.org].filter(Boolean).join(', '), [i.period, i.detail].filter(Boolean).join(' · '), ...i.lines.map((l) => `- ${l.text}`)].filter(Boolean).join('\n'))].join('\n'),
  );
  return [head, ...body].filter(Boolean).join('\n\n');
}

/** Why each cited line is shown, recomputed from the stored document and the owner's current records. */
export function explain(d: Doc, state: CvState): Why[] {
  const job = d.jobId ? state.jobs.find((j) => j.id === d.jobId) : undefined;
  if (!job) return [];
  const target = targetOf(job);
  const linked = connectionSkills(state, job.id);
  return lines(d)
    .filter((l) => l.factIds.length > 0)
    .map((l) => {
      const sc = scoreFacts(state, l.factIds, target, linked).sort((a, b) => b.score - a.score)[0];
      return { lineId: l.id, reason: sc?.reason ?? 'order', quote: sc?.quote ?? null, jobId: job.id, skillLabel: sc?.label ?? null, factIds: l.factIds };
    });
}
export const unknownsFor = (state: CvState, job: Job | undefined) => mandatoryUnknowns(state, job);

/** The records a document is built and checked against, taken from the owner's journal. */
export function cvStateOf(j: {
  facts: Fact[];
  jobs: Job[];
  masterEntries: MasterEntry[];
  profileKey: string;
  profileRevision: number;
  identityReviews: ConnectionState['identityReviews'];
  marketFamilies: ConnectionState['marketFamilies'];
  connectionReviews: StoredConnection[];
}): CvState {
  return {
    facts: j.facts,
    jobs: j.jobs,
    entries: j.masterEntries,
    profileKey: j.profileKey,
    profileRevision: j.profileRevision,
    connectionState: {
      facts: j.facts, jobs: j.jobs, identityReviews: j.identityReviews, marketFamilies: j.marketFamilies,
      profileKey: j.profileKey, profileRevision: j.profileRevision,
    },
    connections: j.connectionReviews,
  };
}
