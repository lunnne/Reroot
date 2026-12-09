import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, d1, migrate, migrationFiles } from '../support/d1';
import { loadJournal } from '../../src/worker/journal';
import { exportOwnerData, CONTENT_TABLES } from '../../src/worker/privacy';
import { hides, toCorrections, toRoleFamily, storedFamilyId, familyUiId } from '../../src/shared/memory';
import { summarize } from '../../src/shared/market';
import type { Journal } from '../../src/shared/journal';

// SYNTHETIC data only. Real SQLite with the real migrations behind a D1-shaped adapter. These
// tests prove persistence, ownership, freshness and deletion rules. They prove nothing about the
// semantic quality of any proposal.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, ['owner', 'other']);
});
afterEach(() => sql.close());

const WORK = 'Restaurant service: trained new staff and wrote shift checklists.';
const ok = (res: Response) => expect(res.status).toBe(200);
const code = async (res: Response): Promise<string> => {
  const body: { code: string } = await res.json();
  return body.code;
};

async function owner(user = 'owner') {
  const c = as(sql, user);
  ok(await c.send({ action: 'fact', fact: { kind: 'employment', mode: 'fact', text: WORK, quote: '', source: 'manual' } }));
  ok(await c.send({ action: 'job', job: { title: 'Synthetic role A', company: 'Synthetic GmbH', url: 'https://jobs.example.org/a', description: 'Requirements\nSQL required.\nExperience with onboarding of new hires.' } }));
  ok(await c.send({ action: 'job', job: { title: 'Synthetic role B', company: 'Synthetic GmbH', url: 'https://jobs.example.org/b', description: 'Requirements\nExcel required.' } }));
  const s = await c.state();
  for (const job of s.jobs)
    ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown' as const, evidenceIds: [] })) }));
  return { c, s: await c.state() };
}
const jobA = (s: Journal) => s.jobs.find((j) => j.title.endsWith('A'))!;
const jobB = (s: Journal) => s.jobs.find((j) => j.title.endsWith('B'))!;
const basis = (s: Journal) => ({ profileKey: s.profileKey, profileRevision: s.profileRevision });

const unknownItem = (s: Journal, over: object = {}) => ({
  id: 'u1', status: 'unknown', text: 'Outcome is not recorded.', source: { type: 'fact', id: s.facts[0]!.id },
  quote: null, factIds: [], skillKey: null, skillLabel: null, dimension: 'outcome',
  explanation: 'Unknown.', limitation: '', followUp: 'What changed because of the work?', ...over,
});
const observed = (s: Journal, over: object = {}) => ({
  id: 'o1', status: 'observed', text: 'trained new staff', source: { type: 'fact', id: s.facts[0]!.id },
  quote: 'trained new staff', factIds: [], skillKey: null, skillLabel: null, dimension: null,
  explanation: 'The owner wrote it.', limitation: 'Scope unknown.', followUp: '', ...over,
});
const reject = (s: Journal, item: object) => ({ action: 'identity_reject', item, basis: basis(s) });
const confirm = (s: Journal, item: object, text: string, kind = 'achievement') => ({
  action: 'identity_confirm', item, basis: basis(s), kind, text, reviewed: true,
});

const family = (s: Journal, over: object = {}) => ({
  action: 'market_family_save', name: 'Onboarding roles', relation: 'target', conceptKeys: ['onboarding-training'],
  terms: [{ text: 'Onboarding Specialist', language: 'en', origin: 'owner', confirmed: true }, { text: 'Einarbeitung', language: 'de', origin: 'rule', confirmed: false }],
  sampleJobIds: [jobA(s).id],
  observations: [{ jobId: jobA(s).id, quote: 'SQL required.', kind: 'mandatory', category: 'skill', skillKey: 'sql', skillLabel: 'SQL', origin: 'owner', confirmed: true, ignored: false, reviewRevision: jobA(s).reviewRevision ?? 0 }],
  basis: basis(s), ...over,
});

