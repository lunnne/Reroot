import { z } from 'zod';
import { factText, languages, line, placeholdersIn, type CvState, type Lang } from './cv';
import { aspirationKinds, hasContact, hasInstructionLike, hasSensitive, unsupportedClaims } from './identity';
import { berlinToday, isCalendarDate, type Application } from './applications';
import { reviewProposedParagraphs } from './materials-proposal';
import type { Fact } from './journal';

/**
 * S6.4: follow-up after an application, thank-you after an interview and an optional status
 * inquiry after an interview. Deterministic and offline: no model, no mail connector, no calendar,
 * no notification. Nothing here sends or schedules anything.
 *
 * Rules the validator enforces mechanically:
 * - company, role, application and sender equal the stored records exactly;
 * - "applied on" comes from the application record, or from the owner's own entry, and never from a
 *   planned status. "Interview attended" is only ever the owner's explicit statement: a status of
 *   "interview" means planned or running, not attended. The interview date and a received reply
 *   are the owner's input too (the tracker has no field for them). Unknown stays unknown and the
 *   text keeps a visible [placeholder];
 * - names and e-mail addresses are the owner's input and never inferred;
 * - owner wording is unverified until checked. Personal claims (number, title, credential) may
 *   rest only on the evidence the owner selected, never on the vacancy. What the owner reports
 *   about the conversation is employer context, labelled as such, and is checked for invented
 *   promises, decisions, deadlines and pressure instead;
 * - text never claims that anything is attached or sent.
 */
export const COMM_VERSION = 'communication-v1' as const;
export const communicationTypes = ['application_follow_up', 'interview_thank_you', 'status_inquiry'] as const;
export type CommType = (typeof communicationTypes)[number];
export const MAX_COMM_VERSIONS = 50;
export const MAX_EVIDENCE = 4;
export const INTERVAL_MIN = 3;
export const INTERVAL_MAX = 60;

export const commTemplateKeys = [
  'greeting_generic', 'greeting_named', 'closing_thanks', 'signoff', 'signature',
  'f_subject', 'f_intro_dated', 'f_intro_undated', 'f_interest', 'f_request',
  't_subject', 't_thanks_dated', 't_thanks_undated', 't_highlight', 't_interest',
  's_subject', 's_intro_dated', 's_intro_undated', 's_request',
] as const;
export type CommTemplateKey = (typeof commTemplateKeys)[number];
type Ctx = { company: string; role: string; name: string; contact: string; date: string };

