import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, d1, migrate, migrationFiles } from '../support/d1';
import { exportOwnerData, remainingContent, resetStatements } from '../../src/worker/privacy';
import { loadJournal } from '../../src/worker/journal';
import { buildCv, buildLetter, lines, type CvDocument } from '../../src/shared/cv';
import type { Journal } from '../../src/shared/journal';
import { cvStateOf } from '../../src/worker/cv';
import { allProposals } from '../../src/shared/connections';

// SYNTHETIC data only. Real SQLite with the real migrations (including 0012) behind a D1-shaped
// adapter; no provider call, no model. Proves durable, append-only versions, never semantic quality.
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
const emp = { kind: 'employment', title: 'Servicekraft', employer: 'Café Fiktiv', location: 'Berlin', start: { year: 2019, month: 3 }, end: { year: 2022 } };

async function prepare(user = 'owner') {
  const c = as(sql, user);
  const texts = ['Trained new kitchen staff on hygiene routines.', 'Built Excel sheets for weekly staff rotas.'];
  for (const [i, t] of texts.entries())
    ok(await c.send({ action: 'fact', fact: { kind: i ? 'technical' : 'employment', mode: 'fact', text: t, quote: 'q' + i, source: 'manual' } }));
  ok(await c.send({ action: 'job', job: { title: 'Logistikplaner', company: 'Beispiel GmbH', url: 'https://jobs.example.org/cv/1', description: 'Requirements\nExcel Kenntnisse' } }));
  let s = await c.state();
  const job = s.jobs[0]!;
  ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) }));
  ok(await c.send({ action: 'application_create', job: job.id }));
  s = await c.state();
  return { c, s, job: s.jobs[0]!, app: s.applications[0]!, facts: s.facts };
}
async function withEntries(user = 'owner') {
  const p = await prepare(user);
  ok(await p.c.send({ action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: '', phone: '', links: [] }, factIds: [] } }));
  ok(await p.c.send({ action: 'master_entry_save', entry: { content: emp, factIds: [p.facts[0]!.id, p.facts[1]!.id] } }));
  return { ...p, s: await p.c.state() };
}
const saveDoc = (c: ReturnType<typeof as>, document: unknown, over: Record<string, unknown> = {}) => {
  const d = document as CvDocument;
  return c.send({
    action: 'document_save', applicationId: d.applicationId, language: d.language, documentType: d.type, variant: d.variant,
    document, reviewed: false, expectedSeq: 0, ...over,
  });
};

