import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import { cvStateOf } from '../shared/cv';
import {
  MATERIAL_VERSION,
  MAX_MATERIAL_VERSIONS,
  checkMaterial,
  materialBasisOf,
  materialLines,
  materialReadiness,
  materialSchema,
  materialStateOf,
  materialVersionState,
  storedMaterial,
  type MaterialBasis,
  type MaterialState,
  type StoredMaterial,
} from '../shared/materials';
import type { materialSave } from '../shared/material-commands';

/**
 * Persistence of motivation letters and application emails (migration 0013). Like the CV
 * versions, validity is recomputed from the owner's current records on every write and read; stored
 * text is never rewritten and never trusted by itself.
 */
export const materialVersionsSQL = `SELECT id,application_id,language,kind,seq,review_status,content,basis,created_revision,created_at
  FROM material_versions WHERE user_id=? ORDER BY application_id,language,kind,seq`;
export const materialVersionFactsSQL = 'SELECT version_id,fact_id FROM material_version_facts WHERE user_id=?';

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

export function readMaterialVersions(rows: Row[], factRows: Row[], state: MaterialState): StoredMaterial[] {
  return rows.map((r) => {
    const id = str(r.id);
    const document = materialSchema.parse(JSON.parse(str(r.content)));
    const basis = JSON.parse(str(r.basis)) as MaterialBasis;
    // The link table must name exactly the facts the text cites; a mismatch is never repaired.
    const linked = factRows.filter((f) => f.version_id === id).map((f) => str(f.fact_id)).sort();
    const cited = [...new Set(materialLines(document).flatMap((l) => l.factIds))].sort();
    const verdict =
      JSON.stringify(linked) === JSON.stringify(cited)
        ? materialVersionState(document, basis, state)
        : { state: 'invalid' as const, reasons: ['INCONSISTENT'] };
    return storedMaterial.parse({
      id,
      applicationId: str(r.application_id),
      language: r.language,
      kind: r.kind,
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

export const materialStateOfJournal = (j: Journal): MaterialState => materialStateOf(cvStateOf(j), j);

export function materialStatements(db: D1Database, user: string, state: Journal, cmd: z.infer<typeof materialSave>) {
  const doc = cmd.document;
  if (doc.type !== cmd.kind || doc.language !== cmd.language || doc.applicationId !== cmd.applicationId) throw issue('INVALID_DOCUMENT', 422);
  const app = state.applications.find((a) => a.id === cmd.applicationId);
  if (!app) throw issue('NOT_FOUND', 404);
  if (doc.jobId !== app.jobId) throw issue('INVALID_DOCUMENT', 422);
  const ms = materialStateOfJournal(state);
  const verdict = checkMaterial(doc, ms, { forSave: true });
  if (!verdict.ok) throw issue(verdict.code === 'ATTACHMENT_MISSING' ? 'ATTACHMENT_MISSING' : 'INVALID_DOCUMENT', 422);
  if (cmd.reviewed && !materialReadiness(verdict.document, ms).ready) throw issue('NOT_READY', 422);
  const same = state.materialVersions.filter((v) => v.applicationId === cmd.applicationId && v.language === cmd.language && v.kind === cmd.kind);
  const latest = same.reduce((n, v) => Math.max(n, v.seq), 0);
  if (latest !== cmd.expectedSeq) throw issue('STALE_VERSION', 409);
  if (same.length >= MAX_MATERIAL_VERSIONS) throw issue('VERSION_LIMIT', 422);
  const id = crypto.randomUUID();
  const cited = [...new Set(materialLines(verdict.document).flatMap((l) => l.factIds))];
  return [
    db
      .prepare(
        `INSERT INTO material_versions(user_id,id,application_id,language,kind,seq,version,review_status,content,basis,created_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, cmd.applicationId, cmd.language, cmd.kind, latest + 1, MATERIAL_VERSION,
        cmd.reviewed ? 'reviewed' : 'draft', JSON.stringify(verdict.document), JSON.stringify(materialBasisOf(verdict.document, ms)),
        state.revision + 1, new Date().toISOString(),
      ),
    ...cited.map((f) => db.prepare('INSERT INTO material_version_facts(user_id,version_id,fact_id) VALUES(?,?,?)').bind(user, id, f)),
  ];
}

export const MATERIAL_ACTIONS = new Set(['material_save']);