const MONTHS = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
export function formatDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-').map(Number);
  return lang === 'de' ? `${d}. ${MONTHS.de[m! - 1]} ${y}` : `${d} ${MONTHS.en[m! - 1]} ${y}`;
}
const C = {
  de: {
    generic: 'Sehr geehrte Damen und Herren,',
    named: (n: string) => `Guten Tag ${n},`,
    closing: 'Vielen Dank für Ihre Zeit.',
    signoff: 'Mit freundlichen Grüßen',
    signature: (n: string) => n || '[Mein Name: im Master-Datensatz als Kopfzeile ergänzen]',
    fSubject: (r: string) => `Nachfrage zu meiner Bewerbung als ${r}`,
    fDated: (r: string, c: string, d: string) => `ich habe mich am ${d} auf die Stelle „${r}“ bei ${c} beworben und möchte mich höflich nach dem Stand erkundigen.`,
    fUndated: (r: string, c: string) => `ich habe mich auf die Stelle „${r}“ bei ${c} beworben und möchte mich höflich nach dem Stand erkundigen. [Datum meiner Bewerbung: ergänzen, falls bekannt]`,
    fInterest: 'Mein Interesse an der Stelle besteht weiterhin.',
    fRequest: 'Wenn es Ihnen passt, teilen Sie mir gern den aktuellen Stand mit.',
    tSubject: (r: string) => `Danke für das Gespräch zur Stelle ${r}`,
    tDated: (r: string, c: string, d: string) => `vielen Dank für das Gespräch am ${d} zur Stelle „${r}“ bei ${c}.`,
    tUndated: (r: string, c: string) => `vielen Dank für das Gespräch zur Stelle „${r}“ bei ${c}. [Datum des Gesprächs: ergänzen, falls bekannt]`,
    tHighlight: '[Was mir aus dem Gespräch in Erinnerung geblieben ist: in eigenen Worten ergänzen]',
    tInterest: '[Mein Interesse nach dem Gespräch: in eigenen Worten ergänzen]',
    sSubject: (r: string) => `Nachfrage nach unserem Gespräch zur Stelle ${r}`,
    sDated: (r: string, c: string, d: string) => `ich möchte mich nach unserem Gespräch am ${d} zur Stelle „${r}“ bei ${c} höflich nach dem Stand des Verfahrens erkundigen.`,
    sUndated: (r: string, c: string) => `ich möchte mich nach unserem Gespräch zur Stelle „${r}“ bei ${c} höflich nach dem Stand des Verfahrens erkundigen. [Datum des Gesprächs: ergänzen, falls bekannt]`,
    sRequest: 'Wenn es Ihnen passt, teilen Sie mir gern mit, wie es weitergeht.',
  },
  en: {
    generic: 'Dear Sir or Madam,',
    named: (n: string) => `Dear ${n},`,
    closing: 'Thank you for your time.',
    signoff: 'Kind regards',
    signature: (n: string) => n || '[My name: add it as a header entry in the master record]',
    fSubject: (r: string) => `Following up on my application as ${r}`,
    fDated: (r: string, c: string, d: string) => `I applied on ${d} for the position "${r}" at ${c} and would like to politely ask about its status.`,
    fUndated: (r: string, c: string) => `I applied for the position "${r}" at ${c} and would like to politely ask about its status. [Date of my application: add it if known]`,
    fInterest: 'My interest in the position remains.',
    fRequest: 'When convenient, I would appreciate an update.',
    tSubject: (r: string) => `Thank you for the conversation about ${r}`,
    tDated: (r: string, c: string, d: string) => `thank you for the conversation on ${d} about the position "${r}" at ${c}.`,
    tUndated: (r: string, c: string) => `thank you for the conversation about the position "${r}" at ${c}. [Date of the conversation: add it if known]`,
    tHighlight: '[What stayed with me from the conversation: add it in your own words]',
    tInterest: '[My interest after the conversation: add it in your own words]',
    sSubject: (r: string) => `Following up on our conversation about ${r}`,
    sDated: (r: string, c: string, d: string) => `I would like to politely ask about the status of the process after our conversation on ${d} about the position "${r}" at ${c}.`,
    sUndated: (r: string, c: string) => `I would like to politely ask about the status of the process after our conversation about the position "${r}" at ${c}. [Date of the conversation: add it if known]`,
    sRequest: 'When convenient, I would be glad to hear how the process continues.',
  },
} as const;
export function commText(key: CommTemplateKey, lang: Lang, x: Ctx): string {
  const t = C[lang];
  switch (key) {
    case 'greeting_generic': return t.generic;
    case 'greeting_named': return t.named(x.contact);
    case 'closing_thanks': return t.closing;
    case 'signoff': return t.signoff;
    case 'signature': return t.signature(x.name);
    case 'f_subject': return t.fSubject(x.role);
    case 'f_intro_dated': return t.fDated(x.role, x.company, x.date);
    case 'f_intro_undated': return t.fUndated(x.role, x.company);
    case 'f_interest': return t.fInterest;
    case 'f_request': return t.fRequest;
    case 't_subject': return t.tSubject(x.role);
    case 't_thanks_dated': return t.tDated(x.role, x.company, x.date);
    case 't_thanks_undated': return t.tUndated(x.role, x.company);
    case 't_highlight': return t.tHighlight;
    case 't_interest': return t.tInterest;
    case 's_subject': return t.sSubject(x.role);
    case 's_intro_dated': return t.sDated(x.role, x.company, x.date);
    case 's_intro_undated': return t.sUndated(x.role, x.company);
    case 's_request': return t.sRequest;
  }
}

// ---------------------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------------------