describe('master record', () => {
  it('stores an entry with ordered fact links and leaves facts and profile revision untouched', async () => {
    const { c, s, facts } = await prepare();
    ok(await c.send({ action: 'master_entry_save', entry: { content: emp, factIds: [facts[1]!.id, facts[0]!.id] } }));
    const after = await c.state();
    expect(after.revision).toBe(s.revision + 1);
    expect(after.profileRevision).toBe(s.profileRevision);
    expect(after.facts).toEqual(s.facts);
    expect(after.masterEntries[0]).toMatchObject({ content: emp, factIds: [facts[1]!.id, facts[0]!.id] });
    expect(rows('master_entry_facts').map((r) => r.position)).toEqual([0, 1]);
  });
  it('edits in place (same id, new revision) and keeps one header', async () => {
    const { c, facts } = await withEntries();
    const entry = (await c.state()).masterEntries.find((e) => e.content.kind === 'employment')!;
    ok(await c.send({ action: 'master_entry_save', id: entry.id, entry: { content: { ...emp, title: 'Servicekraft Spätschicht' }, factIds: [facts[0]!.id] } }));
    const after = (await c.state()).masterEntries.find((e) => e.id === entry.id)!;
    expect(after.content).toMatchObject({ title: 'Servicekraft Spätschicht' });
    expect(after.factIds).toEqual([facts[0]!.id]);
    expect(after.createdRevision).toBe(entry.createdRevision);
    expect(after.updatedRevision).toBeGreaterThan(entry.updatedRevision);
    expect(await codeOf(await c.send({ action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Zweite Person', location: '', email: '', phone: '', links: [] }, factIds: [] } }))).toBe('HEADER_EXISTS');
  });
  it('refuses a foreign fact, an unconfirmed fact, a changed kind and a wrong date order', async () => {
    const { c, facts } = await prepare();
    expect(await codeOf(await c.send({ action: 'master_entry_save', entry: { content: emp, factIds: ['11111111-1111-4111-8111-111111111111'] } }))).toBe('INVALID_ENTRY');
    ok(await c.send({ action: 'fact', fact: { kind: 'environment', mode: 'preferred', text: 'Prefers remote work.', quote: '', source: 'manual' } }));
    const pref = (await c.state()).facts.find((f) => f.mode === 'preferred')!;
    expect(await codeOf(await c.send({ action: 'master_entry_save', entry: { content: emp, factIds: [pref.id] } }))).toBe('INVALID_ENTRY');
    expect(await codeOf(await c.send({ action: 'master_entry_save', entry: { content: { ...emp, start: { year: 2022 }, end: { year: 2020 } }, factIds: [] } }))).toBe('INVALID_ENTRY');
    ok(await c.send({ action: 'master_entry_save', entry: { content: emp, factIds: [facts[0]!.id] } }));
    const id = (await c.state()).masterEntries[0]!.id;
    expect(await codeOf(await c.send({ action: 'master_entry_save', id, entry: { content: { kind: 'skill', name: 'Excel', group: '' }, factIds: [] } }))).toBe('INVALID_ENTRY');
  });
  it('is owner scoped: another owner cannot cite or see it', async () => {
    const a = await withEntries('owner');
    const b = await prepare('other');
    expect(await codeOf(await b.c.send({ action: 'master_entry_save', entry: { content: emp, factIds: [a.facts[0]!.id] } }))).toBe('INVALID_ENTRY');
    expect((await b.c.state()).masterEntries).toEqual([]);
    expect(await codeOf(await b.c.send({ action: 'master_entry_delete', id: a.s.masterEntries[0]!.id }))).toBe('NOT_FOUND');
  });
});

describe('document versions', () => {
  it('appends versions with increasing seq, reloads them current, and never rewrites an older one', async () => {
    const { c, s, job, app } = await withEntries();
    const built = buildCv(cvStateOf(s), { language: 'de', job, applicationId: app.id });
    ok(await saveDoc(c, built.document));
    const v1 = (await c.state()).documentVersions;
    expect(v1).toHaveLength(1);
    expect(v1[0]).toMatchObject({ seq: 1, reviewStatus: 'draft', state: 'current', reasons: [], variant: 'tailored' });
    ok(await saveDoc(c, built.document, { reviewed: true, expectedSeq: 1 }));
    const v2 = (await c.state()).documentVersions;
    expect(v2.map((v) => [v.seq, v.reviewStatus])).toEqual([[1, 'draft'], [2, 'reviewed']]);
    expect(v2[0]).toEqual(v1[0]);
    expect(rows('document_version_facts').length).toBeGreaterThan(0);
  });
  it('is append-only at the database: a stored version cannot be updated', async () => {
    const { c, s, job, app } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document));
    expect(() => sql.prepare("UPDATE document_versions SET review_status='reviewed' WHERE user_id='owner'").run()).toThrow(/append-only/);
    expect(() => sql.prepare("UPDATE document_versions SET content='{}' WHERE user_id='owner'").run()).toThrow(/append-only/);
  });
  it('detects a conflicting save instead of overwriting', async () => {
    const { c, s, job, app } = await withEntries();
    const d = buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document;
    ok(await saveDoc(c, d));
    expect(await codeOf(await saveDoc(c, d, { expectedSeq: 0 }))).toBe('STALE_VERSION');
    expect((await c.state()).documentVersions).toHaveLength(1);
  });
  it('re-validates on write: a changed title, fact text, recipient, scope or application is refused', async () => {
    const { c, s, job, app } = await withEntries();
    const d = buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document;
    const bad = structuredClone(d);
    bad.sections.find((x) => x.kind === 'experience')!.items[0]!.title = 'Teamleiter';
    expect(await codeOf(await saveDoc(c, bad))).toBe('INVALID_DOCUMENT');
    const text = structuredClone(d);
    lines(text).find((l) => l.origin === 'fact')!.text += ' and doubled revenue';
    expect(await codeOf(await saveDoc(c, text))).toBe('INVALID_DOCUMENT');
    expect(await codeOf(await saveDoc(c, d, { variant: 'generic' }))).toBe('INVALID_DOCUMENT');
    expect(await codeOf(await saveDoc(c, { ...d, jobId: '11111111-1111-4111-8111-111111111111' }))).toBe('INVALID_DOCUMENT');
    expect(await codeOf(await saveDoc(c, { ...d, applicationId: '11111111-1111-4111-8111-111111111111' }, { applicationId: '11111111-1111-4111-8111-111111111111' }))).toBe('NOT_FOUND');
    const letter = buildLetter(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document;
    letter.recipient.company = 'Andere AG';
    expect(await codeOf(await saveDoc(c, letter))).toBe('INVALID_DOCUMENT');
    expect((await c.state()).documentVersions).toEqual([]);
  });
  it('refuses "reviewed" while an owner edit is unverified or invents a number, and accepts it once honest', async () => {
    const { c, s, job, app, facts } = await withEntries();
    const d = buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document;
    const withEdit = (text: string, verified: boolean) => {
      const x = structuredClone(d);
      x.sections.find((y) => y.kind === 'experience')!.items[0]!.lines.push({ id: 'own-1', text, origin: 'owner_edit', factIds: [facts[0]!.id], verified });
      return x;
    };
    expect(await codeOf(await saveDoc(c, withEdit('Kept routines tidy.', false), { reviewed: true }))).toBe('NOT_READY');
    expect(await codeOf(await saveDoc(c, withEdit('Cut waste by 40%.', true), { reviewed: true }))).toBe('NOT_READY');
    ok(await saveDoc(c, withEdit('Cut waste by 40%.', false))); // a draft with a warning may be saved
    ok(await saveDoc(c, withEdit('Kept routines tidy.', true), { reviewed: true, expectedSeq: 1 }));
  });
  it('saves a generic CV without an application, and keeps scopes separate', async () => {
    const { c, s, job, app } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'de' }).document));
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'de', job, applicationId: app.id }).document));
    const versions = (await c.state()).documentVersions;
    expect(versions.map((v) => [v.applicationId === null ? 'generic' : 'app', v.seq])).toEqual(expect.arrayContaining([['generic', 1], ['app', 1]]));
  });
  it('turns stale (text kept) when the master record, profile or job review changes', async () => {
    const { c, s, job, app, facts } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document));
    const entry = s.masterEntries.find((e) => e.content.kind === 'employment')!;
    ok(await c.send({ action: 'master_entry_save', id: entry.id, entry: { content: emp, factIds: [facts[0]!.id, facts[1]!.id] } }));
    const v = (await c.state()).documentVersions[0]!;
    expect(v).toMatchObject({ state: 'stale', reasons: ['MASTER_CHANGED'] });
    expect(JSON.stringify(v.document)).toContain('Servicekraft');
  });
  it('shows a version stale, never deleted, when its master entry is removed', async () => {
    const { c, s, job, app } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document));
    const entry = s.masterEntries.find((e) => e.content.kind === 'employment')!;
    ok(await c.send({ action: 'master_entry_delete', id: entry.id }));
    expect((await c.state()).documentVersions[0]).toMatchObject({ state: 'stale', reasons: ['MASTER_CHANGED', 'UNKNOWN_ENTRY'] });
  });
  it('deleting a cited fact removes the entry link and every version that quoted it', async () => {
    const { c, s, job, app, facts } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'en', job, applicationId: app.id }).document));
    expect(rows('document_versions')).toHaveLength(1);
    const cited = lines((await c.state()).documentVersions[0]!.document).find((l) => l.origin === 'fact')!.factIds[0]!;
    expect(facts.some((f) => f.id === cited)).toBe(true);
    ok(await c.send({ action: 'remove', id: cited }));
    expect(rows('document_versions')).toEqual([]);
    expect(rows('document_version_facts')).toEqual([]);
    expect(rows('master_entry_facts').map((r) => r.fact_id)).not.toContain(cited);
    expect((await c.state()).masterEntries).toHaveLength(2); // the entry itself stays
  });
  it('removing an application removes its versions and leaves generic ones and old drafts alone', async () => {
    const { c, s, job, app } = await withEntries();
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'de' }).document));
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'de', job, applicationId: app.id }).document));
    const before = (await c.state()).drafts;
    ok(await c.send({ action: 'application_remove', id: app.id, confirm: true }));
    const after = await c.state();
    expect(after.documentVersions.map((v) => v.applicationId)).toEqual([null]);
    expect(after.drafts).toEqual(before);
  });
  it('keeps existing application drafts working beside versions', async () => {
    const { c, s, job, app } = await withEntries();
    const before = (await c.state()).drafts;
    ok(await saveDoc(c, buildCv(cvStateOf(s), { language: 'de', job, applicationId: app.id }).document));
    expect((await c.state()).drafts).toEqual(before);
    expect(job.id).toBe(app.jobId);
  });
});

