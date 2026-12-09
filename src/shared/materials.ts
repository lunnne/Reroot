import { z } from 'zod';
import {
  LIMITS,
  connectionSkills,
  factLine,
  factText,
  languages,
  line,
  mandatoryUnknowns,
  placeholdersIn,
  scoreFacts,
  targetOf,
  templateKeys,
  templateText,
  type CvState,
  type Lang,
  type StoredVersion,
  type Unknown,
  type Why,
} from './cv';
import { hasContact, hasInstructionLike, unsupportedClaims } from './identity';
import type { Job } from './journal';

/**
 * S6.1: the motivation letter and the application email, one set per saved application. Like the
 * CV engine this is deterministic and offline: no model, no mail connector, no network. Nothing
 * here sends, attaches or schedules anything. Rules the validator enforces mechanically:
 * - company, position and requirement references equal the stored job exactly;
 * - a line that claims experience equals a confirmed fact exactly or is the owner's own edit, which
 *   stays unverified until the owner checks it and is blocked from "reviewed" when it adds a number,
 *   a title word or a credential that no cited source contains;
 * - the owner's reasons, the recipient's name and the recipient's e-mail address are the owner's
 *   input. They are never inferred, so a missing one is a visible [placeholder];
 * - an attachment is only a checklist entry for a document that exists or that the owner will add
 *   by hand. Text never claims that anything is attached or sent.
 *
 * Limits (disclosed in the UI): fact text is used as the owner wrote it, so a document in another
 * language needs the owner's own polishing; claim checks compare surface tokens only.
 */
export const MATERIAL_VERSION = 'material-v1' as const;
export const materialKinds = ['motivation_letter', 'application_email'] as const;
export type MaterialKind = (typeof materialKinds)[number];
export const MAX_ATTACHMENTS = 6;
export const MAX_MATERIAL_VERSIONS = 50;
const EVIDENCE_KINDS = ['employment', 'achievement', 'project', 'technical', 'transferable'] as const;

// ---------------------------------------------------------------------------------------
// Fixed wording. A template line is recomputed by the validator, so it cannot drift.
// ---------------------------------------------------------------------------------------

export const materialTemplateKeys = [
  'm_purpose', 'm_reason', 'm_transition_none', 'm_evidence_lead', 'm_evidence_none', 'm_closing',
  'e_subject', 'e_attach', 'greeting_named',
] as const;
export const allTemplateKeys = [...templateKeys, ...materialTemplateKeys] as const;
export type MaterialTemplateKey = (typeof allTemplateKeys)[number];
type Ctx = { company?: string; role?: string; name?: string; contact?: string };

const M = {
  de: {
    purpose: (r: string, c: string) => `mit diesem Schreiben erläutere ich, warum mich die Stelle „${r}“ bei ${c} interessiert.`,
    reason: '[Meine Gründe: Warum diese Stelle und dieser Arbeitgeber? In eigenen Worten ergänzen]',
    transitionNone: '[Mein Weg zu dieser Stelle: Was verbindet meine bisherige Tätigkeit mit der neuen Richtung? In eigenen Worten ergänzen]',
    evidenceLead: 'Konkret bringe ich aus meiner bisherigen Tätigkeit Folgendes mit:',
    evidenceNone: '[Konkrete Erfahrung: ergänzen. Zu dieser Stelle gibt es noch keine passenden bestätigten Belege]',
    closing: 'Gern erläutere ich meine Beweggründe in einem Gespräch.',
    subject: (r: string) => `Bewerbung als ${r}`,
    attach: '[Anlagen erwähnen: erst einen Satz ergänzen, wenn die Dateien wirklich angehängt sind]',
    named: (n: string) => `Guten Tag ${n},`,
  },
  en: {
    purpose: (r: string, c: string) => `In this letter I explain why the position "${r}" at ${c} interests me.`,
    reason: '[My reasons: why this role and this employer? Add them in your own words]',
    transitionNone: '[My path to this role: what connects my previous work with the new direction? Add it in your own words]',
    evidenceLead: 'Concretely, from my previous work I bring the following:',
    evidenceNone: '[Concrete experience: add it. No confirmed evidence matches this role yet]',
    closing: 'I would be glad to explain my reasons in an interview.',
    subject: (r: string) => `Application: ${r}`,
    attach: '[Mention attachments: add a sentence only once the files are really attached]',
    named: (n: string) => `Dear ${n},`,
  },
} as const;

