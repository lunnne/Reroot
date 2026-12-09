import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import { cvStateOf } from '../shared/cv';
import {
  MAX_PROFILE_VERSIONS,
  PROFILE_VERSION,
  checkProfile,
  profileBasisOf,
  profileLines,
  profileReadiness,
  profileSchema,
  profileVersionState,
  scopeOf,
  storedProfile,
  type ProfileBasis,
  type StoredProfile,
} from '../shared/profiles';
import type { profileSave } from '../shared/profile-commands';
import type { CvState } from '../shared/cv';

/** Persistence of profile and portfolio versions (migration 0014): re-validated on every write and read. */
export const profileVersionsSQL = `SELECT id,scope,language,kind,seq,review_status,content,basis,created_revision,created_at
  FROM profile_versions WHERE user_id=? ORDER BY scope,language,kind,seq`;
export const profileVersionFactsSQL = 'SELECT version_id,fact_id FROM profile_version_facts WHERE user_id=?';

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

export function readProfileVersions(rows: Row[], factRows: Row[], state: CvState): StoredProfile[] {
  return rows.map((r) => {
    const id = str(r.id);
    const document = profileSchema.parse(JSON.parse(str(r.content)));
    const basis = JSON.parse(str(r.basis)) as ProfileBasis;
    const linked = factRows.filter((f) => f.version_id === id).map((f) => str(f.fact_id)).sort();
    const cited = [...new Set(profileLines(document).flatMap((l) => l.factIds))].sort();
    const verdict =
      JSON.stringify(linked) === JSON.stringify(cited)
        ? profileVersionState(document, basis, state)
        : { state: 'invalid' as const, reasons: ['INCONSISTENT'] };
    return storedProfile.parse({
      id, scope: str(r.scope), language: r.language, kind: r.kind, seq: num(r.seq), reviewStatus: r.review_status,
      document, basis, createdRevision: num(r.created_revision), createdAt: str(r.created_at),
      state: verdict.state, reasons: verdict.state === 'current' ? [] : verdict.reasons,
    });
  });
}

export function profileStatements(db: D1Database, user: string, state: Journal, cmd: z.infer<typeof profileSave>) {
  const doc = cmd.document;
  if (doc.type !== cmd.kind || doc.language !== cmd.language) throw issue('INVALID_DOCUMENT', 422);
  const cv = cvStateOf(state);
  const verdict = checkProfile(doc, cv);
  if (!verdict.ok) throw issue('INVALID_DOCUMENT', 422);
  if (cmd.reviewed && !profileReadiness(verdict.document, cv).ready) throw issue('NOT_READY', 422);
  const scope = scopeOf(verdict.document);
  const same = state.profileVersions.filter((v) => v.scope === scope && v.language === cmd.language && v.kind === cmd.kind);
  const latest = same.reduce((n, v) => Math.max(n, v.seq), 0);
  if (latest !== cmd.expectedSeq) throw issue('STALE_VERSION', 409);
  if (same.length >= MAX_PROFILE_VERSIONS) throw issue('VERSION_LIMIT', 422);
  const id = crypto.randomUUID();
  const cited = [...new Set(profileLines(verdict.document).flatMap((l) => l.factIds))];
  return [
    db
      .prepare(
        `INSERT INTO profile_versions(user_id,id,scope,language,kind,seq,version,review_status,content,basis,created_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, scope, cmd.language, cmd.kind, latest + 1, PROFILE_VERSION, cmd.reviewed ? 'reviewed' : 'draft',
        JSON.stringify(verdict.document), JSON.stringify(profileBasisOf(verdict.document, cv)), state.revision + 1, new Date().toISOString(),
      ),
    ...cited.map((f) => db.prepare('INSERT INTO profile_version_facts(user_id,version_id,fact_id) VALUES(?,?,?)').bind(user, id, f)),
  ];
}
export const PROFILE_ACTIONS = new Set(['profile_save']);
