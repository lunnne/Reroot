import { z } from 'zod';
import { isReviewStale } from './assessment';
import type { Fact, Job } from './journal';

export const DRAFT_VERSION = 'preparation-v1';
export const DRAFT_LIMIT = 16000;
export const DRAFT_EVIDENCE_LIMIT = 6;
export const draftSlot = {
  applicationId: z.uuid(),
  language: z.enum(['de', 'en']),
  documentType: z.enum(['cv', 'letter']),
};
export const draftFields = {
  ...draftSlot,
  content: z
    .string()
    .max(DRAFT_LIMIT)
    .refine((value) => !!value.trim() && !value.includes('\0')),
  evidenceIds: z
    .array(z.uuid())
    .max(DRAFT_EVIDENCE_LIMIT)
    .refine((ids) => new Set(ids).size === ids.length),
};
export const storedDraftSchema = z.strictObject({
  ...draftFields,
  status: z.enum(['draft', 'reviewed']),
  version: z.string().max(40),
  profileKey: z.string().max(64),
  profileRevision: z.int().nonnegative(),
  reviewRevision: z.int().nonnegative(),
  updatedAt: z.iso.datetime(),
});
export const draftSchema = storedDraftSchema.extend({ stale: z.boolean() });
export type Draft = z.infer<typeof draftSchema>;
export type DraftLanguage = Draft['language'];
export type DocumentType = Draft['documentType'];

export function reviewStatus(
  job: Job,
  profileKey: string,
  profileRevision: number,
): 'missing' | 'stale' | 'current' {
  if (
    !job.profileKey ||
    !job.requirements.length ||
    !job.requirements.some((r) => job.reviews.some((v) => v.quote === r.quote))
  )
    return 'missing';
  if (isReviewStale(job, profileKey, profileRevision)) return 'stale';
  return 'current';
}

export function evidenceMap(
  job: Job,
  facts: Fact[],
  profileKey: string,
  profileRevision: number,
) {
  const status = reviewStatus(job, profileKey, profileRevision);
  const reviews = new Map(
    status === 'current' ? job.reviews.map((v) => [v.quote, v]) : [],
  );
  const confirmed = new Map(
    facts.filter((f) => f.mode === 'fact').map((f) => [f.id, f]),
  );
  const selectable = new Map<string, Fact>();
  const requirements = job.requirements.map((requirement) => {
    const review = reviews.get(requirement.quote);
    const kind = review?.kind ?? requirement.kind;
    const positive = review?.status === 'met' || review?.status === 'partial';
    const ids = [...new Set(review?.evidenceIds)];
    const linked = ids.flatMap((id) => {
      const fact = confirmed.get(id);
      return fact ? [fact] : [];
    });
    const unsupported =
      positive && (!linked.length || linked.length !== ids.length);
    const evidence =
      positive && !unsupported && kind !== 'unclear' ? linked : [];
    for (const fact of evidence) selectable.set(fact.id, fact);
    let category:
      | 'supported'
      | 'transferable'
      | 'mandatory_gap'
      | 'optional_gap'
      | 'unknown' = 'unknown';
    if (evidence.length)
      category = review?.status === 'met' ? 'supported' : 'transferable';
    else if (review?.status === 'gap' && kind === 'mandatory')
      category = 'mandatory_gap';
    else if (review?.status === 'gap' && kind === 'preferred')
      category = 'optional_gap';
    return { ...requirement, kind, category, evidence, unsupported };
  });
  const conditions = facts
    .filter((f) => f.mode === 'mandatory')
    .map((fact) => ({
      fact,
      status:
        status === 'current'
          ? (job.constraints.find((c) => c.id === fact.id)?.status ?? 'unknown')
          : ('unknown' as const),
    }));
  return { status, requirements, selectable, conditions };
}

const template = {
  de: {
    rewrite: 'Beleg prüfen und auf Deutsch formulieren',
    original: 'Bestätigter Beleg im Original, vor Verwendung umformulieren',
    subject: 'Bewerbung',
    company: 'Unternehmen ergänzen',
    salutation: 'Anrede oder Kontaktperson prüfen',
    motivation: 'Eigene Motivation für die Stelle formulieren',
    example: 'Ausgewählten Beleg als konkretes Beispiel ausarbeiten',
    closing: 'Abschluss formulieren',
    name: 'Eigenen Namen ergänzen',
    check:
      'Namen, Daten, Kennzahlen, Kenntnisse, Nachweise, Arbeitserlaubnis und Sprachniveau nur mit belegten Angaben ergänzen.',
  },
  en: {
    rewrite: 'Check the evidence and rewrite in English',
    original: 'Confirmed evidence in its original wording, rewrite before use',
    subject: 'Application',
    company: 'Add company name',
    salutation: 'Check the salutation or contact name',
    motivation: 'Write your own motivation for the role',
    example: 'Develop the selected evidence into a concrete example',
    closing: 'Write a closing',
    name: 'Add your name',
    check:
      'Add names, dates, metrics, skills, credentials, work authorization and language levels only when supported.',
  },
};
const singleLine = (text: string) => text.replace(/\s+/gu, ' ');

export function draftScaffold(
  job: Pick<Job, 'title' | 'company'>,
  map: ReturnType<typeof evidenceMap>,
  language: DraftLanguage,
  documentType: DocumentType,
  evidenceIds: string[],
): string | undefined {
  if (
    map.status !== 'current' ||
    evidenceIds.length === 0 ||
    evidenceIds.length > DRAFT_EVIDENCE_LIMIT ||
    new Set(evidenceIds).size !== evidenceIds.length
  )
    return;
  const t = template[language];
  const blocks: string[] = [];
  for (const id of evidenceIds) {
    const fact = map.selectable.get(id);
    if (!fact) return;
    blocks.push(`- [${t.rewrite}]\n  ${t.original}:\n${fact.text}`);
  }
  const body = [
    `[${t.salutation}]`,
    `[${t.motivation}]`,
    `[${t.example}]\n${blocks.join('\n\n')}`,
    `[${t.closing}]\n[${t.name}]`,
  ];
  return [
    ...(documentType === 'cv'
      ? blocks
      : [
          `${t.subject}: ${singleLine(job.title)} · ${job.company ? singleLine(job.company) : `[${t.company}]`}`,
          ...body,
        ]),
    `[${t.check}]`,
  ].join('\n\n');
}
