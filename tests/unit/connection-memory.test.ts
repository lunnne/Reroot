import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, d1, migrate, migrationFiles } from '../support/d1';
import { exportOwnerData, remainingContent, resetStatements } from '../../src/worker/privacy';
import { loadJournal } from '../../src/worker/journal';
import { allProposals, buildFamilyConnections, trustedConnections, type Connection } from '../../src/shared/connections';
import type { Journal } from '../../src/shared/journal';

// SYNTHETIC data only. Real SQLite with the real migrations (including 0011) behind a D1-shaped
// adapter; no provider call, no model. Proves the durable decision, never semantic quality.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, ['owner', 'other']);
});
afterEach(() => sql.close());

const ok = (res: Response) => expect(res.status).toBe(200);
const codeOf = async (res: Response) => (await res.json<{ code: string }>()).code;
const rows = (table: string, user = 'owner') =>
  sql.prepare(`SELECT * FROM ${table} WHERE user_id=? ORDER BY rowid`).all(user) as Array<Record<string, unknown>>;
const proposalFor = (s: Journal, quote: string) =>
  allProposals(s).find((c) => c.target.kind === 'job' && c.target.quote === quote)!;

async function prepare(user = 'owner') {
  const c = as(sql, user);
  const text = ['Restaurant service: trained new kitchen staff.', 'Built Excel sheets for weekly rotas.', 'Maintained Excel budgets for a club.'];
  for (const [i, t] of text.entries())
    ok(await c.send({ action: 'fact', fact: { kind: i === 0 ? 'employment' : 'technical', mode: 'fact', text: t, quote: 'q' + i, source: 'manual' } }));
  ok(await c.send({
    action: 'job',
    job: { title: 'Memory role', company: 'Synthetic GmbH', url: 'https://jobs.example.org/memory/1', description: 'Requirements\nExperience with onboarding of new hires\nKenntnisse in Python' },
  }));
  let s = await c.state();
  const job = s.jobs[0]!;
  ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) }));
  s = await c.state();
  return { c, s, job: s.jobs[0]! };
}

