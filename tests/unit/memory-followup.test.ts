import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, d1, migrate, migrationFiles } from '../support/d1';
import { exportOwnerData } from '../../src/worker/privacy';
import { hides, trustedReviews } from '../../src/shared/memory';
import type { IdentityItem } from '../../src/shared/identity';
import type { Journal } from '../../src/shared/journal';
import { item as makeItem } from '../eval/identity';

// SYNTHETIC data only. Regression cases for the PM review of PR #35: the evidence chain of a
// multi-fact interpretation, and market labels made against a job review that has since changed.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, ['owner', 'other']);
});
afterEach(() => sql.close());

const ok = (res: Response) => expect(res.status).toBe(200);
const code = async (res: Response): Promise<string> => {
  const body: { code: string } = await res.json();
  return body.code;
};
const ANSWER = 'I wrote a one-page checklist that the team kept using.';
const basis = (s: Journal) => ({ profileKey: s.profileKey, profileRevision: s.profileRevision });

async function prepare(user = 'owner') {
  const c = as(sql, user);
  for (const text of ['Restaurant service: trained new staff.', 'Kitchen lead: wrote shift plans for the team.'])
    ok(await c.send({ action: 'fact', fact: { kind: 'employment', mode: 'fact', text, quote: '', source: 'manual' } }));
  ok(await c.send({ action: 'turn', question: 'Q?', answer: ANSWER, skipped: false }));
  const s = await c.state();
  return { c, s, f1: s.facts[0]!.id, f2: s.facts[1]!.id, turn: s.turns[0]!.id };
}
const interpretation = (turn: string, factIds: string[], over: Partial<IdentityItem> = {}): IdentityItem =>
  makeItem({
    id: 'i1', status: 'interpretation', text: '체크리스트 경험은 온보딩과 연결될 수 있습니다.',
    source: { type: 'turn', id: turn }, quote: 'wrote a one-page checklist that the team kept using',
    factIds, skillKey: 'onboarding', skillLabel: '온보딩', dimension: 'action',
    explanation: '팀이 쓴 체크리스트가 있습니다.', limitation: '교육 전체를 맡았는지는 알 수 없습니다.', ...over,
  });
const reject = (s: Journal, item: IdentityItem) => ({ action: 'identity_reject', item, basis: basis(s) });
const confirm = (s: Journal, item: IdentityItem) => ({
  action: 'identity_confirm', item, basis: basis(s), kind: 'achievement', text: '체크리스트를 만들어 신규 직원 교육에 썼습니다.', reviewed: true,
});
const rows = (c: ReturnType<typeof as>) => c.state().then((s) => s.identityReviews);

