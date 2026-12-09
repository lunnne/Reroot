import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import {
  DOCUMENT_VERSION,
  MASTER_VERSION,
  basisOf,
  checkDocument,
  checkEntry,
  cvStateOf,
  entryContent,
  lines,
  masterEntry,
  reviewReadiness,
  storedVersion,
  documentSchema,
  versionState,
  type Basis,
  type CvState,
  type MasterEntry,
  type StoredVersion,
} from '../shared/cv';
import type { documentSave, masterEntryDelete, masterEntrySave } from '../shared/cv-commands';

/**
 * Persistence of the master record and the append-only document versions (migration 0012). The
 * server recomputes validity from the owner's current records on every write and every read, so
 * stored text is never trusted by itself: a version whose records changed is shown stale, and one
 * whose structure no longer matches is shown invalid. Stored text is never rewritten.
 */
export const masterEntriesSQL = 'SELECT id,content,created_revision,updated_revision FROM master_entries WHERE user_id=? ORDER BY rowid';
export const masterEntryFactsSQL = 'SELECT entry_id,fact_id,position FROM master_entry_facts WHERE user_id=? ORDER BY entry_id,position';
export const documentVersionsSQL = `SELECT id,application_id,language,document_type,variant,seq,review_status,content,basis,created_revision,created_at
  FROM document_versions WHERE user_id=? ORDER BY scope,language,document_type,variant,seq`;
export const documentVersionFactsSQL = 'SELECT version_id,fact_id FROM document_version_facts WHERE user_id=?';

export const MAX_ENTRIES = 60;
export const MAX_VERSIONS_PER_SCOPE = 50;

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

export function readMasterEntries(rows: Row[], factRows: Row[]): MasterEntry[] {
  return rows.map((r) => {
    const id = str(r.id);
    return masterEntry.parse({
      id,
      content: entryContent.parse(JSON.parse(str(r.content))),
      factIds: factRows.filter((f) => f.entry_id === id).sort((a, b) => num(a.position) - num(b.position)).map((f) => str(f.fact_id)),
      createdRevision: num(r.created_revision),
      updatedRevision: num(r.updated_revision),
    });
  });
}

export function readDocumentVersions(rows: Row[], factRows: Row[], state: CvState): StoredVersion[] {
  return rows.map((r) => {
    const id = str(r.id);
    const document = documentSchema.parse(JSON.parse(str(r.content)));
    const basis = JSON.parse(str(r.basis)) as Basis;
    // The link table must name exactly the facts the text cites; a mismatch is never repaired.
    const linked = factRows.filter((f) => f.version_id === id).map((f) => str(f.fact_id)).sort();
    const cited = [...new Set(lines(document).flatMap((l) => l.factIds))].sort();
    const verdict =
      JSON.stringify(linked) === JSON.stringify(cited)
        ? versionState(document, basis, state)
        : { state: 'invalid' as const, reasons: ['INCONSISTENT'] };
    return storedVersion.parse({
      id,
      applicationId: r.application_id === null ? null : str(r.application_id),
      language: r.language,
      documentType: r.document_type,
      variant: r.variant,
      seq: num(r.seq),
      reviewStatus: r.review_status,
      document,
      basis,
      createdRevision: num(r.created_revision),
      createdAt: str(r.created_at),
      state: verdict.state,
      reasons: verdict.state === 'current' ? [] : verdict.reasons,
    });
  });
}

export { cvStateOf };