export const commLine = line.omit({ template: true }).extend({ template: z.enum(commTemplateKeys).optional() });
export type CLine = z.infer<typeof commLine>;
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, 'invalid date');
export const commEvents = z.strictObject({
  /** application_record: copied from the tracker (never while still "preparing"). owner: typed by the owner. */
  appliedOn: z.strictObject({ date: dateText.nullable(), source: z.enum(['application_record', 'owner', 'unknown']) }),
  /** The tracker has no interview date or attendance. "attended" is only ever the owner's statement. */
  interview: z.strictObject({ date: dateText.nullable(), status: z.enum(['unknown', 'planned', 'attended']) }),
  replyReceivedOn: dateText.nullable(),
});
export type CommEvents = z.infer<typeof commEvents>;
export const communicationDocument = z.strictObject({
  version: z.literal(COMM_VERSION),
  type: z.enum(communicationTypes),
  language: z.enum(languages),
  applicationId: z.uuid(),
  jobId: z.uuid(),
  target: z.strictObject({ company: z.string(), role: z.string() }),
  sender: z.strictObject({ name: z.string(), location: z.string() }).nullable(),
  events: commEvents,
  recipient: z.strictObject({ name: z.string().max(120), email: z.string().max(200) }),
  subject: commLine,
  greeting: commLine,
  body: z.array(commLine).min(1).max(6),
  /** What the owner reports about the conversation: employer context, never a personal claim. */
  highlights: z.array(commLine).max(4),
  closing: commLine,
  signoff: commLine,
  signature: commLine,
  /** Confirmed facts the owner selected as the only basis for personal claims. Private: not in the text. */
  evidence: z.array(commLine).max(MAX_EVIDENCE),
});
export type CommDocument = z.infer<typeof communicationDocument>;
export const commLines = (d: CommDocument): CLine[] => [d.subject, d.greeting, ...d.body, ...d.highlights, d.closing, d.signoff, d.signature, ...d.evidence];

export type CommState = CvState & { applications: Application[] };
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[A-Za-z]{2,}$/;
export const isAchievementKind = (kind: string) => !(aspirationKinds as readonly string[]).includes(kind);
const headerOf = (s: CvState) => {
  const e = s.entries.find((x) => x.content.kind === 'header');
  return e && e.content.kind === 'header' ? e.content : undefined;
};
const senderOf = (s: CvState) => {
  const h = headerOf(s);
  return h ? { name: h.name, location: h.location } : null;
};

const dateFor = (type: CommType, e: CommEvents) => (type === 'application_follow_up' ? e.appliedOn.date : e.interview.date);
function ctxOf(d: Pick<CommDocument, 'type' | 'language' | 'target' | 'sender' | 'events' | 'recipient'>): Ctx {
  const date = dateFor(d.type, d.events);
  return { company: d.target.company, role: d.target.role, name: d.sender?.name ?? '', contact: d.recipient.name, date: date ? formatDate(date, d.language) : '' };
}
const tpl = (id: string, key: CommTemplateKey, lang: Lang, x: Ctx): CLine => ({ id, text: commText(key, lang, x), origin: 'template', template: key, factIds: [], verified: true });
/** The template keys the structure requires for one type, date and recipient. */
function structure(type: CommType, hasDate: boolean, named: boolean) {
  const subject: CommTemplateKey = type === 'application_follow_up' ? 'f_subject' : type === 'interview_thank_you' ? 't_subject' : 's_subject';
  const body: Array<[string, CommTemplateKey]> =
    type === 'application_follow_up'
      ? [['intro', hasDate ? 'f_intro_dated' : 'f_intro_undated'], ['interest', 'f_interest'], ['request', 'f_request']]
      : type === 'interview_thank_you'
        ? [['intro', hasDate ? 't_thanks_dated' : 't_thanks_undated'], ['highlight', 't_highlight'], ['interest', 't_interest']]
        : [['intro', hasDate ? 's_intro_dated' : 's_intro_undated'], ['request', 's_request']];
  return { subject, greeting: (named ? 'greeting_named' : 'greeting_generic') as CommTemplateKey, body };
}

export type CommUnknown = { code: 'APPLIED_DATE' | 'NOT_APPLIED' | 'INTERVIEW_ATTENDED' | 'INTERVIEW_DATE' | 'SENDER_NAME' | 'RECIPIENT'; };
export type BuiltCommunication = { document: CommDocument; unknowns: CommUnknown[]; limits: string[] };

