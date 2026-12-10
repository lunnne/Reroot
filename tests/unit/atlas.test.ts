import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addUsers, as } from '../support/d1';
import { ATLAS_VISUAL_REAL_DATA, MAX_FACTS, buildAtlas, filterAtlas, nodeIds, walk, type AtlasModel } from '../../src/shared/atlas';
import { allProposals } from '../../src/shared/connections';
import type { Journal } from '../../src/shared/journal';
import { migrate } from '../support/d1';

// SYNTHETIC, fictional data only. Real SQLite with the real migrations behind a D1-shaped adapter;
// the Atlas is a pure computed view: no model, no network, no write.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, ['owner', 'other']);
});
afterEach(() => { sql.close(); vi.restoreAllMocks(); });

const ok = (res: Response) => expect(res.status).toBe(200);
const ONBOARD = 'Experience with onboarding of new hires';
const PYTHON = 'Kenntnisse in Python';
const SQLQ = 'Erfahrung mit SQL';
const model = (s: Journal): AtlasModel =>
  buildAtlas({
    state: { facts: s.facts, jobs: s.jobs, identityReviews: s.identityReviews, marketFamilies: s.marketFamilies, profileKey: s.profileKey, profileRevision: s.profileRevision },
    connections: s.connectionReviews,
    applications: s.applications,
  });
const count = (table: string, user = 'owner') => (sql.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id=?`).get(user) as { n: number }).n;

async function prepare(user = 'owner') {
  const c = as(sql, user);
  const text = ['Restaurant service: trained new kitchen staff.', 'Built Excel sheets for weekly rotas.'];
  for (const [i, t] of text.entries()) ok(await c.send({ action: 'fact', fact: { kind: i === 0 ? 'employment' : 'technical', mode: 'fact', text: t, quote: 'q' + i, source: 'manual' } }));
  ok(await c.send({ action: 'fact', fact: { kind: 'objective', mode: 'fact', text: 'I want to move into logistics.', quote: '', source: 'manual' } }));
  ok(await c.send({ action: 'job', job: { title: 'Atlas role', company: 'Synthetic GmbH', url: `https://jobs.example.org/atlas/${user}/1`, description: `Requirements\n${ONBOARD}\n${PYTHON}\n${SQLQ}` } }));
  let s = await c.state();
  const job = s.jobs[0]!;
  const f0 = s.facts.find((f) => f.text.startsWith('Restaurant'))!;
  ok(await c.send({
    action: 'review', id: job.id, constraints: [],
    reviews: job.requirements.map((r) => ({
      quote: r.quote, kind: r.quote === SQLQ ? 'preferred' : 'mandatory',
      status: r.quote === ONBOARD ? 'met' : r.quote === PYTHON ? 'gap' : 'unknown', evidenceIds: r.quote === ONBOARD ? [f0.id] : [],
    })),
  }));
  s = await c.state();
  return { c, s, job: s.jobs[0]!, f0 };
}
const proposalFor = (s: Journal, quote: string) => allProposals(s).find((c) => c.target.kind === 'job' && c.target.quote === quote);