describe('persisting an owner decision', () => {
  it('stores a confirmed decision with its links and shows it after reload as current', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const after = await c.state();
    expect(after.revision).toBe(s.revision + 1);
    expect(after.profileRevision).toBe(s.profileRevision);
    expect(after.connectionReviews).toHaveLength(1);
    expect(after.connectionReviews[0]).toMatchObject({ key: p.id, decision: 'confirmed', state: 'current', code: null });
    expect(after.connectionReviews[0]!.connection).toMatchObject({ status: 'confirmed', origin: 'rule', relation: p.relation });
    expect(after.connectionReviews[0]!.proposal).toMatchObject({ status: 'proposed' });
    expect(rows('connection_facts').map((r) => r.fact_id)).toEqual(p.evidence.map((e) => e.factId));
    expect(rows('connection_targets')).toHaveLength(1);
    // The facts, the job assessment and the profile are untouched.
    expect(after.facts).toEqual(s.facts);
    expect(after.jobs).toEqual(s.jobs);
    expect(trustedConnections(after.connectionReviews, after).map((x) => x.id)).toEqual([p.id]);
  });

  it('keeps a rejection, which then trusts nothing', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'rejected' }));
    const after = await c.state();
    expect(after.connectionReviews[0]).toMatchObject({ decision: 'rejected', state: 'current' });
    expect(trustedConnections(after.connectionReviews, after)).toEqual([]);
    ok(await c.send({ action: 'connection_review_clear', id: after.connectionReviews[0]!.id }));
    expect((await c.state()).connectionReviews).toEqual([]);
    expect(rows('connection_reviews')).toEqual([]);
  });

  it('stores an owner correction with lineage and refuses an unsupported or malformed one', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    const bad = await c.send({ action: 'connection_review', key: p.id, decision: 'corrected', edit: { rationale: 'Trained 40 staff as a senior trainer.' } });
    expect(bad.status).toBe(422);
    expect(await codeOf(bad)).toBe('INVALID_EDIT');
    expect(rows('connection_reviews')).toEqual([]);
    expect((await c.send({ action: 'connection_review', key: p.id, decision: 'corrected' })).status).toBe(422);
    expect((await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed', edit: { rationale: 'x' } })).status).toBe(422);
    const edit = { rationale: '식당에서 신규 직원을 가르친 경험이 온보딩과 닮았다고 생각합니다.' };
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'corrected', edit }));
    const row = (await c.state()).connectionReviews[0]!;
    expect(row).toMatchObject({ decision: 'corrected', state: 'current' });
    expect(row.connection).toMatchObject({ origin: 'owner', rationale: edit.rationale });
    expect(row.proposal).toMatchObject({ origin: 'rule', rationale: p.rationale });
  });

  it('updates the same decision in place instead of duplicating it, keeping its first revision', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const first = (await c.state()).connectionReviews[0]!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'rejected' }));
    const second = (await c.state()).connectionReviews;
    expect(second).toHaveLength(1);
    expect(second[0]).toMatchObject({ id: first.id, decision: 'rejected', createdRevision: first.createdRevision });
    expect(second[0]!.updatedRevision).toBeGreaterThan(first.updatedRevision);
    expect(rows('connection_facts')).toHaveLength(p.evidence.length);
  });

  it('refuses a key the rules do not currently propose, so a client cannot store its own text', async () => {
    const { c } = await prepare();
    const res = await c.send({ action: 'connection_review', key: 'c-forged', decision: 'confirmed' });
    expect(res.status).toBe(404);
    expect(await codeOf(res)).toBe('UNKNOWN_PROPOSAL');
    const withText = await c.send({ action: 'connection_review', key: 'c-forged', decision: 'confirmed', connection: {} });
    expect(withText.status).toBeGreaterThanOrEqual(400);
    expect(rows('connection_reviews')).toEqual([]);
  });

  it('stores an unknown proposal safely: it is never treated as proof of a skill', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Kenntnisse in Python');
    expect(p.relation).toBe('unknown');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const after = await c.state();
    expect(rows('connection_facts')).toEqual([]);
    expect(trustedConnections(after.connectionReviews, after)).toEqual([]);
  });

  it('rejects a stale revision and writes nothing', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    const res = await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }, s.revision - 1);
    expect(res.status).toBe(409);
    expect(rows('connection_reviews')).toEqual([]);
    // Two writers on the same revision: only the first wins, the second sees a conflict.
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }, s.revision));
    expect((await c.send({ action: 'connection_review', key: p.id, decision: 'rejected' }, s.revision)).status).toBe(409);
    expect((await c.state()).connectionReviews[0]!.decision).toBe('confirmed');
  });
});

describe('freshness after the owner changes something', () => {
  it('turns a decision stale, keeping its text, when the job review changes, and a new proposal appears', async () => {
    const { c, s, job } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const reviews = job.requirements.map((r) => ({ quote: r.quote, status: 'partial' as const, evidenceIds: [s.facts[0]!.id] }));
    ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews }));
    const after = await c.state();
    const row = after.connectionReviews[0]!;
    expect(row).toMatchObject({ state: 'stale', decision: 'confirmed' });
    expect(row.connection.rationale).toBe(p.rationale);
    expect(trustedConnections(after.connectionReviews, after)).toEqual([]);
    // Reconsideration is deliberate: the decision is only replaced when the owner decides again.
    const fresh = proposalFor(after, 'Experience with onboarding of new hires');
    expect(fresh.id).toBe(p.id);
    ok(await c.send({ action: 'connection_review', key: fresh.id, decision: 'confirmed' }));
    expect((await c.state()).connectionReviews[0]).toMatchObject({ state: 'current' });
  });

  it('removes the decision and its quoted text when a cited fact is deleted', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    ok(await c.send({ action: 'remove', id: p.evidence[0]!.factId }));
    const after = await c.state();
    expect(after.connectionReviews).toEqual([]);
    for (const t of ['connection_reviews', 'connection_facts', 'connection_targets']) expect(rows(t), t).toEqual([]);
    // Independent confirmed facts stay.
    expect(after.facts).toHaveLength(2);
  });

  it('removes the decision when its job is deleted', async () => {
    const { c, s, job } = await prepare();
    ok(await c.send({ action: 'connection_review', key: proposalFor(s, 'Experience with onboarding of new hires').id, decision: 'confirmed' }));
    sql.prepare('DELETE FROM opportunities WHERE user_id=? AND id=?').run('owner', job.id);
    for (const t of ['connection_reviews', 'connection_facts', 'connection_targets']) expect(rows(t), t).toEqual([]);
  });

  it('shows an inconsistent link table as invalid and not consumable, never repairing it silently', async () => {
    const { c, s } = await prepare();
    const p = proposalFor(s, 'Experience with onboarding of new hires');
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    sql.exec('DROP TRIGGER connection_fact_link_removed');
    sql.prepare('DELETE FROM connection_facts WHERE user_id=?').run('owner');
    const after = await c.state();
    expect(after.connectionReviews[0]).toMatchObject({ state: 'invalid', code: 'INCONSISTENT' });
    expect(trustedConnections(after.connectionReviews, after)).toEqual([]);
  });
});