export function materialText(key: MaterialTemplateKey, lang: Lang, ctx: Ctx = {}): string {
  const t = M[lang];
  switch (key) {
    case 'm_purpose': return t.purpose(ctx.role ?? '', ctx.company ?? '');
    case 'm_reason': return t.reason;
    case 'm_transition_none': return t.transitionNone;
    case 'm_evidence_lead': return t.evidenceLead;
    case 'm_evidence_none': return t.evidenceNone;
    case 'm_closing': return t.closing;
    case 'e_subject': return t.subject(ctx.role ?? '');
    case 'e_attach': return t.attach;
    case 'greeting_named': return t.named(ctx.contact ?? '');
    default: return templateText(key, lang, ctx);
  }
}

// ---------------------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------------------

export const materialLine = line.extend({ template: z.enum(allTemplateKeys).optional() });
export type MLine = z.infer<typeof materialLine>;

const requirementRef = z.strictObject({
  quote: z.string().min(1).max(2000),
  kind: z.enum(['mandatory', 'preferred', 'responsibility', 'unclear']),
});
export const attachmentKinds = ['cv', 'letter', 'motivation_letter', 'other'] as const;
export const attachment = z.strictObject({
  id: z.string().min(1).max(60),
  kind: z.enum(attachmentKinds),
  /** 'existing': a stored version in this app. 'owner': a file the owner will attach by hand. */
  source: z.enum(['existing', 'owner']),
  versionId: z.uuid().nullable(),
  label: z.string().trim().min(1).max(120),
});
export type Attachment = z.infer<typeof attachment>;

const common = {
  version: z.literal(MATERIAL_VERSION),
  language: z.enum(languages),
  applicationId: z.uuid(),
  jobId: z.uuid(),
  sender: z.strictObject({ name: z.string(), location: z.string() }).nullable(),
  /** Exact stored requirement lines the cited evidence answers. A reference never says "met". */
  requirementRefs: z.array(requirementRef).max(12),
  /** Master record entries whose confirmed facts the text cites. */
  entryRefs: z.array(z.uuid()).max(8),
  greeting: materialLine,
  paragraphs: z.array(z.strictObject({ id: z.string().min(1).max(60), lines: z.array(materialLine).min(1).max(8) })).max(8),
  farewell: materialLine,
  signature: materialLine,
};
export const motivationDocument = z.strictObject({
  ...common,
  type: z.literal('motivation_letter'),
  purpose: z.literal('explain_motivation'),
  recipient: z.strictObject({ company: z.string().max(200), role: z.string().max(300), contact: z.string().max(120) }),
});
export const emailDocument = z.strictObject({
  ...common,
  type: z.literal('application_email'),
  purpose: z.literal('send_application'),
  recipient: z.strictObject({ company: z.string().max(200), role: z.string().max(300), contact: z.string().max(120), email: z.string().max(254) }),
  subject: materialLine,
  attachments: z.array(attachment).max(MAX_ATTACHMENTS),
});
export const materialSchema = z.discriminatedUnion('type', [motivationDocument, emailDocument]);
export type Material = z.infer<typeof materialSchema>;
export type MotivationLetter = z.infer<typeof motivationDocument>;
export type ApplicationEmail = z.infer<typeof emailDocument>;

export const materialLines = (d: Material): MLine[] => [
  ...(d.type === 'application_email' ? [d.subject] : []),
  d.greeting,
  ...d.paragraphs.flatMap((p) => p.lines),
  d.farewell,
  d.signature,
];

