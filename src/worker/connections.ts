import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Journal } from '../shared/journal';
import {
  CONNECTION_VERSION,
  allProposals,
  applyEdit,
  checkConnection,
  connection,
  storedConnection,
  storedState,
  type Connection,
  type ConnectionState,
  type StoredConnection,
} from '../shared/connections';
import type { connectionReviewClear, connectionReviewCommand } from '../shared/connection-commands';

/**
 * Persistence of the owner's decisions about connections (migration 0011). A command names a
 * proposal by key; the server recomputes every proposal from the owner's current records, so the
 * stored text, evidence, quotes and basis are never the client's. Each write is one statement list
 * the caller batches with the journal revision bump. Every read validates the stored decision
 * against the current records again.
 */
export const connectionReviewsSQL = `SELECT id,key,version,decision,origin,proposed_origin,profile_key,profile_revision,content,proposal,created_revision,updated_revision,created_at
  FROM connection_reviews WHERE user_id=? ORDER BY rowid`;
export const connectionFactsSQL = 'SELECT connection_id,fact_id FROM connection_facts WHERE user_id=? ORDER BY rowid';
export const connectionTargetsSQL = 'SELECT connection_id,job_id,quote FROM connection_targets WHERE user_id=? ORDER BY rowid';

type Row = Record<string, unknown>;
const str = (v: unknown) => z.string().parse(v);
const num = (v: unknown) => z.number().parse(v);
const issue = (code: string, status: 404 | 409 | 422) => new ServiceIssue(code, status);

const targetRefs = (c: Connection) =>
  c.target.kind === 'job' ? [{ jobId: c.target.jobId, quote: c.target.quote }] : c.target.observations;

export function readConnectionReviews(
  rows: Row[],
  factRows: Row[],
  targetRows: Row[],
  state: ConnectionState,
): StoredConnection[] {
  return rows.map((r) => {
    const id = str(r.id);
    const final = connection.parse(JSON.parse(str(r.content)));
    const proposal = connection.parse(JSON.parse(str(r.proposal)));
    // The link tables must describe exactly what the stored text cites. A mismatch is never
    // repaired silently: the row is shown as invalid and is not consumable.
    const facts = factRows.filter((f) => f.connection_id === id).map((f) => str(f.fact_id)).sort();
    const targets = targetRows
      .filter((t) => t.connection_id === id)
      .map((t) => str(t.job_id) + '\n' + str(t.quote))
      .sort();
    const consistent =
      JSON.stringify(facts) === JSON.stringify(final.evidence.map((e) => e.factId).sort()) &&
      JSON.stringify(targets) === JSON.stringify(targetRefs(final).map((t) => t.jobId + '\n' + t.quote).sort());
    const verdict = consistent ? storedState(final, state) : { state: 'invalid' as const, code: 'INCONSISTENT' };
    return storedConnection.parse({
      id,
      key: str(r.key),
      decision: r.decision,
      proposal,
      connection: final,
      createdRevision: num(r.created_revision),
      updatedRevision: num(r.updated_revision),
      createdAt: str(r.created_at),
      ...verdict,
    });
  });
}

export function connectionStatements(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: z.infer<typeof connectionReviewCommand> | z.infer<typeof connectionReviewClear>,
) {
  if (cmd.action === 'connection_review_clear') {
    if (!state.connectionReviews.some((r) => r.id === cmd.id)) throw issue('NOT_FOUND', 404);
    return [db.prepare('DELETE FROM connection_reviews WHERE user_id=? AND id=?').bind(user, cmd.id)];
  }
  // Only a proposal the rules make right now can be decided; a model proposal has no path in yet.
  const proposal = allProposals(state).find((p) => p.id === cmd.key);
  if (!proposal) throw issue('UNKNOWN_PROPOSAL', 404);
  if (!checkConnection(proposal, state).ok) throw issue('INVALID_CONNECTION', 422);
  if ((cmd.decision === 'corrected') !== !!cmd.edit) throw issue('INVALID_EDIT', 422);
  const final: Connection = {
    ...(cmd.edit ? applyEdit(proposal, cmd.edit) : proposal),
    status: cmd.decision === 'rejected' ? 'rejected' : 'confirmed',
  };
  if (!checkConnection(final, state).ok) throw issue('INVALID_EDIT', 422);
  const existing = state.connectionReviews.find((r) => r.key === proposal.id);
  const id = existing?.id ?? crypto.randomUUID();
  const revision = state.revision + 1;
  const family = final.target.kind === 'family' ? final.target.roleFamilyId : final.roleFamilyId;
  const refs = targetRefs(final);
  return [
    // Replace in place: deleting first cascades to the link rows, then everything is written again.
    ...(existing ? [db.prepare('DELETE FROM connection_reviews WHERE user_id=? AND id=?').bind(user, id)] : []),
    db
      .prepare(
        `INSERT INTO connection_reviews(user_id,id,key,version,decision,origin,proposed_origin,target_kind,family_id,skill_key,relation,strength,profile_key,profile_revision,content,proposal,created_revision,updated_revision,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        user, id, proposal.id, CONNECTION_VERSION, cmd.decision, final.origin, proposal.origin,
        final.target.kind, family, final.skillKey, final.relation, final.strength,
        state.profileKey, state.profileRevision, JSON.stringify(final), JSON.stringify(proposal),
        existing?.createdRevision ?? revision, revision, existing?.createdAt ?? new Date().toISOString(),
      ),
    ...final.evidence.map((e) =>
      db.prepare('INSERT INTO connection_facts(user_id,connection_id,fact_id) VALUES(?,?,?)').bind(user, id, e.factId),
    ),
    ...refs.map((t) =>
      db.prepare('INSERT INTO connection_targets(user_id,connection_id,job_id,quote) VALUES(?,?,?,?)').bind(user, id, t.jobId, t.quote),
    ),
  ];
}

export const CONNECTION_ACTIONS = new Set(['connection_review', 'connection_review_clear']);