describe('model basics', () => {
  it('is empty and says so when there is nothing, without inventing a node', async () => {
    const c = as(sql, 'owner');
    const m = model(await c.state());
    expect(m.nodes).toEqual([]);
    expect(m.edges).toEqual([]);
    expect(m.empty).toEqual({ facts: true, jobs: true, families: true });
    expect(m.truncated).toEqual({ facts: 0, jobs: 0, requirements: 0 });
  });
  it('builds nodes only from stored records, keeping gap and unknown apart and aspirations out', async () => {
    const { s, job, f0 } = await prepare();
    const m = model(s);
    const byKind = (k: string) => m.nodes.filter((n) => n.kind === k);
    expect(byKind('fact').map((n) => n.text)).toEqual(expect.arrayContaining([f0.text]));
    expect(m.nodes.some((n) => n.text === 'I want to move into logistics.')).toBe(false); // an aspiration is not experience
    expect(byKind('gap').map((n) => n.text)).toEqual([PYTHON]);
    expect(byKind('unknown').map((n) => n.text)).toEqual([SQLQ]);
    expect(byKind('requirement').map((n) => n.text)).toEqual([ONBOARD]);
    expect(byKind('unknown')[0]!.note).toContain('모름은 차이가 아니며');
    expect(byKind('gap')[0]!.note).not.toContain('모름은 차이가 아니며');
    expect(m.nodes.find((n) => n.id === nodeIds.job(job.id))!.label).toBe('Atlas role · Synthetic GmbH');
    // every node and edge endpoint exists, and every reference points at a stored record
    const ids = new Set(m.nodes.map((n) => n.id));
    for (const e of m.edges) { expect(ids.has(e.from)).toBe(true); expect(ids.has(e.to)).toBe(true); }
    for (const n of m.nodes) {
      if (n.ref.factId) expect(s.facts.some((f) => f.id === n.ref.factId)).toBe(true);
      if (n.ref.jobId) expect(s.jobs.some((j) => j.id === n.ref.jobId)).toBe(true);
      if (n.ref.quote) expect(s.jobs.find((j) => j.id === n.ref.jobId)!.requirements.some((r) => r.quote === n.ref.quote)).toBe(true);
    }
  });
  it('has stable, deterministic ids and order across rebuilds', async () => {
    const { s } = await prepare();
    const a = model(s);
    const b = model(JSON.parse(JSON.stringify(s)) as Journal);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.nodes.every((n) => /^n:[a-z]+:/.test(n.id))).toBe(true);
    expect(new Set(a.nodes.map((n) => n.id)).size).toBe(a.nodes.length);
    expect(new Set(a.edges.map((e) => e.id)).size).toBe(a.edges.length);
  });
  it('offers a next step only where a real in-app action exists', async () => {
    const { s } = await prepare();
    const m = model(s);
    const steps = m.nodes.filter((n) => n.kind === 'action');
    expect(steps.every((n) => n.ref.quote !== undefined)).toBe(true);
    expect(steps.map((n) => n.label)).toContain('공고 연구에서 이 요건 검토하기');
    const verify = steps.find((n) => n.ref.quote === SQLQ)!;
    expect(m.edges.some((e) => e.type === 'next_step' && e.to === verify.id)).toBe(true);
    // a met requirement gets no invented action
    expect(m.edges.some((e) => e.type === 'next_step' && e.from === nodeIds.req(s.jobs[0]!.id, ONBOARD))).toBe(false);
  });
  it('keeps the visual layer for real data disabled', () => {
    expect(ATLAS_VISUAL_REAL_DATA).toBe(false);
  });
});

