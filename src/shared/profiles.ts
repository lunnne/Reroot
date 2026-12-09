import { z } from 'zod';
import {
  HEADINGS,
  buildCv,
  checkDocument,
  cvDocument,
  derive,
  factLine,
  factText,
  languages,
  line,
  placeholdersIn,
  type CvState,
  type Lang,
} from './cv';
import { trustedConnections } from './connections';
import { aspirationKinds, hasContact, hasInstructionLike, unsupportedClaims } from './identity';
import { conceptKeysIn, conceptLabel } from './market';
import { allTemplateKeys, materialText } from './materials';
import { reviewProposedParagraphs } from './materials-proposal';

/**
 * S6.2: general or target-family LinkedIn and Xing profile drafts and private portfolio case
 * studies. Deterministic and offline: no model, no platform integration, no scraping, no login, no
 * publication. Titles, employers, institutions and dates are the master record's exact values.
 * Experience lines are confirmed facts verbatim or the owner's own (unverified) edits. Aspirations
 * live in their own list and are never experience. Owner-reviewed connections appear only as
 * hypotheses with their evidence. Headline, about text, situation, task, action, result, tools,
 * deliverable and the optional link are the owner's own words: missing ones are visible [placeholders].
 * Nothing claims a qualification, seniority, metric or result that no confirmed fact states.
 */
export const PROFILE_VERSION = 'profile-v1' as const;
export const profileKinds = ['linkedin_profile', 'xing_profile', 'portfolio_case'] as const;
export type ProfileKind = (typeof profileKinds)[number];
export const MAX_PROFILE_VERSIONS = 50;
const ASPIRATION = aspirationKinds as readonly string[];

// ---------------------------------------------------------------------------------------
// Fixed wording
// ---------------------------------------------------------------------------------------

export const profileTemplateKeys = ['p_headline', 'p_about', 'c_situation', 'c_task', 'c_action', 'c_result', 'c_tools', 'c_deliverable'] as const;
export type ProfileTemplateKey = (typeof profileTemplateKeys)[number];
const P = {
  de: {
    headline: '[Headline: kurze Berufsbezeichnung in eigenen Worten; nur belegte Titel verwenden]',
    about: '[Über mich: 2–3 Sätze in eigenen Worten ergänzen, gestützt auf bestätigte Erfahrung]',
    situation: '[Ausgangslage: in eigenen Worten ergänzen]',
    task: '[Aufgabe: in eigenen Worten ergänzen]',
    action: '[Vorgehen: was ich selbst getan habe, in eigenen Worten ergänzen]',
    result: '[Ergebnis: nur belegte Ergebnisse ergänzen; keine Zahlen erfinden]',
    tools: '[Werkzeuge: nur tatsächlich genutzte nennen]',
    deliverable: '[Ergebnisdokument: was liegt konkret vor?]',
    goals: 'Berufliche Ziele (noch keine Erfahrung)',
  },
  en: {
    headline: '[Headline: a short job title in your own words; use only titles you can support]',
    about: '[About: add 2–3 sentences in your own words, based on confirmed experience]',
    situation: '[Situation: add in your own words]',
    task: '[Task: add in your own words]',
    action: '[Action: what you did yourself, in your own words]',
    result: '[Result: add only results you can support; do not invent numbers]',
    tools: '[Tools: name only those you actually used]',
    deliverable: '[Deliverable: what exists concretely?]',
    goals: 'Professional goals (not experience yet)',
  },
} as const;
export const GOALS_HEADING = { de: P.de.goals, en: P.en.goals } as const;
export const allProfileTemplates = [...allTemplateKeys, ...profileTemplateKeys] as const;
export type ProfileTemplate = (typeof allProfileTemplates)[number];
export function profileText(key: ProfileTemplate, lang: Lang): string {
  switch (key) {
    case 'p_headline': return P[lang].headline;
    case 'p_about': return P[lang].about;
    case 'c_situation': return P[lang].situation;
    case 'c_task': return P[lang].task;
    case 'c_action': return P[lang].action;
    case 'c_result': return P[lang].result;
    case 'c_tools': return P[lang].tools;
    case 'c_deliverable': return P[lang].deliverable;
    default: return materialText(key, lang);
  }
}