describe('privacy, export, reset and ownership', () => {
  it('exports, resets and counts every new table, and isolates owners', async () => {
    const a = await withEntries('owner');
    const b = await withEntries('other');
    ok(await saveDoc(a.c, buildCv(cvStateOf(a.s), { language: 'en', job: a.job, applicationId: a.app.id }).document));
    ok(await saveDoc(b.c, buildCv(cvStateOf(b.s), { language: 'en', job: b.job, applicationId: b.app.id }).document));
    const data = await exportOwnerData(d1(sql) as unknown as D1Database, 'owner');
    expect(data.tables.master_entries).toHaveLength(2);
    expect(data.tables.master_entry_facts).toHaveLength(2);
    expect(data.tables.document_versions).toHaveLength(1);
    expect((data.tables.document_versions![0] as { content: CvDocument }).content.type).toBe('cv');
    expect(data.tables.document_version_facts!.length).toBeGreaterThan(0);
    expect(JSON.stringify(data)).not.toContain(b.s.masterEntries[0]!.id);
    const db = d1(sql) as unknown as D1Database;
    const now = await a.c.state();
    d1(sql).batch(resetStatements(db, 'owner', now.revision) as never);
    expect(await remainingContent(db, 'owner')).toBe(0);
    expect(rows('document_versions', 'other')).toHaveLength(1);
    expect(rows('master_entries', 'other')).toHaveLength(2);
  });
  it('stores no raw CV and no contact in a document unless the owner put it in the header', async () => {
    const { c } = await prepare();
    ok(await c.send({ action: 'master_entry_save', entry: { content: { kind: 'header', name: 'Mira Beispiel', location: 'Berlin', email: 'mira@example.org', phone: '', links: [] }, factIds: [] } }));
    const s = await c.state();
    const d = buildCv(cvStateOf(s), { language: 'en' }).document;
    expect(d.header?.email).toBe('mira@example.org');
    expect(JSON.stringify(rows('master_entries'))).not.toMatch(/passport|ssn/i);
  });
});