/** Events as the records show them now. Planned status never becomes "attended" or a date. */
export function eventsFromRecords(app: Application, prev?: Partial<CommEvents>): CommEvents {
  const recorded = app.status !== 'preparing' && app.appliedOn;
  return {
    appliedOn: recorded ? { date: app.appliedOn, source: 'application_record' } : prev?.appliedOn?.source === 'owner' ? prev.appliedOn : { date: null, source: 'unknown' },
    interview: prev?.interview ?? { date: null, status: 'unknown' },
    replyReceivedOn: prev?.replyReceivedOn ?? null,
  };
}

export function buildCommunication(
  state: CommState,
  opts: { type: CommType; language: Lang; applicationId: string; events?: Partial<CommEvents>; recipient?: { name: string; email: string }; factIds?: string[] },
): BuiltCommunication | undefined {
  const app = state.applications.find((a) => a.id === opts.applicationId);
  const job = app && state.jobs.find((j) => j.id === app.jobId);
  if (!app || !job) return undefined;
  const events = eventsFromRecords(app, opts.events);
  const recipient = { name: opts.recipient?.name ?? '', email: opts.recipient?.email ?? '' };
  const base = { type: opts.type, language: opts.language, target: { company: job.company, role: job.title }, sender: senderOf(state), events, recipient };
  const x = ctxOf(base);
  const st = structure(opts.type, x.date !== '', recipient.name !== '');
  const lang = opts.language;
  const evidence: CLine[] = (opts.factIds ?? []).slice(0, MAX_EVIDENCE).flatMap((id, n) => {
    const f = state.facts.find((y) => y.id === id && y.mode === 'fact' && isAchievementKind(y.kind));
    return f ? [{ id: `ev-${n + 1}`, text: f.text, origin: 'fact' as const, factIds: [f.id], verified: true }] : [];
  });
  const document: CommDocument = {
    version: COMM_VERSION,
    ...base,
    applicationId: app.id,
    jobId: job.id,
    subject: tpl('subject', st.subject, lang, x),
    greeting: tpl('greeting', st.greeting, lang, x),
    body: st.body.map(([id, key]) => tpl(id, key, lang, x)),
    highlights: [],
    closing: tpl('closing', 'closing_thanks', lang, x),
    signoff: tpl('signoff', 'signoff', lang, x),
    signature: tpl('signature', 'signature', lang, x),
    evidence,
  };
  const unknowns: CommUnknown[] = [];
  if (opts.type === 'application_follow_up') {
    if (app.status === 'preparing' && events.appliedOn.source !== 'owner') unknowns.push({ code: 'NOT_APPLIED' });
    if (!events.appliedOn.date) unknowns.push({ code: 'APPLIED_DATE' });
  } else {
    if (events.interview.status !== 'attended') unknowns.push({ code: 'INTERVIEW_ATTENDED' });
    if (!events.interview.date) unknowns.push({ code: 'INTERVIEW_DATE' });
  }
  if (!document.sender) unknowns.push({ code: 'SENDER_NAME' });
  if (!recipient.name && !recipient.email) unknowns.push({ code: 'RECIPIENT' });
  return {
    document,
    unknowns,
    limits: [
      '문구는 고정 템플릿과 내가 직접 쓴 문장입니다. 번역·다듬기를 하지 않았습니다.',
      '지원 날짜는 지원 기록 또는 내가 입력한 값입니다. 면접 날짜·참석·답장 수신은 기록에 필드가 없어 내가 직접 알려 준 경우에만 사용합니다.',
      '받는 사람의 이름과 이메일은 내가 입력한 값이며 추정하지 않습니다. 이 화면은 메일을 보내거나 예약하거나 알림을 만들지 않습니다.',
    ],
  };
}

// ---------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------

export type CommRejection =
  | 'INVALID_SHAPE' | 'UNKNOWN_APPLICATION' | 'UNKNOWN_JOB' | 'TARGET_CHANGED' | 'HEADER_CHANGED' | 'EVENT_INVALID' | 'EVENT_CHANGED'
  | 'RECIPIENT_INVALID' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'EVIDENCE_INVALID' | 'FACT_TEXT_CHANGED' | 'TEMPLATE_CHANGED'
  | 'STRUCTURE_CHANGED' | 'INSTRUCTION_LIKE' | 'DUPLICATE_ID' | 'HIGHLIGHT_INVALID';