describe('family targets', () => {
  async function withFamily(user = 'owner') {
    const c = as(sql, user);
    ok(await c.send({ action: 'fact', fact: { kind: 'technical', mode: 'fact', text: 'Built Excel sheets for weekly rotas.', quote: '', source: 'manual' } }));
    for (let n = 1; n <= 5; n += 1)
      ok(await c.send({ action: 'job', job: { title: `Family role ${n}`, company: 'Synthetic GmbH', url: `https://jobs.example.org/fam/${user}/${n}`, description: 'Requirements\nExcel is required' } }));
    let s = await c.state();
    for (const job of s.jobs)
      ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) }));
    s = await c.state();
    ok(await c.send({
      action: 'market_family_save', name: 'Excel family', relation: 'target', conceptKeys: ['excel'], terms: [],
      sampleJobIds: s.jobs.map((j) => j.id),
      observations: s.jobs.map((j) => ({ jobId: j.id, quote: 'Excel is required', kind: 'mandatory', category: 'skill', skillKey: 'excel', skillLabel: 'Excel', origin: 'owner', confirmed: true, ignored: false, reviewRevision: j.reviewRevision ?? 0 })),
      basis: { profileKey: s.profileKey, profileRevision: s.profileRevision },
    }));
    s = await c.state();
    return { c, s };
  }

  it('persists a family decision with every observation and removes it with any referenced job or the family', async () => {
    const { c, s } = await withFamily();
    const p = buildFamilyConnections(s).find((x) => x.skillKey === 'excel')!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    expect(rows('connection_targets')).toHaveLength(5);
    expect(rows('connection_reviews')[0]).toMatchObject({ target_kind: 'family', family_id: s.marketFamilies[0]!.id });
    // A SECONDARY job: not the first one.
    sql.prepare('DELETE FROM opportunities WHERE user_id=? AND id=?').run('owner', s.jobs[3]!.id);
    for (const t of ['connection_reviews', 'connection_facts', 'connection_targets']) expect(rows(t), t).toEqual([]);
  });

  it('removes a family decision when the family is deleted', async () => {
    const { c, s } = await withFamily();
    const p = buildFamilyConnections(s).find((x) => x.skillKey === 'excel')!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'corrected', edit: { rationale: 'Excel steht in mehreren Anzeigen und ich habe es genutzt.' } }));
    ok(await c.send({ action: 'market_family_delete', id: s.marketFamilies[0]!.id }));
    for (const t of ['connection_reviews', 'connection_facts', 'connection_targets']) expect(rows(t), t).toEqual([]);
  });

  it('turns stale when the family label of one secondary job changes', async () => {
    const { c, s } = await withFamily();
    const p = buildFamilyConnections(s).find((x) => x.skillKey === 'excel')!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const family = s.marketFamilies[0]!;
    ok(await c.send({
      action: 'market_family_save', id: family.id, name: family.name, relation: family.relation, conceptKeys: family.conceptKeys, terms: [],
      sampleJobIds: family.sampleJobIds,
      observations: family.observations.map((o, i) => ({ ...o, kind: i === 3 ? 'preferred' : o.kind, stale: undefined })),
      basis: { profileKey: s.profileKey, profileRevision: s.profileRevision },
    }));
    expect((await c.state()).connectionReviews[0]!.state).toBe('stale');
  });
});