describe('identity reviews', () => {
  it('stores a confirmation with its fact in one commit and reopens it after a reload', async () => {
    const { c, s } = await owner();
    ok(await c.send(confirm(s, observed(s), 'trained new staff', 'achievement')));
    const reopened = await as(sql, 'owner').state();
    expect(reopened.identityReviews).toHaveLength(1);
    const fact = reopened.facts.find((f) => f.source === 'interview')!;
    expect(reopened.identityReviews[0]).toMatchObject({ decision: 'confirmed', status: 'observed', factId: fact.id, source: { type: 'fact', id: s.facts[0]!.id }, quote: 'trained new staff', current: true, version: 'identity-v1' });
    expect(reopened.revision).toBe(s.revision + 1);
  });

  it('marks an edited sentence as a correction and keeps only the owner wording as the fact', async () => {
    const { c, s } = await owner();
    ok(await c.send(confirm(s, observed(s), 'I trained new restaurant staff.')));
    const after = await c.state();
    expect(after.identityReviews[0]!.decision).toBe('corrected');
    expect(after.facts.find((f) => f.source === 'interview')!.text).toBe('I trained new restaurant staff.');
    expect(JSON.stringify(sql.prepare('SELECT content FROM career_facts').all())).not.toContain('The owner wrote it.');
  });

  it('persists a rejection so the same proposal does not return, and a skipped question likewise', async () => {
    const { c, s } = await owner();
    ok(await c.send(reject(s, observed(s))));
    ok(await c.send(reject(await c.state(), unknownItem(s))));
    const after = await as(sql, 'owner').state();
    expect(after.identityReviews.map((r) => r.decision)).toEqual(['rejected', 'rejected']);
    expect(after.identityReviews.every((r) => r.factId === null)).toBe(true);
    const item = identityItemOf(observed(s));
    expect(hides(after.identityReviews, item)).toBe(true);
    expect(after.facts).toHaveLength(1);
  });

  it('lets a changed source bring a rejected proposal back, and allows intentional reconsideration', async () => {
    const { c, s } = await owner();
    ok(await c.send(reject(s, observed(s))));
    let state = await c.state();
    expect(hides(state.identityReviews, identityItemOf(observed(s)))).toBe(true);
    // Same quote, different surrounding text: the evidence changed, so the rejection stops hiding it.
    ok(await c.send({ action: 'fact', id: s.facts[0]!.id, fact: { kind: 'employment', mode: 'fact', text: WORK + ' Also onboarding buddy.', quote: '', source: 'manual' } }));
    state = await c.state();
    expect(state.identityReviews[0]!.current).toBe(false);
    expect(hides(state.identityReviews, identityItemOf(observed(state)))).toBe(false);
    // Reconsidering on purpose removes the old rejection.
    ok(await c.send({ action: 'identity_review_clear', id: state.identityReviews[0]!.id }));
    expect((await c.state()).identityReviews).toEqual([]);
  });

  it('turns a rejection into a confirmation without a second review row', async () => {
    const { c, s } = await owner();
    ok(await c.send(reject(s, observed(s))));
    ok(await c.send(confirm(await c.state(), observed(s), 'trained new staff')));
    const after = await c.state();
    expect(after.identityReviews).toHaveLength(1);
    expect(after.identityReviews[0]).toMatchObject({ decision: 'confirmed' });
  });

  it('refuses a second decision on a settled proposal and cannot clear a confirmation', async () => {
    const { c, s } = await owner();
    ok(await c.send(confirm(s, observed(s), 'trained new staff')));
    const s2 = await c.state();
    expect(await code(await c.send(confirm(s2, observed(s), 'Another wording of it.')))).toBe('ALREADY_CONFIRMED');
    expect(await code(await c.send(reject(s2, observed(s))))).toBe('ALREADY_CONFIRMED');
    expect(await code(await c.send({ action: 'identity_review_clear', id: s2.identityReviews[0]!.id }))).toBe('REVIEW_CONFIRMED');
  });

  it('never stores an unknown or an aspiration as evidence of ability', async () => {
    const { c, s } = await owner();
    expect(await code(await c.send(confirm(s, unknownItem(s), 'It worked.')))).toBe('IDENTITY_NOT_CONFIRMABLE');
    const aspiration = { ...observed(s), id: 'a1', status: 'aspiration', explanation: '' };
    expect(await code(await c.send(confirm(s, aspiration, 'I want to do this.', 'employment')))).toBe('INVALID_IDENTITY');
    ok(await c.send(confirm(s, aspiration, 'I want to do this.', 'interest')));
    const after = await c.state();
    expect(after.facts.find((f) => f.source === 'interview')!.mode).toBe('explore');
    expect(after.identityReviews[0]).toMatchObject({ status: 'aspiration', decision: 'corrected' });
  });

  it('refuses stale, altered and foreign items and stores nothing', async () => {
    const { c, s } = await owner();
    const other = await owner('other');
    expect(await code(await c.send({ ...reject(s, observed(s)), basis: { ...basis(s), profileRevision: 99 } }))).toBe('IDENTITY_STALE');
    expect(await code(await c.send(reject(s, observed(s, { quote: 'trained all staff' }))))).toBe('INVALID_IDENTITY');
    expect(await code(await c.send(reject(s, observed(s, { source: { type: 'fact', id: other.s.facts[0]!.id } }))))).toBe('INVALID_IDENTITY');
    expect((await c.state()).identityReviews).toEqual([]);
    expect((await other.c.state()).identityReviews).toEqual([]);
  });

  it('does not let another owner read, clear or collide with a review', async () => {
    const { c, s } = await owner();
    const other = await owner('other');
    ok(await c.send(reject(s, observed(s))));
    const id = (await c.state()).identityReviews[0]!.id;
    expect(await code(await other.c.send({ action: 'identity_review_clear', id }))).toBe('NOT_FOUND');
    expect((await other.c.state()).identityReviews).toEqual([]);
    expect(sql.prepare('SELECT count(*) AS n FROM identity_reviews').get()).toEqual({ n: 1 });
  });

  it('removes a review with the fact it created and with the fact it cites, but keeps a turn-based rejection', async () => {
    const { c, s } = await owner();
    ok(await c.send({ action: 'turn', question: 'Q1?', answer: 'I wrote a checklist for the team.', skipped: false }));
    const withTurn = await c.state();
    const turn = withTurn.turns[0]!;
    ok(await c.send(confirm(withTurn, observed(withTurn), 'trained new staff')));
    const turnItem = observed(withTurn, { id: 't1', source: { type: 'turn', id: turn.id }, quote: 'wrote a checklist', text: 'wrote a checklist' });
    ok(await c.send(reject(await c.state(), turnItem)));
    expect((await c.state()).identityReviews).toHaveLength(2);
    // Removing the created fact removes its confirmation (FK cascade).
    const created = (await c.state()).facts.find((f) => f.source === 'interview')!;
    ok(await c.send({ action: 'remove', id: created.id }));
    let state = await c.state();
    expect(state.identityReviews.map((r) => r.decision)).toEqual(['rejected']);
    // The turn-based rejection survives; removing the cited fact would delete reviews that quote it.
    ok(await c.send(reject(state, observed(state, { id: 'f2' }))));
    expect((await c.state()).identityReviews).toHaveLength(2);
    ok(await c.send({ action: 'remove', id: s.facts[0]!.id }));
    state = await c.state();
    expect(state.identityReviews.map((r) => r.source.type)).toEqual(['turn']);
    expect(JSON.stringify(sql.prepare('SELECT quote FROM identity_reviews').all())).not.toContain('trained new staff');
  });

  it('commits the fact, the review and the revision together or not at all', async () => {
    const { c, s } = await owner();
    sql.exec("CREATE TRIGGER block BEFORE INSERT ON identity_reviews BEGIN SELECT RAISE(ABORT,'blocked'); END");
    const res = await c.send(confirm(s, observed(s), 'trained new staff'));
    expect(res.status).toBe(400);
    sql.exec('DROP TRIGGER block');
    const after = await c.state();
    expect(after.facts).toHaveLength(1);
    expect(after.revision).toBe(s.revision);
    expect(after.identityReviews).toEqual([]);
  });

  it('refuses a stale journal revision', async () => {
    const { c, s } = await owner();
    const res = await c.send(reject(s, observed(s)), s.revision - 1);
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('STALE_REVISION');
  });

  it('leaves earlier facts without invented review history', async () => {
    const { s } = await owner();
    expect(s.identityReviews).toEqual([]);
    expect(s.facts).toHaveLength(1);
  });
});