export type MaterialState = CvState & {
  applications: Array<{ id: string; jobId: string }>;
  documentVersions: StoredVersion[];
  materials: StoredMaterial[];
};

const headerOf = (s: CvState) => {
  const e = s.entries.find((x) => x.content.kind === 'header');
  return e && e.content.kind === 'header' ? { entry: e, c: e.content } : undefined;
};

// ---------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------

export type BuiltMaterial<D extends Material> = { document: D; why: Why[]; unknowns: Unknown[]; limits: string[] };
const tpl = (id: string, key: MaterialTemplateKey, lang: Lang, ctx: Ctx = {}): MLine => ({
  id, text: materialText(key, lang, ctx), origin: 'template', template: key, factIds: [], verified: true,
});

/** Confirmed evidence for this job: only facts with a tie (requirement overlap or a valid owner connection). */
function evidenceFor(state: CvState, job: Job, limit: number) {
  const pool = state.facts.filter((f) => f.mode === 'fact' && (EVIDENCE_KINDS as readonly string[]).includes(f.kind)).map((f) => f.id);
  return scoreFacts(state, pool, targetOf(job), connectionSkills(state, job.id))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function refsOf(job: Job, quotes: Array<string | null>): MotivationLetter['requirementRefs'] {
  const seen = new Set<string>();
  const out: MotivationLetter['requirementRefs'] = [];
  for (const q of quotes) {
    const r = q ? job.requirements.find((x) => x.quote === q) : undefined;
    if (r && !seen.has(r.quote)) { seen.add(r.quote); out.push({ quote: r.quote, kind: r.kind }); }
  }
  return out;
}
const entryRefsFor = (state: CvState, factIds: string[]) =>
  state.entries.filter((e) => e.factIds.some((f) => factIds.includes(f))).map((e) => e.id).slice(0, 8);

function frame(state: CvState, lang: Lang, job: Job, applicationId: string, contact: string) {
  const h = headerOf(state);
  const ctx: Ctx = { company: job.company, role: job.title, name: h?.c.name ?? '', contact };
  return {
    ctx,
    common: {
      version: MATERIAL_VERSION,
      language: lang,
      applicationId,
      jobId: job.id,
      sender: h ? { name: h.c.name, location: h.c.location } : null,
      greeting: contact ? tpl('greeting', 'greeting_named', lang, ctx) : tpl('greeting', 'greeting', lang, ctx),
      farewell: tpl('farewell', 'farewell', lang, ctx),
      signature: tpl('signature', 'name', lang, ctx),
    },
  };
}

export function buildMotivationLetter(
  state: CvState,
  opts: { language: Lang; job: Job; applicationId: string; contact?: string },
): BuiltMaterial<MotivationLetter> {
  const lang = opts.language;
  const { job } = opts;
  const contact = opts.contact ?? '';
  const { ctx, common: base } = frame(state, lang, job, opts.applicationId, contact);
  const picked = evidenceFor(state, job, 3);
  const why: Why[] = [];
  const evidence = picked.map((s, i) => {
    const id = `m-fact-${i + 1}`;
    why.push({ lineId: id, reason: s.reason, quote: s.quote, jobId: job.id, skillLabel: s.label, factIds: [s.fact.id] });
    return factLine(id, s.fact);
  });
  // The owner's own confirmed statement of a career change, quoted as written. Never inferred.
  const transition = state.facts.find((f) => f.mode === 'fact' && f.kind === 'transition');
  const document: MotivationLetter = {
    ...base,
    type: 'motivation_letter',
    purpose: 'explain_motivation',
    recipient: { company: job.company, role: job.title, contact },
    requirementRefs: refsOf(job, picked.map((s) => s.quote)),
    entryRefs: entryRefsFor(state, picked.map((s) => s.fact.id).concat(transition ? [transition.id] : [])),
    paragraphs: [
      { id: 'p-purpose', lines: [tpl('purpose', 'm_purpose', lang, ctx)] },
      { id: 'p-reason', lines: [tpl('reason', 'm_reason', lang, ctx)] },
      { id: 'p-transition', lines: [transition ? (factLine('transition-fact', transition)) : tpl('transition', 'm_transition_none', lang, ctx)] },
      { id: 'p-evidence', lines: evidence.length ? [tpl('evidence-lead', 'm_evidence_lead', lang, ctx), ...evidence] : [tpl('evidence-none', 'm_evidence_none', lang, ctx)] },
      { id: 'p-closing', lines: [tpl('closing', 'm_closing', lang, ctx)] },
    ],
  };
  return { document, why, unknowns: mandatoryUnknowns(state, job), limits: LIMITS };
}

export function buildApplicationEmail(
  state: CvState,
  opts: { language: Lang; job: Job; applicationId: string; contact?: string; email?: string; attachments?: Attachment[] },
): BuiltMaterial<ApplicationEmail> {
  const lang = opts.language;
  const { job } = opts;
  const contact = opts.contact ?? '';
  const { ctx, common: base } = frame(state, lang, job, opts.applicationId, contact);
  const picked = evidenceFor(state, job, 2);
  const why: Why[] = [];
  const evidence = picked.map((s, i) => {
    const id = `e-fact-${i + 1}`;
    why.push({ lineId: id, reason: s.reason, quote: s.quote, jobId: job.id, skillLabel: s.label, factIds: [s.fact.id] });
    return factLine(id, s.fact);
  });
  const document: ApplicationEmail = {
    ...base,
    type: 'application_email',
    purpose: 'send_application',
    recipient: { company: job.company, role: job.title, contact, email: opts.email ?? '' },
    requirementRefs: refsOf(job, picked.map((s) => s.quote)),
    entryRefs: entryRefsFor(state, picked.map((s) => s.fact.id)),
    subject: tpl('subject', 'e_subject', lang, ctx),
    attachments: opts.attachments ?? [],
    paragraphs: [
      { id: 'p-opening', lines: [tpl('opening', 'opening', lang, ctx)] },
      ...(evidence.length ? [{ id: 'p-evidence', lines: [tpl('evidence-lead', 'evidence_lead', lang, ctx), ...evidence] }] : []),
      { id: 'p-attach', lines: [tpl('attach', 'e_attach', lang, ctx)] },
      { id: 'p-closing', lines: [tpl('closing', 'closing', lang, ctx)] },
    ],
  };
  return { document, why, unknowns: mandatoryUnknowns(state, job), limits: LIMITS };
}

/** Why each cited line is shown, recomputed from the stored text and the owner's current records. */
export function explainMaterial(d: Material, state: CvState): Why[] {
  const job = state.jobs.find((j) => j.id === d.jobId);
  if (!job) return [];
  const target = targetOf(job);
  const linked = connectionSkills(state, job.id);
  return materialLines(d)
    .filter((l) => l.factIds.length > 0)
    .map((l) => {
      const sc = scoreFacts(state, l.factIds, target, linked).sort((a, b) => b.score - a.score)[0];
      return { lineId: l.id, reason: sc?.reason ?? 'order', quote: sc?.quote ?? null, jobId: job.id, skillLabel: sc?.label ?? null, factIds: l.factIds };
    });
}

// ---------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------

export type MaterialRejection =
  | 'INVALID_SHAPE' | 'DUPLICATE_ID' | 'UNKNOWN_JOB' | 'UNKNOWN_APPLICATION' | 'RECIPIENT_CHANGED' | 'HEADER_CHANGED'
  | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'FACT_TEXT_CHANGED' | 'TEMPLATE_CHANGED' | 'INSTRUCTION_LIKE'
  | 'REQUIREMENT_CHANGED' | 'ENTRY_REF_INVALID' | 'CONTACT_INVALID' | 'EMAIL_INVALID' | 'ATTACHMENT_INVALID' | 'ATTACHMENT_MISSING';

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
export const attachmentLabel = (kind: Attachment['kind'], language: Lang, seq: number) =>
  `${{ cv: 'CV', letter: '자기소개서', motivation_letter: '동기서', other: '기타' }[kind]} (${language.toUpperCase()}, v${seq})`;

/** The stored version an existing attachment points at, or undefined when it is gone or foreign. */
function targetVersion(a: Attachment, applicationId: string, state: MaterialState) {
  if (a.source !== 'existing' || !a.versionId) return undefined;
  if (a.kind === 'motivation_letter') {
    const m = state.materials.find((x) => x.id === a.versionId && x.kind === 'motivation_letter' && x.applicationId === applicationId);
    return m ? { reviewed: m.reviewStatus === 'reviewed', state: m.state, label: attachmentLabel(a.kind, m.language, m.seq) } : undefined;
  }
  const v = state.documentVersions.find((x) => x.id === a.versionId && x.documentType === a.kind && (x.applicationId === null || x.applicationId === applicationId));
  return v ? { reviewed: v.reviewStatus === 'reviewed', state: v.state, label: attachmentLabel(a.kind, v.language, v.seq) } : undefined;
}

/**
 * Hard validity against the owner's CURRENT records. It proves that company, position, sender and
 * requirement references equal the stored records, that fact lines equal a confirmed fact and that
 * template lines are the fixed wording. It does not prove an owner's own wording is true; see
 * `materialReadiness`. `forSave` also requires existing attachments to exist.
 */
export function checkMaterial(
  raw: unknown,
  state: MaterialState,
  opts: { forSave?: boolean } = {},
): { ok: true; document: Material } | { ok: false; code: MaterialRejection } {
  const parsed = materialSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const d = parsed.data;
  const no = (code: MaterialRejection) => ({ ok: false as const, code });
  const ls = materialLines(d);
  if (new Set(ls.map((l) => l.id)).size !== ls.length) return no('DUPLICATE_ID');
  const app = state.applications.find((a) => a.id === d.applicationId);
  if (!app) return no('UNKNOWN_APPLICATION');
  const job = state.jobs.find((j) => j.id === d.jobId);
  if (!job || app.jobId !== job.id) return no('UNKNOWN_JOB');
  if (d.recipient.company !== job.company || d.recipient.role !== job.title) return no('RECIPIENT_CHANGED');
  const h = headerOf(state);
  const wantSender = h ? { name: h.c.name, location: h.c.location } : null;
  if (JSON.stringify(d.sender) !== JSON.stringify(wantSender)) return no('HEADER_CHANGED');
  if (d.recipient.contact && (hasContact(d.recipient.contact) || hasInstructionLike(d.recipient.contact) || /[\n\r]/.test(d.recipient.contact)))
    return no('CONTACT_INVALID');
  if (d.type === 'application_email' && d.recipient.email && !EMAIL.test(d.recipient.email)) return no('EMAIL_INVALID');
  const ctx: Ctx = { company: job.company, role: job.title, name: h?.c.name ?? '', contact: d.recipient.contact };

  for (const l of ls) {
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
      if (l.origin === 'template' && (!l.template || l.text !== materialText(l.template, d.language, ctx))) return no('TEMPLATE_CHANGED');
    }
  }
  for (const r of d.requirementRefs)
    if (!job.requirements.some((x) => x.quote === r.quote && x.kind === r.kind)) return no('REQUIREMENT_CHANGED');
  const cited = new Set(ls.flatMap((l) => l.factIds));
  for (const id of d.entryRefs) {
    const e = state.entries.find((x) => x.id === id);
    if (!e || !e.factIds.some((f) => cited.has(f))) return no('ENTRY_REF_INVALID');
  }
  if (d.type === 'application_email') {
    const ids = d.attachments.map((a) => a.id);
    if (new Set(ids).size !== ids.length) return no('DUPLICATE_ID');
    for (const a of d.attachments) {
      if (hasInstructionLike(a.label) || hasContact(a.label)) return no('ATTACHMENT_INVALID');
      if (a.source === 'owner' && a.versionId !== null) return no('ATTACHMENT_INVALID');
      if (a.source === 'existing') {
        if (!a.versionId || a.kind === 'other') return no('ATTACHMENT_INVALID');
        if (opts.forSave && !targetVersion(a, d.applicationId, state)) return no('ATTACHMENT_MISSING');
      }
    }
  }
  return { ok: true, document: d };
}