describe('ownership, export, reset and migration', () => {
  it('keeps owners apart: another owner sees nothing and cannot decide or clear it', async () => {
    const a = await prepare('owner');
    const b = await prepare('other');
    const p = proposalFor(a.s, 'Experience with onboarding of new hires');
    ok(await a.c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const mine = (await a.c.state()).connectionReviews[0]!;
    expect((await b.c.state()).connectionReviews).toEqual([]);
    expect((await b.c.send({ action: 'connection_review_clear', id: mine.id })).status).toBe(404);
    // The proposal key depends on the owner's own fact and job IDs, so the same key means nothing there.
    expect((await b.c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' })).status).toBe(404);
    expect(rows('connection_reviews', 'other')).toEqual([]);
    expect(rows('connection_reviews')).toHaveLength(1);
  });

  it('exports the decision as readable JSON, and reset removes every connection table row', async () => {
    const { c, s } = await prepare();
    ok(await c.send({ action: 'connection_review', key: proposalFor(s, 'Experience with onboarding of new hires').id, decision: 'confirmed' }));
    const data = await exportOwnerData(d1(sql) as unknown as D1Database, 'owner');
    const review = data.tables.connection_reviews![0] as { content: Connection; proposal: Connection };
    expect(review.content.target).toMatchObject({ kind: 'job' });
    expect(review.proposal.origin).toBe('rule');
    expect(data.tables.connection_facts).toHaveLength(1);
    expect(data.tables.connection_targets).toHaveLength(1);
    const now = await c.state();
    d1(sql).batch(resetStatements(d1(sql) as unknown as D1Database, 'owner', now.revision) as never);
    expect(await remainingContent(d1(sql) as unknown as D1Database, 'owner')).toBe(0);
  });

  it('enforces the table rules itself, whatever the application does', () => {
    const insert = (over: Record<string, unknown>) => {
      const v = { id: 'r1', key: 'k', version: 'connection-v2', decision: 'confirmed', origin: 'rule', proposed_origin: 'rule', target_kind: 'job', family_id: null, skill_key: 'excel', relation: 'direct', strength: 'moderate', ...over };
      sql.prepare(`INSERT INTO connection_reviews(user_id,id,key,version,decision,origin,proposed_origin,target_kind,family_id,skill_key,relation,strength,profile_key,profile_revision,content,proposal,created_revision,updated_revision,created_at)
        VALUES('owner',?,?,?,?,?,?,?,?,?,?,?,'p',0,'{}','{}',1,1,'t')`).run(v.id, v.key, v.version, v.decision, v.origin, v.proposed_origin, v.target_kind, v.family_id as string | null, v.skill_key, v.relation, v.strength as string | null);
    };
    expect(() => insert({ decision: 'corrected', origin: 'rule' })).toThrow();
    expect(() => insert({ decision: 'confirmed', origin: 'owner' })).toThrow();
    expect(() => insert({ proposed_origin: 'owner' })).toThrow();
    expect(() => insert({ relation: 'gap', strength: 'weak' })).toThrow();
    expect(() => insert({ relation: 'direct', strength: null })).toThrow();
    expect(() => insert({ target_kind: 'family', family_id: null })).toThrow();
    expect(() => insert({ target_kind: 'family', family_id: 'missing' })).toThrow();
    expect(() => insert({})).not.toThrow();
    expect(() => insert({ id: 'r2' })).toThrow();
  });

  it('adds only new tables to a populated 0010 database and keeps every existing row', async () => {
    const old = new DatabaseSync(':memory:');
    migrate(old, migrationFiles().filter((n) => n < '0011'));
    addUsers(old, ['owner']);
    old.prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)').run('owner', 'f1', JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', kind: 'project', mode: 'fact', text: 'Old fact.', quote: '', source: 'manual' }));
    old.prepare('INSERT INTO journal_changes(user_id,revision,profile_edit) VALUES(?,?,?)').run('owner', 1, 1);
    const tables = ['career_facts', 'journal_changes', 'users'];
    const snapshot = tables.map((t) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
    old.exec(readFileSync('migrations/0011_connection_memory.sql', 'utf8'));
    expect(tables.map((t) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all())).toEqual(snapshot);
    // The current code also reads the later CV Studio tables, so bring the database up to date.
    old.exec(readFileSync('migrations/0012_cv_studio.sql', 'utf8'));
    old.exec(readFileSync('migrations/0013_application_materials.sql', 'utf8'));
    old.exec(readFileSync('migrations/0014_professional_profile.sql', 'utf8'));
    old.exec(readFileSync('migrations/0015_interview_intelligence.sql', 'utf8'));
    old.exec(readFileSync('migrations/0016_application_communication.sql', 'utf8'));
    const state = await loadJournal(d1(old) as unknown as D1Database, 'owner', {});
    expect(state.facts).toHaveLength(1);
    expect(state.connectionReviews).toEqual([]);
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(old.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
    old.close();
  });
});