describe('migration 0012', () => {
  it('adds only new tables to a populated 0011 database and keeps every existing row', async () => {
    const old = new DatabaseSync(':memory:');
    migrate(old, migrationFiles().filter((n) => n < '0012'));
    addUsers(old, ['owner']);
    old.prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)').run('owner', 'f1', JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', kind: 'project', mode: 'fact', text: 'Old fact.', quote: '', source: 'manual' }));
    old.prepare('INSERT INTO journal_changes(user_id,revision,profile_edit) VALUES(?,?,?)').run('owner', 1, 1);
    const tables = ['career_facts', 'journal_changes', 'users', 'application_drafts', 'applications'];
    const snapshot = tables.map((t) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
    old.exec(readFileSync('migrations/0012_cv_studio.sql', 'utf8'));
    old.exec(readFileSync('migrations/0013_application_materials.sql', 'utf8'));
    old.exec(readFileSync('migrations/0014_professional_profile.sql', 'utf8'));
    old.exec(readFileSync('migrations/0015_interview_intelligence.sql', 'utf8'));
    old.exec(readFileSync('migrations/0016_application_communication.sql', 'utf8'));
    expect(tables.map((t) => old.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all())).toEqual(snapshot);
    const state: Journal = await loadJournal(d1(old) as unknown as D1Database, 'owner', {});
    expect(state.facts).toHaveLength(1);
    expect(state.masterEntries).toEqual([]);
    expect(state.documentVersions).toEqual([]);
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(old.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }]);
    old.close();
  });
  it('enforces its CHECKs and composite keys', () => {
    const insert = (o: Record<string, unknown>) => {
      const r = { id: 'e1', kind: 'skill', version: 'master-v1', content: '{}', created_revision: 1, updated_revision: 1, created_at: 'x', ...o };
      sql.prepare('INSERT INTO master_entries(user_id,id,kind,version,content,created_revision,updated_revision,created_at) VALUES(?,?,?,?,?,?,?,?)')
        .run('owner', r.id, r.kind, r.version, r.content, r.created_revision, r.updated_revision, r.created_at);
    };
    expect(() => insert({ kind: 'hobby' })).toThrow();
    expect(() => insert({ content: 'not json' })).toThrow();
    expect(() => insert({ content: '[]' })).toThrow();
    expect(() => insert({ updated_revision: 0 })).toThrow();
    expect(() => insert({})).not.toThrow();
    expect(() => insert({})).toThrow();
    expect(() => sql.prepare("INSERT INTO master_entry_facts(user_id,entry_id,fact_id,position) VALUES('owner','e1','missing',0)").run()).toThrow();
  });
});