export type AttachmentStatus = 'ready' | 'draft' | 'stale' | 'missing' | 'owner_file';
/** Computed on read. Never says "attached": the owner attaches files in their own mail program. */
export function attachmentStatus(a: Attachment, applicationId: string, state: MaterialState): AttachmentStatus {
  if (a.source === 'owner') return 'owner_file';
  const t = targetVersion(a, applicationId, state);
  if (!t) return 'missing';
  if (t.state !== 'current') return 'stale';
  return t.reviewed ? 'ready' : 'draft';
}

export type MaterialReadiness = {
  ready: boolean;
  unverified: string[];
  unsupported: Array<{ lineId: string; claims: string[] }>;
  placeholders: string[];
  foreignLanguage: string[];
  /** Existing attachments that are not a reviewed, current document. Shown, not a blocker. */
  attachmentIssues: string[];
};
const HANGUL = /[가-힣]/u;

export function materialReadiness(d: Material, state: MaterialState): MaterialReadiness {
  const parts: string[] = [d.recipient.company, d.recipient.role, d.sender?.name ?? '', d.sender?.location ?? ''];
  for (const id of new Set(materialLines(d).flatMap((l) => l.factIds))) {
    const f = state.facts.find((x) => x.id === id);
    if (f) parts.push(factText(f));
  }
  const sources = parts.join('\n');
  const unverified: string[] = [];
  const unsupported: MaterialReadiness['unsupported'] = [];
  const placeholders: string[] = [];
  const foreignLanguage: string[] = [];
  for (const l of materialLines(d)) {
    placeholders.push(...placeholdersIn(l.text));
    if (l.origin === 'owner_edit') {
      if (!l.verified) unverified.push(l.id);
      const claims = unsupportedClaims(l.text, sources);
      if (claims.length) unsupported.push({ lineId: l.id, claims });
    }
    if (l.origin !== 'template' && HANGUL.test(l.text)) foreignLanguage.push(l.id);
  }
  if (d.type === 'application_email' && !d.recipient.email) placeholders.push(d.language === 'de' ? '[E-Mail-Adresse des Empfängers]' : '[recipient e-mail address]');
  const attachmentIssues = d.type === 'application_email'
    ? d.attachments.filter((a) => ['draft', 'stale', 'missing'].includes(attachmentStatus(a, d.applicationId, state))).map((a) => a.id)
    : [];
  return { ready: unverified.length === 0 && unsupported.length === 0, unverified, unsupported, placeholders, foreignLanguage, attachmentIssues };
}

