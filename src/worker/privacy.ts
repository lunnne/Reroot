import { z } from 'zod';

/**
 * Owner data portability and full private-record reset.
 *
 * Every table that carries a user_id column must be listed in exactly one of the three lists
 * below. A unit test compares these lists with the migrated schema, so a later migration cannot
 * add a private table that export and reset silently miss.
 */

/** Personal content. Exported, then removed by a reset. Order is dependency order for deletion. */
export const CONTENT_TABLES = [
  // Memory tables first: they reference opportunities and career_facts, which are deleted last.
  'communication_version_facts',
  'communication_versions',
  'interview_version_facts',
  'interview_versions',
  'profile_version_facts',
  'profile_versions',
  'material_version_facts',
  'material_versions',
  'document_version_facts',
  'document_versions',
  'master_entry_facts',
  'master_entries',
  'connection_targets',
  'connection_facts',
  'connection_reviews',
  'market_observations',
  'market_sample_jobs',
  'market_terms',
  'market_role_families',
  'identity_reviews',
  'application_drafts',
  'learning_tasks',
  'growth_scope',
  'applications',
  'briefing_checkpoints',
  'briefing_archive',
  'briefing_runs',
  'briefing_schedules',
  'opportunities',
  'interview_turns',
  'career_facts',
  'career_insights',
] as const;

/**
 * Retained by a reset because the spend caps and the revision sequence depend on them.
 * ai_usage keeps only accounting metadata after a reset; its cached model output is removed.
 */
export const RETAINED_TABLES = ['users', 'journal_changes', 'ai_usage'] as const;

export const RESET_PHRASE = 'DELETE MY REROOT DATA';
export const EXPORT_FORMAT = 'reroot-owner-export';
export const EXPORT_VERSION = 1;

export const resetEnvelope = z.strictObject({
  revision: z.int().nonnegative(),
  confirm: z.literal(RESET_PHRASE),
});

const JSON_COLUMNS = new Set(['content', 'labels', 'terms', 'evidence_ids', 'concept_keys', 'proposal']);
// cache_key is an internal digest of the request and carries no information for the owner.
const OMITTED_COLUMNS = new Set(['user_id', 'cache_key']);

function tidy(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (OMITTED_COLUMNS.has(key)) continue;
    if (JSON_COLUMNS.has(key) && typeof value === 'string') {
      try {
        out[key] = JSON.parse(value);
        continue;
      } catch {
        // Fall through and keep the stored text.
      }
    }
    out[key] = value;
  }
  return out;
}

export async function exportOwnerData(db: D1Database, user: string, now = new Date()) {
  const tables = [...CONTENT_TABLES, 'ai_usage', 'journal_changes'] as const;
  const results = await db.batch<Record<string, unknown>>(
    tables.map((table) =>
      db.prepare(`SELECT * FROM ${table} WHERE user_id=? ORDER BY rowid`).bind(user),
    ),
  );
  const data: Record<string, unknown[]> = {};
  tables.forEach((table, i) => {
    data[table] = results[i]!.results.map(tidy);
  });
  const revisions = (data.journal_changes as { revision: number }[]).map((r) => r.revision);
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    revision: revisions.length ? Math.max(...revisions) : 0,
    notes: [
      'Contains your own records only. It was created in this browser session and sent nowhere else.',
      'ai_usage lists accounting metadata and any cached model output. Treat the file as private.',
      'Uploaded CV files are not stored by Reroot. Only text you confirmed is included.',
    ],
    tables: data,
  };
}

const ACTIVE = "state IN ('queued','running')";

/**
 * Removes the owner's personal content in one transaction. Spend and uncertain usage stay.
 * Every statement re-checks for an active briefing run so a run that starts between the
 * caller's check and this batch makes the whole reset a no-op instead of a partial one.
 */
export function resetStatements(db: D1Database, user: string, revision: number) {
  const idle = `NOT EXISTS(SELECT 1 FROM briefing_runs WHERE user_id=?1 AND ${ACTIVE})`;
  return [
    db
      .prepare(
        `INSERT INTO journal_changes(user_id,revision,profile_edit) SELECT ?1,?2,1 WHERE ${idle}`,
      )
      .bind(user, revision + 1),
    ...CONTENT_TABLES.map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE user_id=?1 AND ${idle}`).bind(user),
    ),
    // Keep the ledger row (reservation, actual, tokens, model, price version) but drop the
    // cached model output, which can contain personal content.
    db
      .prepare(`UPDATE ai_usage SET result=NULL WHERE user_id=?1 AND ${idle}`)
      .bind(user),
  ];
}

export async function remainingContent(db: D1Database, user: string) {
  const results = await db.batch<{ n: number }>(
    CONTENT_TABLES.map((table) =>
      db.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id=?`).bind(user),
    ),
  );
  return results.reduce((sum, r) => sum + Number(r.results[0]?.n ?? 0), 0);
}
