import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import type { CvState } from '../shared/cv';
import {
  COMM_VERSION,
  MAX_COMM_VERSIONS,
  checkCommunication,
  commBasisOf,
  commLines,
  commReadiness,
  commVersionState,
  communicationDocument,
  storedCommunication,
  type CommBasis,
  type CommState,
  type StoredCommunication,
} from '../shared/communication';
import type { communicationSave } from '../shared/communication-commands';

/** Persistence of follow-up, thank-you and status-inquiry drafts (migration 0016): re-validated on every write and read. */
export const communicationVersionsSQL = `SELECT id,application_id,language,kind,seq,review_status,content,basis,created_revision,created_at
  FROM communication_versions WHERE user_id=? ORDER BY application_id,language,kind,seq`;
export const communicationVersionFactsSQL = 'SELECT version_id,fact_id FROM communication_version_facts WHERE user_id=?';

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

export function readCommunicationVersions(rows: Row[], factRows: Row[], state: CommState): StoredCommunication[] {
  return rows.map((r) => {
    const id = str(r.id);
    const document = communicationDocument.parse(JSON.parse(str(r.content)));
    const basis = JSON.parse(str(r.basis)) as CommBasis;
    const linked = factRows.filter((f) => f.version_id === id).map((f) => str(f.fact_id)).sort();
    const cited = [...new Set(commLines(document).flatMap((l) => l.factIds))].sort();
    const verdict =
      JSON.stringify(linked) === JSON.stringify(cited)
        ? commVersionState(document, basis, state)
        : { state: 'invalid' as const, reasons: ['INCONSISTENT'] };
    return storedCommunication.parse({
      id, applicationId: str(r.application_id), language: r.language, kind: r.kind, seq: num(r.seq), reviewStatus: r.review_status,
      document, basis, createdRevision: num(r.created_revision), createdAt: str(r.created_at),
      state: verdict.state, reasons: verdict.state === 'current' ? [] : verdict.reasons,
    });
  });
}

export function communicationStatements(db: D1Database, user: string, state: Journal, cv: CvState, cmd: z.infer<typeof communicationSave>) {
  const doc = cmd.document;
  if (doc.language !== cmd.language || doc.applicationId !== cmd.applicationId || doc.type !== cmd.kind) throw issue('INVALID_DOCUMENT', 422);
  const cstate: CommState = { ...cv, applications: state.applications };
  const verdict = checkCommunication(doc, cstate);
  if (!verdict.ok) throw issue('INVALID_DOCUMENT', 422);
  if (cmd.reviewed && !commReadiness(verdict.document, cstate).ready) throw issue('NOT_READY', 422);
  const same = state.communicationVersions.filter((v) => v.applicationId === cmd.applicationId && v.language === cmd.language && v.kind === cmd.kind);
  const latest = same.reduce((n, v) => Math.max(n, v.seq), 0);
  if (latest !== cmd.expectedSeq) throw issue('STALE_VERSION', 409);
  if (same.length >= MAX_COMM_VERSIONS) throw issue('VERSION_LIMIT', 422);
  const id = crypto.randomUUID();
  const cited = [...new Set(commLines(verdict.document).flatMap((l) => l.factIds))];
  return [
    db
      .prepare(
        `INSERT INTO communication_versions(user_id,id,application_id,language,kind,seq,version,review_status,content,basis,created_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, cmd.applicationId, cmd.language, cmd.kind, latest + 1, COMM_VERSION, cmd.reviewed ? 'reviewed' : 'draft',
        JSON.stringify(verdict.document), JSON.stringify(commBasisOf(verdict.document, cstate)), state.revision + 1, new Date().toISOString(),
      ),
    ...cited.map((f) => db.prepare('INSERT INTO communication_version_facts(user_id,version_id,fact_id) VALUES(?,?,?)').bind(user, id, f)),
  ];
}
export const COMMUNICATION_ACTIONS = new Set(['communication_save']);