function identityItemOf(raw: object) {
  return raw as Parameters<typeof hides>[1];
}

describe('market memory', () => {
  it('saves a family with a server-issued ID, terms, sample and corrections and reopens it', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    const row = (await as(sql, 'owner').state()).marketFamilies[0]!;
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row).toMatchObject({ name: 'Onboarding roles', relation: 'target', conceptKeys: ['onboarding-training'], sampleJobIds: [jobA(s).id] });
    expect(row.terms.map((t) => [t.text, t.confirmed, t.origin])).toEqual([['Onboarding Specialist', true, 'owner'], ['Einarbeitung', false, 'rule']]);
    expect(row.observations[0]).toMatchObject({ quote: 'SQL required.', skillKey: 'sql', confirmed: true, stale: false });
    const stored = sql.prepare('SELECT job_review_revision FROM market_observations').get() as { job_review_revision: number };
    expect(stored.job_review_revision).toBe(jobA(s).reviewRevision);
  });

  it('reuses the stored family for the preview with stable IDs and a stored-to-UI adapter', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    const row = (await c.state()).marketFamilies[0]!;
    const ui = toRoleFamily(row);
    expect(ui.id).toBe(familyUiId(row.id));
    expect(storedFamilyId(ui.id)).toBe(row.id);
    expect(storedFamilyId('onboarding-training')).toBeUndefined();
    expect(toCorrections(row).get(`${jobA(s).id}\nSQL required.`)).toMatchObject({ skillKey: 'sql', category: 'skill' });
    const summary = summarize({ jobs: s.jobs, profileKey: s.profileKey, profileRevision: s.profileRevision }, new Set(row.sampleJobIds), ui, toCorrections(row));
    expect(summary.familyId).toBe(ui.id);
    expect(summary.skills.find((r) => r.key === 'sql')?.examples[0]?.confirmed).toBe(true);
  });

  it('updates the same family in place and replaces its children', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    const id = (await c.state()).marketFamilies[0]!.id;
    ok(await c.send(family(await c.state(), { id, name: 'Renamed roles', terms: [], observations: [], sampleJobIds: [jobA(s).id, jobB(s).id] })));
    const row = (await c.state()).marketFamilies;
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ id, name: 'Renamed roles', terms: [], observations: [] });
    expect(row[0]!.sampleJobIds).toHaveLength(2);
    expect(row[0]!.updatedRevision).toBeGreaterThan(row[0]!.createdRevision);
  });

  it('keeps custom names collision-free but allows the same concept under different names', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    expect(await code(await c.send(family(await c.state(), { name: 'ONBOARDING ROLES' })))).toBe('DUPLICATE_FAMILY');
    ok(await c.send(family(await c.state(), { name: 'Onboarding, second view', terms: [], observations: [] })));
    expect((await c.state()).marketFamilies).toHaveLength(2);
  });

  it('rejects foreign jobs, invented or out-of-sample quotes and bad terms, and stores nothing', async () => {
    const { c, s } = await owner();
    const other = await owner('other');
    const bad = async (over: object, expected: string) => {
      const res = await c.send(family(s, over));
      expect(await code(res), JSON.stringify(over)).toBe(expected);
    };
    await bad({ sampleJobIds: [other.s.jobs[0]!.id] }, 'INVALID_SAMPLE');
    await bad({ sampleJobIds: [jobA(s).id, jobA(s).id] }, 'INVALID_SAMPLE');
    const obs = (o: object) => ({ jobId: jobA(s).id, quote: 'SQL required.', kind: 'mandatory', category: 'skill', skillKey: 'sql', skillLabel: 'SQL', origin: 'owner', confirmed: true, ignored: false, reviewRevision: jobA(s).reviewRevision ?? 0, ...o });
    await bad({ observations: [obs({ quote: 'Python required.' })] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({ jobId: jobB(s).id, quote: 'Excel required.' })] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({}), obs({})] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({ origin: 'owner', confirmed: false })] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({ origin: 'model', confirmed: true })] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({ category: 'credential' })] }, 'INVALID_OBSERVATION');
    await bad({ observations: [obs({ skillLabel: 'mail me: a@example.org' })] }, 'INVALID_OBSERVATION');
    await bad({ terms: [{ text: 'owner@example.org', language: 'en', origin: 'owner', confirmed: true }] }, 'INVALID_TERM');
    await bad({ terms: [{ text: 'female trainer', language: 'en', origin: 'owner', confirmed: true }] }, 'INVALID_TERM');
    await bad({ terms: [{ text: 'trained new staff and wrote', language: 'en', origin: 'owner', confirmed: true }] }, 'INVALID_TERM');
    await bad({ terms: [{ text: 'Same', language: 'en', origin: 'owner', confirmed: true }, { text: 'same', language: 'en', origin: 'owner', confirmed: true }] }, 'INVALID_TERM');
    await bad({ terms: [{ text: 'Model term', language: 'en', origin: 'model', confirmed: true }] }, 'INVALID_TERM');
    await bad({ name: 'Call me at owner@example.org' }, 'INVALID_FAMILY');
    await bad({ basis: { ...basis(s), profileRevision: 99 } }, 'MARKET_STALE');
    await bad({ id: '11111111-1111-4111-8111-111111111111' }, 'NOT_FOUND');
    expect((await c.state()).marketFamilies).toEqual([]);
    expect(sql.prepare('SELECT count(*) AS n FROM market_terms').get()).toEqual({ n: 0 });
  });

  it('preserves an unconfirmed proposal as a proposal and an explicit ignore as an owner decision', async () => {
    const { c, s } = await owner();
    const lines = jobA(s).requirements.map((r) => r.quote);
    ok(await c.send(family(s, {
      observations: [
        { jobId: jobA(s).id, quote: lines[0], kind: 'mandatory', category: 'skill', skillKey: 'sql', skillLabel: 'SQL', origin: 'fixture', confirmed: false, ignored: false, reviewRevision: jobA(s).reviewRevision ?? 0 },
        { jobId: jobA(s).id, quote: lines[1], kind: 'preferred', category: 'unclear', skillKey: null, skillLabel: null, origin: 'owner', confirmed: true, ignored: true, reviewRevision: jobA(s).reviewRevision ?? 0 },
      ],
    })));
    const row = (await c.state()).marketFamilies[0]!;
    expect(row.observations.map((o) => [o.origin, o.confirmed, o.ignored])).toEqual([['fixture', false, false], ['owner', true, true]]);
    const corrections = toCorrections(row);
    expect(corrections.size).toBe(1);
    expect([...corrections.values()][0]).toMatchObject({ ignore: true });
  });

  it('excludes a stale observation, then lets the owner revalidate it explicitly', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    let row = (await c.state()).marketFamilies[0]!;
    expect(row.observations[0]!.stale).toBe(false);
    // Re-reviewing the job moves its review revision.
    const now = await c.state();
    const job = jobA(now);
    ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'met' as const, evidenceIds: [now.facts[0]!.id] })) }));
    row = (await c.state()).marketFamilies[0]!;
    expect(row.observations[0]!.stale).toBe(true);
    expect(toCorrections(row).size).toBe(0);
    ok(await c.send({ action: 'market_revalidate', id: row.id, items: [{ jobId: jobA(s).id, quote: 'SQL required.' }] }));
    row = (await c.state()).marketFamilies[0]!;
    expect(row.observations[0]).toMatchObject({ stale: false, skillKey: 'sql', confirmed: true });
    expect(toCorrections(row).size).toBe(1);
  });

  it('drops an observation on revalidation when its quote no longer exists, and says so by removing it', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    const state = await c.state();
    const job = jobA(state);
    const edited = { ...job, requirements: job.requirements.filter((r) => r.quote !== 'SQL required.') };
    sql.prepare('UPDATE opportunities SET content=? WHERE id=?').run(JSON.stringify(edited), job.id);
    ok(await c.send({ action: 'market_revalidate', id: state.marketFamilies[0]!.id, items: [{ jobId: jobA(s).id, quote: 'SQL required.' }] }));
    expect((await c.state()).marketFamilies[0]!.observations).toEqual([]);
  });

  it('removes a family with its terms, sample and observations in one step', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    const id = (await c.state()).marketFamilies[0]!.id;
    ok(await c.send({ action: 'market_family_delete', id }));
    expect((await c.state()).marketFamilies).toEqual([]);
    for (const t of ['market_terms', 'market_sample_jobs', 'market_observations', 'market_role_families'])
      expect(sql.prepare(`SELECT count(*) AS n FROM ${t}`).get(), t).toEqual({ n: 0 });
    expect(await code(await c.send({ action: 'market_family_delete', id }))).toBe('NOT_FOUND');
  });

  it('removes dependent rows when a job is removed, leaving the family and its terms', async () => {
    const { c, s } = await owner();
    ok(await c.send(family(s)));
    sql.prepare('DELETE FROM opportunities WHERE user_id=? AND id=?').run('owner', jobA(s).id);
    const row = (await c.state()).marketFamilies[0]!;
    expect(row.sampleJobIds).toEqual([]);
    expect(row.observations).toEqual([]);
    expect(row.terms).toHaveLength(2);
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('isolates owners: foreign families cannot be read, replaced or deleted', async () => {
    const { c, s } = await owner();
    const other = await owner('other');
    ok(await c.send(family(s)));
    const id = (await c.state()).marketFamilies[0]!.id;
    expect((await other.c.state()).marketFamilies).toEqual([]);
    expect(await code(await other.c.send(family(other.s, { id })))).toBe('NOT_FOUND');
    expect(await code(await other.c.send({ action: 'market_family_delete', id }))).toBe('NOT_FOUND');
    expect(await code(await other.c.send({ action: 'market_revalidate', id, items: [{ jobId: jobA(s).id, quote: 'SQL required.' }] }))).toBe('NOT_FOUND');
    // The same name is free for the other owner: names are unique per owner.
    ok(await other.c.send(family(other.s)));
    expect((await c.state()).marketFamilies).toHaveLength(1);
  });

  it('enforces the family limit', async () => {
    const { c, s } = await owner();
    for (let i = 0; i < 20; i += 1) ok(await c.send(family(await c.state(), { name: `Family ${i}`, terms: [], observations: [] })));
    expect(await code(await c.send(family(await c.state(), { name: 'One too many', terms: [], observations: [] })))).toBe('FAMILY_LIMIT');
    expect(s.marketFamilies).toEqual([]);
  });

  it('commits a save as one transaction', async () => {
    const { c, s } = await owner();
    sql.exec("CREATE TRIGGER block BEFORE INSERT ON market_observations BEGIN SELECT RAISE(ABORT,'blocked'); END");
    expect((await c.send(family(s))).status).toBe(400);
    sql.exec('DROP TRIGGER block');
    const after = await c.state();
    expect(after.marketFamilies).toEqual([]);
    expect(after.revision).toBe(s.revision);
    expect(sql.prepare('SELECT count(*) AS n FROM market_role_families').get()).toEqual({ n: 0 });
  });

  it('ignores a client-supplied review version or source metadata', async () => {
    const { c, s } = await owner();
    const withExtra = family(s, { observations: [{ ...(family(s).observations as object[])[0], jobReviewRevision: 99, host: 'evil.example' }] });
    expect((await c.send(withExtra)).status).toBe(400);
  });
});