/** Hard validity against the owner's CURRENT records. Owner wording is checked by `commReadiness`. */
export function checkCommunication(raw: unknown, state: CommState, today = berlinToday()): { ok: true; document: CommDocument } | { ok: false; code: CommRejection } {
  const parsed = communicationDocument.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const d = parsed.data;
  const no = (code: CommRejection) => ({ ok: false as const, code });
  const app = state.applications.find((a) => a.id === d.applicationId);
  if (!app) return no('UNKNOWN_APPLICATION');
  const job = state.jobs.find((j) => j.id === d.jobId);
  if (!job || app.jobId !== job.id) return no('UNKNOWN_JOB');
  if (d.target.company !== job.company || d.target.role !== job.title) return no('TARGET_CHANGED');
  if (JSON.stringify(d.sender) !== JSON.stringify(senderOf(state))) return no('HEADER_CHANGED');
  const e = d.events;
  if (e.appliedOn.source === 'application_record') {
    if (app.status === 'preparing' || !app.appliedOn || e.appliedOn.date !== app.appliedOn) return no('EVENT_CHANGED');
  } else if (e.appliedOn.source === 'unknown' ? e.appliedOn.date !== null : e.appliedOn.date !== null && e.appliedOn.date > today) return no('EVENT_INVALID');
  if (e.interview.status === 'unknown' && e.interview.date !== null) return no('EVENT_INVALID');
  if (e.interview.status === 'attended' && e.interview.date !== null && e.interview.date > today) return no('EVENT_INVALID');
  if (e.replyReceivedOn !== null && e.replyReceivedOn > today) return no('EVENT_INVALID');
  const r = d.recipient;
  if (/[\n\r]/.test(r.name) || hasContact(r.name) || hasInstructionLike(r.name) || (r.email && (!EMAIL.test(r.email) || hasInstructionLike(r.email)))) return no('RECIPIENT_INVALID');
  const ls = commLines(d);
  if (new Set(ls.map((l) => l.id)).size !== ls.length) return no('DUPLICATE_ID');
  const x = ctxOf(d);
  const st = structure(d.type, x.date !== '', r.name !== '');
  if ((d.subject.origin === 'template' && d.subject.template !== st.subject) || (d.greeting.origin === 'template' && d.greeting.template !== st.greeting)) return no('STRUCTURE_CHANGED');
  if (d.subject.origin === 'fact' || d.greeting.origin === 'fact') return no('STRUCTURE_CHANGED');
  if (d.body.length < st.body.length) return no('STRUCTURE_CHANGED');
  for (const [n, [id, key]] of st.body.entries()) {
    const l = d.body[n]!;
    // A structural line is the template or the owner's rewrite of it; extra lines after them are the owner's.
    if (l.id !== id) return no('STRUCTURE_CHANGED');
    if (l.origin === 'template' && l.template !== key) return no('STRUCTURE_CHANGED');
  }
  if (d.closing.template !== 'closing_thanks' && d.closing.origin === 'template') return no('STRUCTURE_CHANGED');
  for (const l of ls) {
    if (hasInstructionLike(l.text)) return no('INSTRUCTION_LIKE');
    for (const id of l.factIds) {
      const f = state.facts.find((y) => y.id === id);
      if (!f) return no('FOREIGN_FACT');
      if (f.mode !== 'fact') return no('UNCONFIRMED_FACT');
      if (!isAchievementKind(f.kind)) return no('EVIDENCE_INVALID');
      if (l.origin === 'fact' && (l.factIds.length !== 1 || f.text !== l.text)) return no('FACT_TEXT_CHANGED');
    }
    if (l.origin === 'fact' && l.factIds.length !== 1) return no('FACT_TEXT_CHANGED');
    if (l.origin === 'template' && (!l.template || l.text !== commText(l.template, d.language, x))) return no('TEMPLATE_CHANGED');
  }
  if (d.evidence.some((l) => l.origin !== 'fact')) return no('EVIDENCE_INVALID');
  if (d.highlights.some((l) => l.origin !== 'owner_edit' || l.factIds.length)) return no('HIGHLIGHT_INVALID');
  return { ok: true, document: d };
}