describe('connections and paths', () => {
  it('separates a rule hypothesis from an owner-reviewed connection and never promotes a hypothesis', async () => {
    const { c, s, job, f0 } = await prepare();
    const hypo = model(s);
    const he = hypo.edges.filter((e) => e.type === 'connects' || e.type === 'evidences');
    expect(he.length).toBeGreaterThan(0);
    expect(he.every((e) => e.status === 'hypothesis' && e.provenance === 'rule')).toBe(true);
    // not on the default (active) walk
    expect(walk(hypo, nodeIds.fact(f0.id), 'forward').nodes.some((n) => n.kind === 'skill')).toBe(false);
    expect(walk(hypo, nodeIds.fact(f0.id), 'forward', ['hypothesis', 'structural']).nodes.some((n) => n.kind === 'skill')).toBe(true);
    const p = proposalFor(s, ONBOARD)!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const s2 = await c.state();
    const m = model(s2);
    const reviewed = m.edges.filter((e) => e.status === 'owner_reviewed');
    expect(reviewed.map((e) => e.type).sort()).toEqual(['connects', 'evidences']);
    expect(reviewed.every((e) => e.provenance === 'owner')).toBe(true);
    // forward from the fact reaches the requirement, the job and the missing nothing; backward from the job reaches the fact
    const fwd = walk(m, nodeIds.fact(f0.id), 'forward');
    expect(fwd.nodes.map((n) => n.kind)).toEqual(expect.arrayContaining(['fact', 'skill', 'requirement', 'job']));
    const bwd = walk(m, nodeIds.job(job.id), 'backward');
    expect(bwd.nodes.some((n) => n.id === nodeIds.fact(f0.id))).toBe(true);
    // a connection never changes the owner's requirement state
    expect(m.nodes.find((n) => n.id === nodeIds.req(job.id, ONBOARD))!.ownerState).toBe('met');
    expect(m.nodes.find((n) => n.id === nodeIds.req(job.id, PYTHON))!.ownerState).toBe('gap');
    // no node text claims competence
    expect(JSON.stringify(m.nodes)).not.toMatch(/competent|proficient|qualified|확률|적합률/);
  });
  it('moves a stale or rejected connection to history and out of every active path', async () => {
    const { c, s, f0 } = await prepare();
    const p = proposalFor(s, ONBOARD)!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    // the owner changes the profile: the decision goes stale
    ok(await c.send({ action: 'fact', fact: { kind: 'project', mode: 'fact', text: 'Planned a warehouse layout.', quote: '', source: 'manual' } }));
    const m = model(await c.state());
    expect(m.edges.some((e) => e.status === 'owner_reviewed')).toBe(false);
    expect(m.history.map((e) => e.status)).toEqual(expect.arrayContaining(['stale']));
    expect(walk(m, nodeIds.fact(f0.id), 'forward').nodes.some((n) => n.kind === 'skill')).toBe(false);
  });
  it('moves a rejected connection to history and does not offer it again as a hypothesis', async () => {
    const { c, s, job } = await prepare();
    const p = proposalFor(s, ONBOARD)!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'rejected' }));
    const m = model(await c.state());
    expect(m.history.some((e) => e.status === 'rejected')).toBe(true);
    expect(m.edges.some((e) => e.status === 'owner_reviewed')).toBe(false);
    expect(m.edges.filter((e) => e.type === 'connects' && e.status === 'hypothesis' && e.to === nodeIds.req(job.id, ONBOARD))).toEqual([]);
  });
  it('lists an application as preparation without implying anything was sent', async () => {
    const { c, s, job } = await prepare();
    ok(await c.send({ action: 'application_create', job: job.id }));
    const s2 = await c.state();
    const m = model(s2);
    const app = m.nodes.find((n) => n.kind === 'application')!;
    expect(app.ref.applicationId).toBe(s2.applications[0]!.id);
    expect(m.edges.some((e) => e.type === 'prepares' && e.from === nodeIds.job(job.id) && e.to === app.id)).toBe(true);
    expect(app.note).toBe('지원 날짜 기록 없음');
    expect(s.applications).toHaveLength(0);
  });
  it('does not include another owner, and a foreign id has no node', async () => {
    const mine = await prepare('owner');
    const other = await prepare('other');
    const m = model(mine.s);
    expect(m.nodes.some((n) => n.ref.factId === other.f0.id || n.ref.jobId === other.job.id)).toBe(false);
    expect(walk(m, nodeIds.fact(other.f0.id), 'forward')).toEqual({ nodes: [], edges: [] });
  });
});