// ---------------------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------------------

export const pLine = line.extend({ template: z.enum(allProfileTemplates).optional() });
export type PLine = z.infer<typeof pLine>;
const target = z.strictObject({ familyId: z.uuid().nullable() });
const hypothesis = z.strictObject({ skillKey: z.string().min(1).max(60), label: z.string().max(120), factIds: z.array(z.uuid()).min(1).max(4) });

export const profileDocument = z.strictObject({
  version: z.literal(PROFILE_VERSION),
  type: z.enum(['linkedin_profile', 'xing_profile']),
  language: z.enum(languages),
  target,
  header: z.strictObject({ name: z.string(), location: z.string() }).nullable(),
  headline: pLine,
  about: z.array(pLine).min(1).max(6),
  sections: cvDocument.shape.sections,
  /** What the owner wants to become. Never mixed into experience, never a claim. */
  aspirations: z.array(pLine).max(4),
  /** Owner-reviewed connections, shown as hypotheses only and left out of the clean export. */
  hypotheses: z.array(hypothesis).max(8),
});
export type ProfileDocument = z.infer<typeof profileDocument>;

export const caseDocument = z.strictObject({
  version: z.literal(PROFILE_VERSION),
  type: z.literal('portfolio_case'),
  language: z.enum(languages),
  target,
  /** Exactly one: a master project or employment entry, or a confirmed project or achievement fact. */
  subject: z.strictObject({ entryId: z.uuid().nullable(), factId: z.uuid().nullable() }),
  title: z.string().max(200),
  situation: z.array(pLine).min(1).max(4),
  task: z.array(pLine).min(1).max(4),
  action: z.array(pLine).min(1).max(4),
  result: z.array(pLine).min(1).max(4),
  tools: z.array(pLine).min(1).max(4),
  deliverable: pLine,
  /** Confirmed facts of the subject, verbatim: the private evidence behind the case. */
  evidence: z.array(pLine).max(8),
  /** An https link the owner typed, or empty. Never fetched, never checked for public access. */
  link: z.string().max(300),
});
export type CaseDocument = z.infer<typeof caseDocument>;
export const profileSchema = z.discriminatedUnion('type', [profileDocument, caseDocument]);
export type ProfileDoc = z.infer<typeof profileSchema>;

const tpl = (id: string, key: ProfileTemplate, lang: Lang): PLine => ({
  id, text: profileText(key, lang), origin: 'template', template: key, factIds: [], verified: true,
});

export const caseSections = ['situation', 'task', 'action', 'result', 'tools'] as const;
export const profileLines = (d: ProfileDoc): PLine[] =>
  d.type === 'portfolio_case'
    ? [...d.situation, ...d.task, ...d.action, ...d.result, ...d.tools, d.deliverable, ...d.evidence]
    : [d.headline, ...d.about, ...d.aspirations, ...d.sections.flatMap((s) => s.items.flatMap((i) => i.lines))];

// ---------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------

export type RelatedWhy = { subject: string; reason: 'concept' | 'none'; labels: string[] };
const familyOf = (s: CvState, id: string | null) => (id ? s.connectionState?.marketFamilies.find((f) => f.id === id) : undefined);
const ties = (s: CvState, factIds: string[], conceptKeys: string[]) =>
  [...new Set(factIds.flatMap((id) => {
    const f = s.facts.find((x) => x.id === id && x.mode === 'fact');
    return f ? conceptKeysIn(factText(f)).filter((k) => conceptKeys.includes(k)) : [];
  }))];

