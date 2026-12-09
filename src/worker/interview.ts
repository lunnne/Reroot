import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import type { CvState } from '../shared/cv';
import {
  INTERVIEW_VERSION,
  MAX_INTERVIEW_VERSIONS,
  checkAnswer,
  interviewBasisOf,
  interviewVersionState,
  starDocument,
  starLines,
  starReadiness,
  storedInterview,
  type InterviewBasis,
  type InterviewState,
  type StoredInterview,
} from '../shared/interview';
import type { interviewSave } from '../shared/interview-commands';

/** Persistence of STAR practice answers (migration 0015): re-validated on every write and read. */
export const interviewVersionsSQL = `SELECT id,application_id,language,kind,question_id,seq,review_status,content,basis,created_revision,created_at
  FROM interview_versions WHERE user_id=? ORDER BY application_id,language,question_id,seq`;
export const interviewVersionFactsSQL = 'SELECT version_id,fact_id FROM interview_version_facts WHERE user_id=?';

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

export function readInterviewVersions(rows: Row[], factRows: Row[], state: InterviewState): StoredInterview[] {
  return rows.map((r) => {
    const id = str(r.id);
    const document = starDocument.parse(JSON.parse(str(r.content)));
    const basis = JSON.parse(str(r.basis)) as InterviewBasis;
    const linked = factRows.filter((f) => f.version_id === id).map((f) => str(f.fact_id)).sort();
    const cited = [...new Set(starLines(document).flatMap((l) => l.factIds))].sort();
    const verdict =
      JSON.stringify(linked) === JSON.stringify(cited)
        ? interviewVersionState(document, basis, state)
        : { state: 'invalid' as const, reasons: ['INCONSISTENT'] };
    return storedInterview.parse({
      id, applicationId: str(r.application_id), language: r.language, questionId: str(r.question_id), seq: num(r.seq),
      reviewStatus: r.review_status, document, basis, createdRevision: num(r.created_revision), createdAt: str(r.created_at),
      state: verdict.state, reasons: verdict.state === 'current' ? [] : verdict.reasons,
    });
  });
}

export function interviewStatements(db: D1Database, user: string, state: Journal, cv: CvState, cmd: z.infer<typeof interviewSave>) {
  const doc = cmd.document;
  if (doc.language !== cmd.language || doc.applicationId !== cmd.applicationId) throw issue('INVALID_DOCUMENT', 422);
  const istate: InterviewState = { ...cv, applications: state.applications };
  const verdict = checkAnswer(doc, istate);
  if (!verdict.ok) throw issue('INVALID_DOCUMENT', 422);
  if (cmd.reviewed && !starReadiness(verdict.document, cv).ready) throw issue('NOT_READY', 422);
  const same = state.interviewVersions.filter((v) => v.applicationId === cmd.applicationId && v.language === cmd.language && v.questionId === doc.questionId);
  const latest = same.reduce((n, v) => Math.max(n, v.seq), 0);
  if (latest !== cmd.expectedSeq) throw issue('STALE_VERSION', 409);
  if (same.length >= MAX_INTERVIEW_VERSIONS) throw issue('VERSION_LIMIT', 422);
  const id = crypto.randomUUID();
  const cited = [...new Set(starLines(verdict.document).flatMap((l) => l.factIds))];
  return [
    db
      .prepare(
        `INSERT INTO interview_versions(user_id,id,application_id,language,kind,question_id,seq,version,review_status,content,basis,created_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, cmd.applicationId, cmd.language, cmd.kind, doc.questionId, latest + 1, INTERVIEW_VERSION, cmd.reviewed ? 'reviewed' : 'draft',
        JSON.stringify(verdict.document), JSON.stringify(interviewBasisOf(verdict.document, cv)), state.revision + 1, new Date().toISOString(),
      ),
    ...cited.map((f) => db.prepare('INSERT INTO interview_version_facts(user_id,version_id,fact_id) VALUES(?,?,?)').bind(user, id, f)),
  ];
}
export const INTERVIEW_ACTIONS = new Set(['interview_save']);