const PROMISE = /\b(promised|you promised|you offered|offered me|guaranteed|you guaranteed|you confirmed that i|as agreed|you agreed|you assured|assured me|versprochen|zugesagt|zugesichert|zusage|garantiert|wie vereinbart|haben sie mir)\b/i;
const PRESSURE = /\b(immediately|asap|urgent(ly)?|without delay|deadline|i expect|i demand|you must|within \d+ (hours?|days?)|by (monday|tuesday|wednesday|thursday|friday)|umgehend|unverz[üu]glich|sofort|dringend|bis sp[äa]testens|innerhalb von \d+|frist|ich erwarte|ich fordere)\b/i;
const ATTACHED = /\b(attached|enclosed|anbei|angeh[äa]ngt|beigef[üu]gt|im anhang|hiermit sende|have sent|gesendet)\b/i;
const HANGUL = /[가-힣]/u;

export type CommReadiness = {
  ready: boolean;
  /** Blocks "reviewed": the premise the draft rests on is not established. */
  blockers: Array<'NOT_APPLIED' | 'NOT_ATTENDED'>;
  unverified: string[];
  unsupported: Array<{ lineId: string; claims: string[] }>;
  promises: string[];
  pressure: string[];
  attachmentClaims: string[];
  sensitive: string[];
  placeholders: string[];
  foreignLanguage: string[];
  identifiers: string[];
  notes: Array<'REPLY_ALREADY_RECEIVED'>;
};
export function commReadiness(d: CommDocument, state: CommState): CommReadiness {
  const app = state.applications.find((a) => a.id === d.applicationId);
  // Personal claims rest only on the evidence the owner selected, never on the vacancy or the employer.
  const sources = d.evidence.flatMap((l) => l.factIds.map((id) => state.facts.find((x) => x.id === id)).flatMap((f) => (f && f.mode === 'fact' && isAchievementKind(f.kind) ? [factText(f)] : []))).join('\n');
  const names = [d.target.company, d.target.role, d.recipient.name].filter(Boolean);
  const strip = (t: string) => names.reduce((s, n) => s.split(n).join(' '), t);
  const out: CommReadiness = { ready: true, blockers: [], unverified: [], unsupported: [], promises: [], pressure: [], attachmentClaims: [], sensitive: [], placeholders: [], foreignLanguage: [], identifiers: [], notes: [] };
  if (d.type === 'application_follow_up') {
    if (app?.status === 'preparing' && d.events.appliedOn.source !== 'owner') out.blockers.push('NOT_APPLIED');
    if (d.events.replyReceivedOn) out.notes.push('REPLY_ALREADY_RECEIVED');
  } else if (d.events.interview.status !== 'attended') out.blockers.push('NOT_ATTENDED');
  const context = new Set(d.highlights.map((l) => l.id));
  for (const l of commLines(d)) {
    out.placeholders.push(...placeholdersIn(l.text));
    if (l.origin !== 'template' && HANGUL.test(l.text)) out.foreignLanguage.push(l.id);
    if (l.origin !== 'owner_edit') continue;
    if (!l.verified) out.unverified.push(l.id);
    if (PROMISE.test(l.text)) out.promises.push(l.id);
    if (PRESSURE.test(l.text)) out.pressure.push(l.id);
    if (ATTACHED.test(l.text)) out.attachmentClaims.push(l.id);
    if (hasSensitive(l.text)) out.sensitive.push(l.id);
    if (hasContact(l.text)) out.identifiers.push(l.id);
    if (!context.has(l.id)) {
      const claims = unsupportedClaims(strip(l.text), sources);
      if (claims.length) out.unsupported.push({ lineId: l.id, claims });
    }
  }
  out.ready = !out.blockers.length && !out.unverified.length && !out.unsupported.length && !out.promises.length && !out.pressure.length && !out.attachmentClaims.length && !out.sensitive.length;
  return out;
}

/** A suggestion only: a known base date plus the owner's chosen interval. Nothing is scheduled or sent. */
export function suggestFollowUp(base: string | null, intervalDays: number): string | null {
  if (!base || !isCalendarDate(base) || !Number.isInteger(intervalDays) || intervalDays < INTERVAL_MIN || intervalDays > INTERVAL_MAX) return null;
  const [y, m, d] = base.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + intervalDays));
  return t.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------------------