describe('families and samples', () => {
  async function withFamily(n: number, dismiss = false) {
    const c = as(sql, 'owner');
    ok(await c.send({ action: 'fact', fact: { kind: 'technical', mode: 'fact', text: 'Built Excel sheets for weekly rotas.', quote: 'q', source: 'manual' } }));
    for (let i = 1; i <= n; i += 1)
      ok(await c.send({ action: 'job', job: { title: `Family role ${i}`, company: 'Synthetic GmbH', url: `https://jobs.example.org/fam/${i}`, description: 'Requirements\nExcel is required' } }));
    let s = await c.state();
    for (const job of s.jobs) ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, kind: 'mandatory', status: 'unknown', evidenceIds: [] })) }));
    s = await c.state();
    ok(await c.send({
      action: 'market_family_save', name: 'Excel family', relation: 'target', conceptKeys: ['excel'], terms: [], sampleJobIds: s.jobs.map((j) => j.id),
      observations: s.jobs.map((j) => ({ jobId: j.id, quote: 'Excel is required', kind: 'mandatory', category: 'skill', skillKey: 'excel', skillLabel: 'Excel', origin: 'owner', confirmed: true, ignored: false, reviewRevision: j.reviewRevision ?? 0 })),
      basis: { profileKey: s.profileKey, profileRevision: s.profileRevision },
    }));
    if (dismiss) ok(await c.send({ action: 'disposition', id: s.jobs[0]!.id, status: 'dismissed', feedback: 'no' }));
    return c.state();
  }
  it('counts five distinct vacancies as a sample and states plainly that four are only examples', async () => {
    const five = model(await withFamily(5));
    expect(five.samples[0]).toMatchObject({ selected: 5, counted: 5, frequency: true, threshold: 5 });
    expect(five.nodes.find((n) => n.kind === 'family')!.note).not.toContain('수요를 뜻하지 않습니다');
  });
  it('under five stays an example set and never claims demand', async () => {
    const four = model(await withFamily(4));
    expect(four.samples[0]).toMatchObject({ selected: 4, counted: 4, frequency: false });
    const fam = four.nodes.find((n) => n.kind === 'family')!;
    expect(fam.note).toContain('5건 미만이라 예시일 뿐 수요를 뜻하지 않습니다');
    expect(fam.note).toContain('가설입니다(공고 준비도가 아님)');
    expect(four.limits.join(' ')).toContain('수요 통계가 아닙니다');
  });
  it('does not count a dismissed job and links only live vacancies to the family', async () => {
    const s = await withFamily(5, true);
    const m = model(s);
    expect(m.samples[0]!.counted).toBe(4);
    expect(m.samples[0]!.excluded.dismissed).toBe(1);
    const dismissed = s.jobs.find((j) => j.disposition === 'dismissed')!;
    expect(m.nodes.some((n) => n.id === nodeIds.job(dismissed.id))).toBe(false);
    expect(m.edges.filter((e) => e.type === 'in_family')).toHaveLength(4);
  });
  it('shows role potential as a hypothesis, separate from the vacancy review', async () => {
    const m = model(await withFamily(5));
    const fam = m.nodes.find((n) => n.kind === 'family')!;
    expect(fam.ownerState).toBeNull();
    expect(fam.note).toContain('공고 준비도가 아님');
    expect(m.edges.filter((e) => e.type === 'in_family').every((e) => e.status === 'structural')).toBe(true);
  });
});

describe('filters, limits and truncation', () => {
  it('filters by fact, skill, job, family and text and reports what it hides', async () => {
    const { c, s, job, f0 } = await prepare();
    const p = proposalFor(s, ONBOARD)!;
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    const m = model(await c.state());
    const all = m.nodes.length;
    const byFact = filterAtlas(m, { factIds: [f0.id] });
    expect(byFact.nodes.some((n) => n.kind === 'job')).toBe(true);
    expect(byFact.hiddenNodes).toBe(all - byFact.nodes.length);
    expect(byFact.nodes.some((n) => n.kind === 'gap')).toBe(false); // the gap is not on this fact's reviewed path
    expect(filterAtlas(m, { jobId: job.id }).nodes.some((n) => n.id === nodeIds.fact(f0.id))).toBe(true);
    expect(filterAtlas(m, { query: 'python' }).nodes.map((n) => n.text)).toEqual([PYTHON]);
    expect(filterAtlas(m, { query: 'nothing matches this' })).toMatchObject({ nodes: [], hiddenNodes: all });
    expect(filterAtlas(m, { relation: 'direct' }).edges.every((e) => e.relation === 'direct' || e.relation === null)).toBe(true);
    expect(filterAtlas(m, { statuses: ['hypothesis'] }).edges.every((e) => e.status === 'hypothesis')).toBe(true);
  });
  it('caps large inputs and reports the exact truncation counts', async () => {
    const c = as(sql, 'owner');
    for (let i = 0; i < MAX_FACTS + 5; i += 1)
      ok(await c.send({ action: 'fact', fact: { kind: 'project', mode: 'fact', text: `Synthetic project number ${i} with distinct wording ${i * 7}.`, quote: '', source: 'manual' } }));
    const m = model(await c.state());
    expect(m.nodes.filter((n) => n.kind === 'fact')).toHaveLength(MAX_FACTS);
    expect(m.truncated.facts).toBe(5);
    expect(m.empty.facts).toBe(false);
  });
  it('is pure: no database write, no network, no change to any record', async () => {
    const { c, s } = await prepare();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const tables = ['career_facts', 'opportunities', 'connection_reviews', 'applications', 'market_role_families', 'material_versions', 'interview_versions', 'communication_versions', 'journal_changes'];
    const before = tables.map((t) => count(t));
    const snapshot = JSON.stringify(s);
    model(s); model(s);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(tables.map((t) => count(t))).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await c.state()).revision).toBe(s.revision);
  });
});