describe('export, reset and the spend ledger', () => {
  it('exports and resets the new tables and leaves the ledger alone', async () => {
    const { c, s } = await owner();
    ok(await c.send(reject(s, observed(s))));
    ok(await c.send(family(await c.state())));
    sql.prepare("INSERT INTO ai_usage(id,user_id,created_at,model,price_version,task,cache_key,reservation,actual) VALUES('u','owner','t','m','p','insights','k',100,50)").run();
    const data = await exportOwnerData(d1(sql) as unknown as D1Database, 'owner');
    for (const t of ['identity_reviews', 'market_role_families', 'market_terms', 'market_sample_jobs', 'market_observations']) {
      expect(CONTENT_TABLES).toContain(t);
      expect(data.tables[t]!.length, t).toBeGreaterThan(0);
    }
    expect(data.tables.market_role_families![0]).toMatchObject({ concept_keys: ['onboarding-training'] });
    expect(data.tables.identity_reviews![0]).not.toHaveProperty('user_id');
    const state = await c.state();
    const res = await c.post('/reset', { revision: state.revision, confirm: 'DELETE MY REROOT DATA' });
    expect(res.status).toBe(200);
    for (const t of CONTENT_TABLES) expect(sql.prepare(`SELECT count(*) AS n FROM ${t}`).get(), t).toEqual({ n: 0 });
    expect(sql.prepare('SELECT actual FROM ai_usage').get()).toEqual({ actual: 50 });
  });
});