describe('owner-confirmed connection affects tailoring (S5 handoff positive case)', () => {
  it('orders a connected entry before a newer unconnected one, only while the decision is current', async () => {
    const c = as(sql, 'owner');
    // "customer-support" is only ADJACENT to the requirement's "communication": no direct word overlap,
    // so the fact ties to the job through the owner's confirmed connection alone.
    const text: Array<[string, string]> = [['employment', 'Handled customer complaints at the counter.'], ['technical', 'Built Excel sheets for weekly rotas.']];
    for (const [i, [kind, t]] of text.entries()) ok(await c.send({ action: 'fact', fact: { kind, mode: 'fact', text: t, quote: 'q' + i, source: 'manual' } }));
    ok(await c.send({ action: 'job', job: { title: 'Memory role', company: 'Synthetic GmbH', url: 'https://jobs.example.org/memory/9', description: 'Requirements\nKommunikationsstärke im Team\nKenntnisse in Python' } }));
    let s = await c.state();
    const job = s.jobs[0]!;
    ok(await c.send({ action: 'review', id: job.id, constraints: [], reviews: job.requirements.map((r) => ({ quote: r.quote, status: 'unknown', evidenceIds: [] })) }));
    ok(await c.send({ action: 'application_create', job: job.id }));
    s = await c.state();
    const complaints = s.facts.find((f) => f.text.startsWith('Handled'))!;
    const excel = s.facts.find((f) => f.text.startsWith('Built'))!;
    ok(await c.send({ action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Servicekraft', employer: 'Café Fiktiv', location: '', start: { year: 2018 }, end: { year: 2019 } }, factIds: [complaints.id] } }));
    ok(await c.send({ action: 'master_entry_save', entry: { content: { kind: 'employment', title: 'Büroassistenz', employer: 'Firma Erfunden', location: '', start: { year: 2023 }, end: 'present' }, factIds: [excel.id] } }));
    s = await c.state();
    const build = (st: Journal) => buildCv(cvStateOf(st), { language: 'en', job: st.jobs[0]!, applicationId: st.applications[0]!.id });
    const order = (st: Journal) => build(st).document.sections.find((x) => x.kind === 'experience')!.items.map((i) => i.title);
    // Without a decision neither fact ties to the job, so the newer entry stays first.
    expect(order(s)).toEqual(['Büroassistenz', 'Servicekraft']);
    const p = allProposals(s).find((x) => x.target.kind === 'job' && x.target.quote === 'Kommunikationsstärke im Team')!;
    expect(p).toMatchObject({ relation: 'adjacent' });
    expect(p.evidence.map((e) => e.factId)).toEqual([complaints.id]);
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'confirmed' }));
    s = await c.state();
    expect(order(s)).toEqual(['Servicekraft', 'Büroassistenz']);
    expect(build(s).why.find((w) => w.factIds[0] === complaints.id)).toMatchObject({ reason: 'connection', quote: null });
    // A rejected decision is never read for ordering.
    ok(await c.send({ action: 'connection_review', key: p.id, decision: 'rejected' }));
    expect(order(await c.state())).toEqual(['Büroassistenz', 'Servicekraft']);
  });
});