export function buildProfile(
  state: CvState,
  opts: { language: Lang; platform: 'linkedin_profile' | 'xing_profile'; familyId?: string | null },
): { document: ProfileDocument; why: RelatedWhy[]; limits: string[] } {
  const lang = opts.language;
  const family = familyOf(state, opts.familyId ?? null);
  const base = buildCv(state, { language: lang }).document;
  let sections = base.sections.filter((s) => s.kind !== 'summary');
  const why: RelatedWhy[] = [];
  if (family)
    sections = sections.map((s) => {
      if (s.kind !== 'experience' && s.kind !== 'projects') return s;
      const scored = s.items.map((i) => ({ i, k: ties(state, i.lines.flatMap((l) => l.factIds), family.conceptKeys) }));
      for (const x of scored) why.push({ subject: `${x.i.title}${x.i.org ? ', ' + x.i.org : ''}`, reason: x.k.length ? 'concept' : 'none', labels: x.k.map((k) => conceptLabel(k) ?? k) });
      return { ...s, items: [...scored].sort((a, b) => b.k.length - a.k.length).map((x) => x.i) };
    });
  // Aspirations are quoted verbatim and kept apart; no aspiration fact may sit among experience lines.
  const aspirations = state.facts.filter((f) => f.mode === 'fact' && ASPIRATION.includes(f.kind)).slice(0, 4).map((f) => factLine('asp-' + f.id.slice(0, 8), f) as PLine);
  sections = sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, lines: i.lines.filter((l) => l.factIds.every((id) => !ASPIRATION.includes(state.facts.find((f) => f.id === id)?.kind ?? ''))) })) }));
  const trusted = state.connectionState && state.connections ? trustedConnections(state.connections, state.connectionState) : [];
  const hypotheses = family
    ? trusted
        .filter((c) => c.roleFamilyId === family.id)
        .slice(0, 8)
        .map((c) => ({ skillKey: c.skillKey, label: conceptLabel(c.skillKey) ?? c.skillKey, factIds: c.evidence.map((e) => e.factId).slice(0, 4) }))
        .filter((h) => h.factIds.length > 0)
    : [];
  const h = state.entries.find((e) => e.content.kind === 'header')?.content;
  const document: ProfileDocument = {
    version: PROFILE_VERSION,
    type: opts.platform,
    language: lang,
    target: { familyId: family?.id ?? null },
    header: h && h.kind === 'header' ? { name: h.name, location: h.location } : null,
    headline: tpl('headline', 'p_headline', lang),
    about: [tpl('about', 'p_about', lang)],
    sections,
    aspirations,
    hypotheses,
  };
  return {
    document,
    why,
    limits: [
      '제목·소속·기간은 마스터 기록 그대로이고, 문장은 내가 확정한 경력 기록 그대로이거나 내가 직접 쓴 문장입니다. 번역하거나 다듬지 않습니다.',
      '목표(아직 경험이 아닌 것)는 경험과 분리해 따로 표시합니다. 연결 가설은 가설일 뿐 역량의 주장이 아닙니다.',
      '플랫폼별 글자 수·항목 제한은 확인하지 않았습니다. 붙여 넣기 전에 해당 플랫폼에서 직접 확인해 주세요.',
    ],
  };
}

export type CaseSubject = { entryId: string } | { factId: string };
export function caseSubjects(state: CvState): Array<{ key: string; subject: CaseSubject; label: string }> {
  const fromEntries = state.entries
    .filter((e) => e.content.kind === 'project' || e.content.kind === 'employment')
    .map((e) => ({ key: 'e-' + e.id, subject: { entryId: e.id }, label: derive(e, 'de').title }));
  const used = new Set(state.entries.flatMap((e) => e.factIds));
  const fromFacts = state.facts
    .filter((f) => f.mode === 'fact' && (f.kind === 'project' || f.kind === 'achievement') && !used.has(f.id))
    .map((f) => ({ key: 'f-' + f.id, subject: { factId: f.id }, label: f.text.slice(0, 60) }));
  return [...fromEntries, ...fromFacts];
}
const subjectFactIds = (state: CvState, s: { entryId: string | null; factId: string | null }) =>
  s.entryId ? (state.entries.find((e) => e.id === s.entryId)?.factIds ?? []) : s.factId ? [s.factId] : [];