describe('migration', () => {
  const names = migrationFiles();
  const last = '0009_intelligence_memory.sql';
  it('adds only new tables to a populated 0008 database and keeps every existing row', async () => {
    const old = new DatabaseSync(':memory:');
    migrate(old, names.filter((n) => n < last));
    addUsers(old, ['owner']);
    old.prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)').run('owner', 'f1', JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', kind: 'project', mode: 'fact', text: 'Old fact.', quote: '', source: 'manual' }));
    old.prepare('INSERT INTO interview_turns(user_id,id,content) VALUES(?,?,?)').run('owner', 't1', '{"id":"t1","question":"q","answer":"a","skipped":false}');
    old.prepare('INSERT INTO journal_changes(user_id,revision,profile_edit) VALUES(?,?,?)').run('owner', 1, 1);
    old.prepare("INSERT INTO ai_usage(id,user_id,created_at,model,price_version,task,cache_key,reservation,actual) VALUES('u','owner','t','m','p','insights','k',100,50)").run();
    const before = (t: string) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all();
    const snapshot = ['career_facts', 'interview_turns', 'journal_changes', 'ai_usage', 'users'].map(before);
    old.exec(readFileSync('migrations/' + last, 'utf8'));
    expect(['career_facts', 'interview_turns', 'journal_changes', 'ai_usage', 'users'].map(before)).toEqual(snapshot);
    // Later migrations only add; the journal needs all of them to be readable.
    for (const n of names.filter((x) => x > last)) old.exec(readFileSync('migrations/' + n, 'utf8'));
    const state = await loadJournal(d1(old) as unknown as D1Database, 'owner', {});
    expect(state.facts).toHaveLength(1);
    expect(state.identityReviews).toEqual([]);
    expect(state.marketFamilies).toEqual([]);
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(old.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
    old.close();
  });

  it('creates a clean database with the five tables and no violations', () => {
    const tables = (sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    for (const t of ['identity_reviews', 'market_role_families', 'market_terms', 'market_sample_jobs', 'market_observations']) expect(tables).toContain(t);
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('refuses rows that break the schema rules', () => {
    sql.prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)').run('owner', 'f1', '{}');
    const insert = (status: string, decision: string, fact: string | null) =>
      sql.prepare("INSERT INTO identity_reviews(user_id,id,status,decision,source_type,source_id,slot,quote,source_hash,fact_id,version,profile_key,profile_revision,content,created_revision,created_at) VALUES('owner',?,?,?,'fact','f1','', 'q',?,?,'v','k',0,'{}',1,'t')")
        .run(crypto.randomUUID(), status, decision, 'a'.repeat(64), fact);
    expect(() => insert('unknown', 'confirmed', 'f1')).toThrow();
    expect(() => insert('observed', 'confirmed', null)).toThrow();
    expect(() => insert('observed', 'rejected', 'f1')).toThrow();
    expect(() => insert('observed', 'confirmed', 'missing-fact')).toThrow();
    expect(() => insert('observed', 'rejected', null)).not.toThrow();
  });
});