// ---------------------------------------------------------------------------------------
// Versions: basis pins and staleness
// ---------------------------------------------------------------------------------------

export type MaterialBasis = {
  profileKey: string;
  profileRevision: number;
  header: { id: string; updatedRevision: number } | null;
  entries: Array<{ id: string; updatedRevision: number }>;
  job: { id: string; reviewRevision: number };
};
export function materialBasisOf(d: Material, state: MaterialState): MaterialBasis {
  const h = headerOf(state);
  const job = state.jobs.find((j) => j.id === d.jobId);
  return {
    profileKey: state.profileKey,
    profileRevision: state.profileRevision,
    header: h ? { id: h.entry.id, updatedRevision: h.entry.updatedRevision } : null,
    entries: [...d.entryRefs].sort().map((id) => ({ id, updatedRevision: state.entries.find((e) => e.id === id)?.updatedRevision ?? 0 })),
    job: { id: d.jobId, reviewRevision: job?.reviewRevision ?? 0 },
  };
}
export type MaterialVersionState = { state: 'current' } | { state: 'stale' | 'invalid'; reasons: string[] };
export function materialVersionState(d: Material, pinned: MaterialBasis, state: MaterialState): MaterialVersionState {
  const now = materialBasisOf(d, state);
  const changed: string[] = [];
  if (now.profileKey !== pinned.profileKey || now.profileRevision !== pinned.profileRevision) changed.push('PROFILE_CHANGED');
  if (JSON.stringify(now.header) !== JSON.stringify(pinned.header) || JSON.stringify(now.entries) !== JSON.stringify(pinned.entries)) changed.push('MASTER_CHANGED');
  if (JSON.stringify(now.job) !== JSON.stringify(pinned.job)) changed.push('JOB_REVIEW_CHANGED');
  const check = checkMaterial(d, state);
  if (changed.length) return { state: 'stale', reasons: check.ok ? changed : [...changed, check.code] };
  if (!check.ok) return { state: 'invalid', reasons: [check.code] };
  return { state: 'current' };
}