export function buildCase(
  state: CvState,
  opts: { language: Lang; subject: CaseSubject; familyId?: string | null },
): { document: CaseDocument; why: RelatedWhy[]; limits: string[] } {
  const lang = opts.language;
  const entryId = 'entryId' in opts.subject ? opts.subject.entryId : null;
  const factId = 'factId' in opts.subject ? opts.subject.factId : null;
  const entry = entryId ? state.entries.find((e) => e.id === entryId) : undefined;
  const ids = subjectFactIds(state, { entryId, factId });
  const family = familyOf(state, opts.familyId ?? null);
  const evidence = ids.flatMap((id, i) => {
    const f = state.facts.find((x) => x.id === id && x.mode === 'fact');
    return f ? [{ ...factLine(`ev-${i + 1}`, f) }] : [];
  }).slice(0, 8);
  const labels = family ? ties(state, ids, family.conceptKeys).map((k) => conceptLabel(k) ?? k) : [];
  const title = entry ? derive(entry, lang).title : '';
  const document: CaseDocument = {
    version: PROFILE_VERSION,
    type: 'portfolio_case',
    language: lang,
    target: { familyId: family?.id ?? null },
    subject: { entryId, factId },
    title,
    situation: [tpl('situation', 'c_situation', lang)],
    task: [tpl('task', 'c_task', lang)],
    action: [tpl('action', 'c_action', lang)],
    result: [tpl('result', 'c_result', lang)],
    tools: [tpl('tools', 'c_tools', lang)],
    deliverable: tpl('deliverable', 'c_deliverable', lang),
    evidence,
    link: '',
  };
  return {
    document,
    why: [{ subject: title || evidence[0]?.text.slice(0, 60) || '', reason: labels.length ? 'concept' : 'none', labels }],
    limits: [
      '상황·과제·행동·결과·도구·산출물은 내가 직접 쓰는 내용이며, 비어 있으면 [대괄호]로 남습니다. 결과나 숫자를 만들어 내지 않습니다.',
      '관련성은 단어(개념) 겹침으로만 계산하며 자격이나 역량을 증명하지 않습니다.',
      '고용주의 기밀 정보와 개인 식별 정보(이름·연락처 등)가 들어가지 않았는지 직접 확인해 주세요. 이 화면은 아무것도 업로드하거나 게시하지 않습니다.',
    ],
  };
}

// ---------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------

export type ProfileRejection =
  | 'INVALID_SHAPE' | 'HEADER_CHANGED' | 'UNKNOWN_FAMILY' | 'SECTION_INVALID' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT'
  | 'FACT_TEXT_CHANGED' | 'TEMPLATE_CHANGED' | 'INSTRUCTION_LIKE' | 'DUPLICATE_ID' | 'ASPIRATION_AS_EXPERIENCE'
  | 'NOT_ASPIRATION' | 'HYPOTHESIS_INVALID' | 'SUBJECT_INVALID' | 'TITLE_CHANGED' | 'EVIDENCE_INVALID' | 'LINK_INVALID';