export type CommBasis = { profileKey: string; profileRevision: number; job: { id: string; reviewRevision: number }; application: { status: string; appliedOn: string | null }; sender: { name: string; location: string } | null };
export function commBasisOf(d: CommDocument, state: CommState): CommBasis {
  const job = state.jobs.find((j) => j.id === d.jobId);
  const app = state.applications.find((a) => a.id === d.applicationId);
  return { profileKey: state.profileKey, profileRevision: state.profileRevision, job: { id: d.jobId, reviewRevision: job?.reviewRevision ?? 0 }, application: { status: app?.status ?? '', appliedOn: app?.appliedOn ?? null }, sender: senderOf(state) };
}
export type CommVersionState = { state: 'current' } | { state: 'stale' | 'invalid'; reasons: string[] };
export function commVersionState(d: CommDocument, pinned: CommBasis, state: CommState, today = berlinToday()): CommVersionState {
  const now = commBasisOf(d, state);
  const changed: string[] = [];
  if (now.profileKey !== pinned.profileKey || now.profileRevision !== pinned.profileRevision) changed.push('PROFILE_CHANGED');
  if (JSON.stringify(now.job) !== JSON.stringify(pinned.job)) changed.push('JOB_REVIEW_CHANGED');
  if (JSON.stringify(now.application) !== JSON.stringify(pinned.application)) changed.push('APPLICATION_CHANGED');
  if (JSON.stringify(now.sender) !== JSON.stringify(pinned.sender)) changed.push('HEADER_CHANGED');
  const check = checkCommunication(d, state, today);
  if (changed.length) return { state: 'stale', reasons: check.ok ? changed : [...changed, check.code] };
  if (!check.ok) return { state: 'invalid', reasons: [check.code] };
  return { state: 'current' };
}
export const storedCommunication = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid(),
  language: z.enum(languages),
  kind: z.enum(communicationTypes),
  seq: z.int().positive(),
  reviewStatus: z.enum(['draft', 'reviewed']),
  document: communicationDocument,
  basis: z.unknown(),
  createdRevision: z.int().positive(),
  createdAt: z.string(),
  state: z.enum(['current', 'stale', 'invalid']),
  reasons: z.array(z.string()),
});
export type StoredCommunication = z.infer<typeof storedCommunication>;
export function commExportable(v: StoredCommunication): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  if (v.reviewStatus !== 'reviewed') reasons.push('NOT_REVIEWED');
  if (v.state !== 'current') reasons.push('NOT_CURRENT');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

/** Clean text: subject, greeting, body, the owner's conversation notes, closing. No evidence, provenance or recipient guess. */
export function commPlainText(d: CommDocument): string {
  const lab = d.language === 'de' ? { subject: 'Betreff', to: 'An' } : { subject: 'Subject', to: 'To' };
  const head = [d.recipient.email ? `${lab.to}: ${d.recipient.email}` : '', `${lab.subject}: ${d.subject.text}`].filter(Boolean).join('\n');
  const parts = [d.greeting.text, d.body.map((l) => l.text).join(' '), d.highlights.map((l) => l.text).join(' '), d.closing.text, `${d.signoff.text}\n${d.signature.text}`].filter(Boolean);
  return [head, ...parts].join('\n\n');
}

/** Disabled semantic drafting contract: no route, key, fetch or budget call. A proposal could only become unverified owner edits. */
export const COMM_LIVE_ENABLED = false as boolean;
export const communicationProposal = z.strictObject({
  type: z.enum(communicationTypes),
  language: z.enum(languages),
  paragraphs: z.array(z.strictObject({ lines: z.array(z.strictObject({ text: z.string().min(1).max(1200), factIds: z.array(z.uuid()).min(1).max(4) })).min(1).max(4) })).min(1).max(5),
});
export function reviewCommunicationProposal(raw: unknown, facts: Fact[]) {
  const parsed = communicationProposal.safeParse(raw);
  if (!parsed.success) return { ok: false as const, code: 'INVALID_SHAPE' as const };
  return reviewProposedParagraphs(parsed.data.paragraphs, facts);
}
export function requestCommunicationProposal(): { ok: false; code: 'DISABLED' } {
  return { ok: false, code: 'DISABLED' };
}