export const storedMaterial = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid(),
  language: z.enum(languages),
  kind: z.enum(materialKinds),
  seq: z.int().positive(),
  reviewStatus: z.enum(['draft', 'reviewed']),
  document: materialSchema,
  basis: z.unknown(),
  createdRevision: z.int().positive(),
  createdAt: z.string(),
  state: z.enum(['current', 'stale', 'invalid']),
  reasons: z.array(z.string()),
});
export type StoredMaterial = z.infer<typeof storedMaterial>;

// ---------------------------------------------------------------------------------------
// Clean copy: reviewed text only, no provenance
// ---------------------------------------------------------------------------------------

export function materialExportable(v: StoredMaterial): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  if (v.reviewStatus !== 'reviewed') reasons.push('NOT_REVIEWED');
  if (v.state !== 'current') reasons.push('NOT_CURRENT');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

const LABELS = { de: { to: 'An', subject: 'Betreff', missing: '[E-Mail-Adresse des Empfängers: selbst ergänzen]' }, en: { to: 'To', subject: 'Subject', missing: '[recipient e-mail address: add yourself]' } } as const;

/** Plain text in reading order: no ids, no provenance, no markup, no attachment claim. */
export function materialPlainText(d: Material): string {
  const body = [d.greeting.text, ...d.paragraphs.map((p) => p.lines.map((l) => l.text).join(' ')), d.farewell.text, d.signature.text];
  if (d.type === 'application_email') {
    const L = LABELS[d.language];
    return [`${L.to}: ${d.recipient.email || L.missing}`, `${L.subject}: ${d.subject.text}`, '', ...body.flatMap((b, i) => (i === 0 ? [b] : ['', b]))].join('\n');
  }
  return [
    d.sender ? [d.sender.name, d.sender.location].filter(Boolean).join('\n') : '',
    [d.recipient.company, d.recipient.contact].filter(Boolean).join('\n'),
    ...body,
  ].filter(Boolean).join('\n\n');
}

/** A checklist for the owner. It lists what to attach by hand; nothing here is attached or sent. */
export function attachmentChecklist(d: ApplicationEmail, state: MaterialState): Array<{ id: string; label: string; status: AttachmentStatus }> {
  return d.attachments.map((a) => ({ id: a.id, label: a.label, status: attachmentStatus(a, d.applicationId, state) }));
}

/** The records a material is built and checked against. */
export const materialStateOf = (
  cv: CvState,
  rest: { applications: Array<{ id: string; jobId: string }>; documentVersions: StoredVersion[]; materialVersions: StoredMaterial[] },
): MaterialState => ({ ...cv, applications: rest.applications, documentVersions: rest.documentVersions, materials: rest.materialVersions });