export function cvStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: z.infer<typeof masterEntrySave> | z.infer<typeof masterEntryDelete> | z.infer<typeof documentSave>,
) {
  const revision = state.revision + 1;
  if (cmd.action === 'master_entry_delete') {
    if (!state.masterEntries.some((e) => e.id === cmd.id)) throw issue('NOT_FOUND', 404);
    return [db.prepare('DELETE FROM master_entries WHERE user_id=? AND id=?').bind(user, cmd.id)];
  }
  if (cmd.action === 'master_entry_save') {
    const checked = checkEntry(cmd.entry, state.facts);
    if (!checked.ok) throw issue('INVALID_ENTRY', 422);
    const { content, factIds } = checked.value;
    const existing = cmd.id ? state.masterEntries.find((e) => e.id === cmd.id) : undefined;
    if (cmd.id && !existing) throw issue('NOT_FOUND', 404);
    if (existing && existing.content.kind !== content.kind) throw issue('INVALID_ENTRY', 422);
    if (!existing && state.masterEntries.length >= MAX_ENTRIES) throw issue('ENTRY_LIMIT', 422);
    if (content.kind === 'header' && state.masterEntries.some((e) => e.content.kind === 'header' && e.id !== existing?.id))
      throw issue('HEADER_EXISTS', 409);
    const id = existing?.id ?? crypto.randomUUID();
    const links = factIds.map((f, i) =>
      db.prepare('INSERT INTO master_entry_facts(user_id,entry_id,fact_id,position) VALUES(?,?,?,?)').bind(user, id, f, i),
    );
    return existing
      ? [
          db.prepare('UPDATE master_entries SET content=?,updated_revision=? WHERE user_id=? AND id=?').bind(JSON.stringify(content), revision, user, id),
          db.prepare('DELETE FROM master_entry_facts WHERE user_id=? AND entry_id=?').bind(user, id),
          ...links,
        ]
      : [
          db
            .prepare('INSERT INTO master_entries(user_id,id,kind,version,content,created_revision,updated_revision,created_at) VALUES(?,?,?,?,?,?,?,?)')
            .bind(user, id, content.kind, MASTER_VERSION, JSON.stringify(content), revision, revision, new Date().toISOString()),
          ...links,
        ];
  }

  // document_save: append one version after the server re-checks the document against current records.
  const doc = cmd.document;
  if (doc.type !== cmd.documentType || doc.language !== cmd.language || doc.variant !== cmd.variant || doc.applicationId !== cmd.applicationId)
    throw issue('INVALID_DOCUMENT', 422);
  if (doc.type === 'letter' && !cmd.applicationId) throw issue('INVALID_DOCUMENT', 422);
  if (doc.variant === 'tailored' && !cmd.applicationId) throw issue('INVALID_DOCUMENT', 422);
  if (doc.variant === 'generic' && (doc.jobId !== null || cmd.applicationId !== null)) throw issue('INVALID_DOCUMENT', 422);
  if (cmd.applicationId) {
    const app = state.applications.find((a) => a.id === cmd.applicationId);
    if (!app) throw issue('NOT_FOUND', 404);
    if (doc.jobId !== app.jobId) throw issue('INVALID_DOCUMENT', 422);
  }
  const cv = cvStateOf(state);
  const verdict = checkDocument(doc, cv);
  if (!verdict.ok) throw issue('INVALID_DOCUMENT', 422);
  if (cmd.reviewed && !reviewReadiness(verdict.document, cv).ready) throw issue('NOT_READY', 422);
  const scope = cmd.applicationId ?? 'generic';
  const same = state.documentVersions.filter(
    (v) => (v.applicationId ?? 'generic') === scope && v.language === cmd.language && v.documentType === cmd.documentType && v.variant === cmd.variant,
  );
  const latest = same.reduce((n, v) => Math.max(n, v.seq), 0);
  if (latest !== cmd.expectedSeq) throw issue('STALE_VERSION', 409);
  if (same.length >= MAX_VERSIONS_PER_SCOPE) throw issue('VERSION_LIMIT', 422);
  const id = crypto.randomUUID();
  const cited = [...new Set(lines(verdict.document).flatMap((l) => l.factIds))];
  return [
    db
      .prepare(
        `INSERT INTO document_versions(user_id,id,application_id,scope,language,document_type,variant,seq,version,review_status,content,basis,created_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, cmd.applicationId, scope, cmd.language, cmd.documentType, cmd.variant, latest + 1, DOCUMENT_VERSION,
        cmd.reviewed ? 'reviewed' : 'draft', JSON.stringify(verdict.document), JSON.stringify(basisOf(verdict.document, cv)), revision,
        new Date().toISOString(),
      ),
    ...cited.map((f) => db.prepare('INSERT INTO document_version_facts(user_id,version_id,fact_id) VALUES(?,?,?)').bind(user, id, f)),
  ];
}

export const CV_ACTIONS = new Set(['master_entry_save', 'master_entry_delete', 'document_save']);