describe('identity evidence chain', () => {
  it('keeps every cited fact with a fingerprint and returns it after a reload and in the export', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    ok(await c.send(confirm(s, interpretation(turn, [f1, f2]))));
    const [review] = await rows(as(sql, 'owner'));
    expect(review).toMatchObject({ status: 'interpretation', current: true, evidenceRecorded: true });
    expect(review!.evidence).toEqual([{ factId: f1, current: true }, { factId: f2, current: true }]);
    const raw = JSON.stringify(sql.prepare('SELECT content FROM identity_reviews').all());
    expect(raw).toContain(f1);
    expect(raw).toContain(f2);
    const data = await exportOwnerData(d1(sql) as unknown as D1Database, 'owner');
    expect(JSON.stringify(data.tables.identity_reviews)).toContain(f2);
  });

  it('treats a different evidence set as a different proposal for suppression and storage', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    ok(await c.send(reject(s, interpretation(turn, [f1, f2]))));
    const state = await c.state();
    expect(hides(state.identityReviews, interpretation(turn, [f2, f1]))).toBe(true); // order does not matter
    expect(hides(state.identityReviews, interpretation(turn, [f1]))).toBe(false);
    ok(await c.send(reject(state, interpretation(turn, [f1]))));
    expect(await rows(c)).toHaveLength(2);
  });

  it('stops hiding when a secondary cited fact is edited, and when the rule version changed', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    const item = interpretation(turn, [f1, f2]);
    ok(await c.send(reject(s, item)));
    expect(hides(await rows(c), item)).toBe(true);
    const second = s.facts.find((f) => f.id === f2)!;
    ok(await c.send({ action: 'fact', id: f2, fact: { kind: second.kind, mode: second.mode, text: 'Kitchen lead: planned purchasing.', quote: '', source: second.source } }));
    let [review] = await rows(c);
    expect(review!.current).toBe(false);
    expect(review!.evidence.map((e) => e.current)).toEqual([true, false]);
    expect(hides(await rows(c), item)).toBe(false);
    // A review written under another rule version no longer counts either.
    const fresh = await prepare('other');
    ok(await fresh.c.send(reject(fresh.s, interpretation(fresh.turn, [fresh.f1, fresh.f2]))));
    sql.prepare("UPDATE identity_reviews SET version='identity-v0' WHERE user_id='other'").run();
    [review] = await rows(fresh.c);
    expect(review!.current).toBe(false);
  });

  it('removes a review, JSON references included, when any cited fact is deleted', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    ok(await c.send(confirm(s, interpretation(turn, [f1, f2]))));
    ok(await c.send(reject(await c.state(), interpretation(turn, [f1]))));
    expect(await rows(c)).toHaveLength(2);
    ok(await c.send({ action: 'remove', id: f2 }));
    const left = await c.state();
    // The review that cited f2 is gone; the one that cites only f1 stays.
    expect(left.identityReviews).toHaveLength(1);
    expect(left.identityReviews[0]!.evidence.map((e) => e.factId)).toEqual([f1]);
    expect(JSON.stringify(sql.prepare('SELECT * FROM identity_reviews').all())).not.toContain(f2);
    // The owner-confirmed fact is the owner's own sentence. It stays until the owner removes it.
    expect(left.facts.some((f) => f.source === 'interview')).toBe(true);
  });

  it('keeps the confirmed fact when a cited fact is deleted, and removes both only on reset', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    ok(await c.send(confirm(s, interpretation(turn, [f1, f2]))));
    const created = (await c.state()).facts.find((f) => f.source === 'interview')!;
    ok(await c.send({ action: 'remove', id: f2 }));
    const left = await c.state();
    expect(left.identityReviews).toEqual([]);
    expect(left.facts.some((f) => f.id === created.id)).toBe(true);
    const res = await c.post('/reset', { revision: left.revision, confirm: 'DELETE MY REROOT DATA' });
    expect(res.status).toBe(200);
    for (const t of ['identity_reviews', 'career_facts']) expect(sql.prepare(`SELECT count(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
  });

  it('isolates owners: foreign facts are refused and another owner\'s deletion changes nothing', async () => {
    const a = await prepare('owner');
    const b = await prepare('other');
    expect(await code(await a.c.send(reject(a.s, interpretation(a.turn, [a.f1, b.f1]))))).toBe('INVALID_IDENTITY');
    ok(await b.c.send(reject(b.s, interpretation(b.turn, [b.f1, b.f2]))));
    ok(await a.c.send({ action: 'remove', id: a.f2 }));
    expect(await rows(b.c)).toHaveLength(1);
    expect((await rows(b.c))[0]!.current).toBe(true);
  });

  it('invents no evidence for a review written before it was recorded', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    ok(await c.send(reject(s, interpretation(turn, [f1, f2]))));
    sql.prepare("UPDATE identity_reviews SET content=json_remove(content,'$.evidence')").run();
    const [review] = await rows(c);
    expect(review).toMatchObject({ evidence: [], evidenceRecorded: false, current: false });
  });

  it('marks a legacy interpretation incomplete, leaves it out of trusted input and revalidates only on the owner word', async () => {
    const { c, s, f1, f2, turn } = await prepare();
    const other = await prepare('other');
    ok(await c.send(reject(s, interpretation(turn, [f1, f2]))));
    ok(await c.send(reject(await c.state(), interpretation(turn, [f1], { id: 'i2' }))));
    sql.prepare("UPDATE identity_reviews SET content=json_remove(content,'$.evidence') WHERE user_id='owner' AND slot LIKE 'onboarding#%'").run();
    let state = await c.state();
    expect(state.identityReviews.map((r) => r.trust)).toEqual(['incomplete', 'incomplete']);
    expect(trustedReviews(state.identityReviews)).toEqual([]);
    const id = state.identityReviews[0]!.id;
    const re = (factIds: string[], over: object = {}) => ({ action: 'identity_review_revalidate', id, factIds, basis: basis(state), ...over });
    expect(await code(await c.send(re([other.f1])))).toBe('INVALID_IDENTITY'); // foreign fact
    expect(await code(await c.send(re([f1, f1])))).toBe('INVALID_IDENTITY');
    expect(await code(await c.send(re([f1], { basis: { ...basis(state), profileRevision: 99 } })))).toBe('IDENTITY_STALE');
    expect(await code(await c.send(re([f1])))).toBe('REVIEW_EXISTS'); // the other row already holds that evidence set
    ok(await c.send(re([f1, f2])));
    state = await c.state();
    const fixed = state.identityReviews.find((r) => r.id === id)!;
    expect(fixed).toMatchObject({ trust: 'verified', evidenceRecorded: true });
    expect(fixed.evidence.map((e) => e.factId)).toEqual([f1, f2]);
    expect(trustedReviews(state.identityReviews)).toHaveLength(1);
    expect(await code(await c.send({ ...re([f1, f2]), basis: basis(state) }))).toBe('REVIEW_COMPLETE');
    // The restated chain now behaves like any other: deleting a cited fact removes the review.
    ok(await c.send({ action: 'remove', id: f2 }));
    expect((await c.state()).identityReviews.map((r) => r.id)).not.toContain(id);
    expect((await as(sql, 'other').state()).identityReviews).toEqual([]);
  });

  it('keeps an old review that cites no facts trusted', async () => {
    const { c, s, f1, turn } = await prepare();
    ok(await c.send(reject(s, interpretation(turn, [], { status: 'observed', skillKey: null, skillLabel: null, dimension: null, explanation: 'x', limitation: 'y' }))));
    sql.prepare("UPDATE identity_reviews SET content=json_remove(content,'$.evidence')").run();
    expect(f1).toBeTruthy();
    expect((await rows(c))[0]!.trust).toBe('verified');
  });

  it('upgrades a populated 0009 database without losing rows and replaces the trigger', () => {
    const old = new DatabaseSync(':memory:');
    migrate(old, migrationFiles().filter((n) => n < '0010'));
    addUsers(old, ['owner']);
    old.prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)').run('owner', 'f1', JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', kind: 'project', mode: 'fact', text: 'Old.', quote: '', source: 'manual' }));
    old.prepare("INSERT INTO identity_reviews(user_id,id,status,decision,source_type,source_id,slot,quote,source_hash,fact_id,version,profile_key,profile_revision,content,created_revision,created_at) VALUES('owner','r1','observed','rejected','fact','f1','','Old.',?,NULL,'identity-v1','k',0,'{}',1,'t')").run('a'.repeat(64));
    const before = old.prepare('SELECT * FROM identity_reviews').all();
    old.exec(readFileSync('migrations/0010_identity_evidence_chain.sql', 'utf8'));
    expect(old.prepare('SELECT * FROM identity_reviews').all()).toEqual(before);
    const triggers = old.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'identity%'").all();
    expect(triggers).toEqual([{ name: 'identity_review_fact_removed' }]);
    old.prepare("DELETE FROM career_facts WHERE id='f1'").run();
    expect(old.prepare('SELECT count(*) AS n FROM identity_reviews').get()).toEqual({ n: 0 });
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    old.close();
  });
});

// ---- market -----------------------------------------------------------------------------

async function market() {
  const c = as(sql, 'owner');
  ok(await c.send({ action: 'fact', fact: { kind: 'employment', mode: 'fact', text: 'Restaurant service.', quote: '', source: 'manual' } }));
  ok(await c.send({ action: 'job', job: { title: 'Role A', company: 'Synthetic GmbH', url: 'https://jobs.example.org/a', description: 'Requirements\nSQL required.\nExcel required.' } }));
  let s = await c.state();
  const job = s.jobs[0]!;
  ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown' as const, evidenceIds: [] })) }));
  s = await c.state();
  return { c, s, job: s.jobs[0]! };
}
const observation = (jobId: string, quote: string, reviewRevision: number, over: object = {}) => ({
  jobId, quote, kind: 'mandatory', category: 'skill', skillKey: 'sql', skillLabel: 'SQL',
  origin: 'owner', confirmed: true, ignored: false, reviewRevision, ...over,
});
const save = (s: Journal, over: object) => ({
  action: 'market_family_save', name: 'Family', relation: 'target', conceptKeys: [], terms: [], sampleJobIds: [], observations: [], basis: basis(s), ...over,
});
async function rereview(c: ReturnType<typeof as>) {
  const s = await c.state();
  const job = s.jobs[0]!;
  ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'met' as const, evidenceIds: [s.facts[0]!.id] })) }));
  return (await c.state()).jobs[0]!;
}

describe('market labels against a changed review', () => {
  it('refuses a new label made against a review that changed while the editor was open', async () => {
    const { c, s, job } = await market();
    const changed = await rereview(c);
    expect(changed.reviewRevision).not.toBe(job.reviewRevision);
    const now = await c.state();
    const res = await c.send(save(now, { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', job.reviewRevision ?? 0)] }));
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('MARKET_STALE');
    expect((await c.state()).marketFamilies).toEqual([]);
    expect(s.marketFamilies).toEqual([]);
  });

  it('keeps a stale label through an unrelated save, still stale, and never promotes it', async () => {
    const { c, job } = await market();
    const start = job.reviewRevision ?? 0;
    ok(await c.send(save(await c.state(), { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', start), observation(job.id, 'Excel required.', start, { skillKey: 'excel', skillLabel: 'Excel' })] })));
    const changed = await rereview(c);
    let family = (await c.state()).marketFamilies[0]!;
    expect(family.observations.map((o) => o.stale)).toEqual([true, true]);
    // Only the name and terms change; the editor sends the saved stale labels back unchanged.
    const keep = family.observations.map((o) => ({ jobId: o.jobId, quote: o.quote, kind: o.kind, category: o.category, skillKey: o.skillKey, skillLabel: o.skillLabel, origin: o.origin, confirmed: o.confirmed, ignored: o.ignored, reviewRevision: o.reviewRevision }));
    ok(await c.send(save(await c.state(), { id: family.id, name: 'Renamed', sampleJobIds: [job.id], observations: keep })));
    family = (await c.state()).marketFamilies[0]!;
    expect(family.name).toBe('Renamed');
    expect(family.observations).toHaveLength(2);
    expect(family.observations.every((o) => o.stale && o.reviewRevision === start && start !== (changed.reviewRevision ?? 0))).toBe(true);
    // Editing a stale label without a new review is refused: the pin cannot be refreshed by the client.
    const edited = keep.map((o, i) => (i === 0 ? { ...o, skillKey: 'python', skillLabel: 'Python' } : o));
    expect(await code(await c.send(save(await c.state(), { id: family.id, sampleJobIds: [job.id], observations: edited })))).toBe('MARKET_STALE');
    // Re-pinning the very same label through a save is not revalidation: refused.
    const now = changed.reviewRevision ?? 0;
    expect(await code(await c.send(save(await c.state(), { id: family.id, sampleJobIds: [job.id], observations: keep.map((o) => ({ ...o, reviewRevision: now })) })))).toBe('MARKET_STALE');
    // A deliberate correction (different content) of one quote, made against the current review, is accepted;
    // the other stale label stays stale.
    ok(await c.send(save(await c.state(), { id: family.id, sampleJobIds: [job.id], observations: [{ ...keep[0]!, skillKey: 'python', skillLabel: 'Python', reviewRevision: now }, keep[1]!] })));
    expect((await c.state()).marketFamilies[0]!.observations.map((o) => o.stale)).toEqual([false, true]);
  });

  it('revalidates only the exact quotes named, and refuses an unknown or repeated item', async () => {
    const { c, job } = await market();
    const start = job.reviewRevision ?? 0;
    ok(await c.send(save(await c.state(), { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', start), observation(job.id, 'Excel required.', start, { skillKey: 'excel', skillLabel: 'Excel' })] })));
    await rereview(c);
    const id = (await c.state()).marketFamilies[0]!.id;
    const item = { jobId: job.id, quote: 'SQL required.' };
    expect(await code(await c.send({ action: 'market_revalidate', id, items: [{ ...item, quote: 'Invented.' }] }))).toBe('INVALID_OBSERVATION');
    expect(await code(await c.send({ action: 'market_revalidate', id, items: [item, item] }))).toBe('INVALID_OBSERVATION');
    ok(await c.send({ action: 'market_revalidate', id, items: [item] }));
    expect((await as(sql, 'owner').state()).marketFamilies[0]!.observations.map((o) => o.stale)).toEqual([false, true]);
  });

  it('drops a label on revalidation when its quote is gone and when the job is gone', async () => {
    const { c, job } = await market();
    ok(await c.send(save(await c.state(), { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', job.reviewRevision ?? 0)] })));
    const id = (await c.state()).marketFamilies[0]!.id;
    sql.prepare('UPDATE opportunities SET content=? WHERE id=?').run(JSON.stringify({ ...job, requirements: job.requirements.filter((r) => r.quote !== 'SQL required.') }), job.id);
    ok(await c.send({ action: 'market_revalidate', id, items: [{ jobId: job.id, quote: 'SQL required.' }] }));
    expect((await c.state()).marketFamilies[0]!.observations).toEqual([]);
  });

  it('revalidates explicitly, keeps the result after a reload, and refuses a foreign or stale command', async () => {
    const { c, job } = await market();
    const other = as(sql, 'other');
    ok(await c.send(save(await c.state(), { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', job.reviewRevision ?? 0)] })));
    await rereview(c);
    const id = (await c.state()).marketFamilies[0]!.id;
    expect(await code(await other.send({ action: 'market_revalidate', id, items: [{ jobId: job.id, quote: 'SQL required.' }] }))).toBe('NOT_FOUND');
    expect((await c.send({ action: 'market_revalidate', id, items: [{ jobId: job.id, quote: 'SQL required.' }] }, 1)).status).toBe(409);
    ok(await c.send({ action: 'market_revalidate', id, items: [{ jobId: job.id, quote: 'SQL required.' }] }));
    const reopened = await as(sql, 'owner').state();
    expect(reopened.marketFamilies[0]!.observations[0]).toMatchObject({ stale: false, skillKey: 'sql' });
  });

  it('keeps sample eligibility independent of label freshness', async () => {
    const { c, job } = await market();
    ok(await c.send(save(await c.state(), { sampleJobIds: [job.id], observations: [observation(job.id, 'SQL required.', job.reviewRevision ?? 0)] })));
    await rereview(c);
    const family = (await c.state()).marketFamilies[0]!;
    expect(family.sampleJobIds).toEqual([job.id]);
    expect(family.observations[0]!.stale).toBe(true);
  });
});