const HTTPS = /^https:\/\/[^\s/@]+(\/\S*)?$/;
export const validLink = (v: string) => v === '' || (v.length <= 300 && HTTPS.test(v) && !/[<>"']/.test(v));

export function checkProfile(raw: unknown, state: CvState): { ok: true; document: ProfileDoc } | { ok: false; code: ProfileRejection } {
  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const d = parsed.data;
  const no = (code: ProfileRejection) => ({ ok: false as const, code });
  const ls = profileLines(d);
  if (new Set(ls.map((l) => l.id)).size !== ls.length) return no('DUPLICATE_ID');
  if (d.target.familyId && !familyOf(state, d.target.familyId)) return no('UNKNOWN_FAMILY');
  const asp = new Set(d.type === 'portfolio_case' ? [] : d.aspirations.map((l) => l.id));
  for (const l of ls) {
    if (hasInstructionLike(l.text)) return no('INSTRUCTION_LIKE');
    for (const id of l.factIds) {
      const f = state.facts.find((x) => x.id === id);
      if (!f) return no('FOREIGN_FACT');
      if (f.mode !== 'fact') return no('UNCONFIRMED_FACT');
      if (l.origin === 'fact') {
        if (l.factIds.length !== 1 || f.text !== l.text) return no('FACT_TEXT_CHANGED');
        if (asp.has(l.id) !== ASPIRATION.includes(f.kind)) return no(asp.has(l.id) ? 'NOT_ASPIRATION' : 'ASPIRATION_AS_EXPERIENCE');
      }
    }
    if (l.origin === 'fact' && l.factIds.length !== 1) return no('FACT_TEXT_CHANGED');
    if (l.origin === 'template' && (!l.template || l.text !== profileText(l.template, d.language))) return no('TEMPLATE_CHANGED');
  }
  const h = state.entries.find((e) => e.content.kind === 'header')?.content;
  if (d.type === 'portfolio_case') {
    if (!validLink(d.link)) return no('LINK_INVALID');
    if ((d.subject.entryId === null) === (d.subject.factId === null)) return no('SUBJECT_INVALID');
    const entry = d.subject.entryId ? state.entries.find((e) => e.id === d.subject.entryId) : undefined;
    const fact = d.subject.factId ? state.facts.find((f) => f.id === d.subject.factId) : undefined;
    if (d.subject.entryId && (!entry || (entry.content.kind !== 'project' && entry.content.kind !== 'employment'))) return no('SUBJECT_INVALID');
    if (d.subject.factId && (!fact || fact.mode !== 'fact' || (fact.kind !== 'project' && fact.kind !== 'achievement'))) return no('SUBJECT_INVALID');
    if (d.title !== (entry ? derive(entry, d.language).title : '')) return no('TITLE_CHANGED');
    const allowed = new Set(subjectFactIds(state, d.subject));
    if (d.evidence.some((l) => l.origin !== 'fact' || !allowed.has(l.factIds[0]!))) return no('EVIDENCE_INVALID');
    return { ok: true, document: d };
  }
  const wantHeader = h && h.kind === 'header' ? { name: h.name, location: h.location } : null;
  if (JSON.stringify(d.header) !== JSON.stringify(wantHeader)) return no('HEADER_CHANGED');
  // Sections are checked by the CV validator: exact titles, employers, periods and fact lines.
  const pseudo = {
    version: 'document-v1', type: 'cv', language: d.language, variant: 'generic', applicationId: null, jobId: null,
    header: h && h.kind === 'header' ? { name: h.name, location: h.location, email: h.email, phone: h.phone, links: h.links } : null,
    sections: d.sections,
  };
  if (!checkDocument(pseudo, state).ok) return no('SECTION_INVALID');
  const trusted = state.connectionState && state.connections ? trustedConnections(state.connections, state.connectionState) : [];
  for (const hy of d.hypotheses) {
    const c = trusted.find((x) => x.skillKey === hy.skillKey && x.roleFamilyId === d.target.familyId && hy.factIds.every((f) => x.evidence.some((e) => e.factId === f)));
    if (!d.target.familyId || !c) return no('HYPOTHESIS_INVALID');
  }
  return { ok: true, document: d };
}

export type ProfileReadiness = {
  ready: boolean;
  unverified: string[];
  unsupported: Array<{ lineId: string; claims: string[] }>;
  placeholders: string[];
  foreignLanguage: string[];
  /** Personal identifiers in a line the owner wrote: shown as a warning, not a blocker. */
  identifiers: string[];
};
const HANGUL = /[가-힣]/u;
export function profileReadiness(d: ProfileDoc, state: CvState): ProfileReadiness {
  const parts: string[] = [];
  for (const id of new Set(profileLines(d).flatMap((l) => l.factIds))) {
    const f = state.facts.find((x) => x.id === id);
    if (f) parts.push(factText(f));
  }
  if (d.type === 'portfolio_case') parts.push(d.title);
  else {
    if (d.header) parts.push(d.header.name, d.header.location);
    for (const s of d.sections) for (const i of s.items) parts.push(i.title, i.org, i.period, i.detail);
  }
  const sources = parts.join('\n');
  const out: ProfileReadiness = { ready: true, unverified: [], unsupported: [], placeholders: [], foreignLanguage: [], identifiers: [] };
  for (const l of profileLines(d)) {
    out.placeholders.push(...placeholdersIn(l.text));
    if (l.origin === 'owner_edit') {
      if (!l.verified) out.unverified.push(l.id);
      const claims = unsupportedClaims(l.text, sources);
      if (claims.length) out.unsupported.push({ lineId: l.id, claims });
      if (hasContact(l.text)) out.identifiers.push(l.id);
    }
    if (l.origin !== 'template' && HANGUL.test(l.text)) out.foreignLanguage.push(l.id);
  }
  if (d.type === 'portfolio_case' && d.link === '') out.placeholders.push(d.language === 'de' ? '[Link: optional, nur eigener https-Link]' : '[Link: optional, your own https link only]');
  out.ready = out.unverified.length === 0 && out.unsupported.length === 0;
  return out;
}

// ---------------------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------------------

export type ProfileBasis = {
  profileKey: string;
  profileRevision: number;
  header: { id: string; updatedRevision: number } | null;
  entries: Array<{ id: string; updatedRevision: number }>;
  family: { id: string; updatedRevision: number } | null;
};
export function profileBasisOf(d: ProfileDoc, state: CvState): ProfileBasis {
  const h = state.entries.find((e) => e.content.kind === 'header');
  const used = d.type === 'portfolio_case'
    ? (d.subject.entryId ? [d.subject.entryId] : [])
    : [...new Set(d.sections.flatMap((s) => s.items.flatMap((i) => (i.entryId ? [i.entryId] : []))))];
  const fam = familyOf(state, d.target.familyId);
  return {
    profileKey: state.profileKey,
    profileRevision: state.profileRevision,
    header: h ? { id: h.id, updatedRevision: h.updatedRevision } : null,
    entries: used.sort().map((id) => ({ id, updatedRevision: state.entries.find((e) => e.id === id)?.updatedRevision ?? 0 })),
    family: fam ? { id: fam.id, updatedRevision: fam.updatedRevision } : null,
  };
}
export type ProfileVersionState = { state: 'current' } | { state: 'stale' | 'invalid'; reasons: string[] };
export function profileVersionState(d: ProfileDoc, pinned: ProfileBasis, state: CvState): ProfileVersionState {
  const now = profileBasisOf(d, state);
  const changed: string[] = [];
  if (now.profileKey !== pinned.profileKey || now.profileRevision !== pinned.profileRevision) changed.push('PROFILE_CHANGED');
  if (JSON.stringify(now.header) !== JSON.stringify(pinned.header) || JSON.stringify(now.entries) !== JSON.stringify(pinned.entries)) changed.push('MASTER_CHANGED');
  if (JSON.stringify(now.family) !== JSON.stringify(pinned.family)) changed.push('FAMILY_CHANGED');
  const check = checkProfile(d, state);
  if (changed.length) return { state: 'stale', reasons: check.ok ? changed : [...changed, check.code] };
  if (!check.ok) return { state: 'invalid', reasons: [check.code] };
  return { state: 'current' };
}

export const storedProfile = z.strictObject({
  id: z.uuid(),
  scope: z.string(),
  language: z.enum(languages),
  kind: z.enum(profileKinds),
  seq: z.int().positive(),
  reviewStatus: z.enum(['draft', 'reviewed']),
  document: profileSchema,
  basis: z.unknown(),
  createdRevision: z.int().positive(),
  createdAt: z.string(),
  state: z.enum(['current', 'stale', 'invalid']),
  reasons: z.array(z.string()),
});
export type StoredProfile = z.infer<typeof storedProfile>;

/** The scope of a version: the target family, or 'general'; a case adds its subject. */
export const scopeOf = (d: ProfileDoc) =>
  (d.type === 'portfolio_case' ? 'case:' + (d.subject.entryId ?? d.subject.factId) + ':' : '') + (d.target.familyId ?? 'general');

export function profileExportable(v: StoredProfile): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  if (v.reviewStatus !== 'reviewed') reasons.push('NOT_REVIEWED');
  if (v.state !== 'current') reasons.push('NOT_CURRENT');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

/** Plain text in reading order. No provenance, no hypotheses, no ids. */
export function profilePlainText(d: ProfileDoc): string {
  if (d.type === 'portfolio_case') {
    const lab = d.language === 'de'
      ? { s: 'Ausgangslage', t: 'Aufgabe', a: 'Vorgehen', r: 'Ergebnis', w: 'Werkzeuge', d: 'Ergebnisdokument', l: 'Link' }
      : { s: 'Situation', t: 'Task', a: 'Action', r: 'Result', w: 'Tools', d: 'Deliverable', l: 'Link' };
    const join = (ls: PLine[]) => ls.map((l) => l.text).join(' ');
    return [
      d.title,
      `${lab.s}\n${join(d.situation)}`, `${lab.t}\n${join(d.task)}`, `${lab.a}\n${join(d.action)}`, `${lab.r}\n${join(d.result)}`,
      `${lab.w}\n${join(d.tools)}`, `${lab.d}\n${d.deliverable.text}`, d.link ? `${lab.l}\n${d.link}` : '',
    ].filter(Boolean).join('\n\n');
  }
  const head = d.header ? [d.header.name, d.header.location].filter(Boolean).join('\n') : '';
  const sections = d.sections.map((s) =>
    [s.heading, ...s.items.map((i) => [[i.title, i.org].filter(Boolean).join(', '), [i.period, i.detail].filter(Boolean).join(' · '), ...i.lines.map((l) => `- ${l.text}`)].filter(Boolean).join('\n'))].join('\n'),
  );
  const heading = HEADINGS[d.language].summary;
  return [
    head, `Headline\n${d.headline.text}`,
    `${heading}\n${d.about.map((l) => l.text).join(' ')}`,
    ...sections,
    d.aspirations.length ? `${GOALS_HEADING[d.language]}\n${d.aspirations.map((l) => `- ${l.text}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}


/**
 * Semantic drafting of profile or portfolio text by a model: a prepared contract, tested offline and
 * HARD DISABLED (constant, no route, no key, no fetch, no budget call). A proposal can only become
 * unverified owner edits, with the same mechanical rejections as application materials.
 */
export const PROFILE_LIVE_ENABLED = false as boolean;
export const profileProposal = z.strictObject({
  kind: z.enum(profileKinds),
  language: z.enum(languages),
  paragraphs: z
    .array(z.strictObject({ lines: z.array(z.strictObject({ text: z.string().min(1).max(1200), factIds: z.array(z.uuid()).min(1).max(4) })).min(1).max(4) }))
    .min(1)
    .max(6),
});
export function reviewProfileProposal(raw: unknown, facts: import('./journal').Fact[]) {
  const parsed = profileProposal.safeParse(raw);
  if (!parsed.success) return { ok: false as const, code: 'INVALID_SHAPE' as const };
  return reviewProposedParagraphs(parsed.data.paragraphs, facts);
}
export function requestProfileProposal(): { ok: false; code: 'DISABLED' } {
  return { ok: false, code: 'DISABLED' };
}
