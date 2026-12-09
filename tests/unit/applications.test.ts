import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import journal, { type Runtime } from '../../src/worker/journal';
import { journalSchema, type Journal } from '../../src/shared/journal';
import { learningIsStale } from '../../src/shared/growth';
import { berlinToday } from '../../src/shared/applications';
import { ServiceIssue } from '../../src/worker/ai';

// Synthetic data only. Real SQLite with the real migrations and the real Hono routes.
const migrations = [
  '0001_users.sql',
  '0002_journal.sql',
  '0003_cached_usage.sql',
  '0004_applications.sql',
  '0005_application_drafts.sql',
  '0006_growth_navigation.sql',
  '0007_manual_briefings.sql',
  '0008_scheduled_briefings.sql',
  '0009_intelligence_memory.sql',
  '0010_identity_evidence_chain.sql',
  '0011_connection_memory.sql',
  '0012_cv_studio.sql',
  '0013_application_materials.sql',
  '0014_professional_profile.sql',
  '0015_interview_intelligence.sql',
  '0016_application_communication.sql',
];
let sql: DatabaseSync;
const run = (names: string[]) =>
  names.forEach((n) => sql.exec(readFileSync('migrations/' + n, 'utf8')));
const addUsers = () =>
  ['owner', 'other'].forEach((u) =>
    sql
      .prepare(
        'INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)',
      )
      .run(u, 'test', u, 'test'),
  );
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  run(migrations);
  addUsers();
});
afterEach(() => sql.close());

class Statement {
  args: SQLInputValue[] = [];
  constructor(readonly query: string) {}
  bind(...args: SQLInputValue[]) {
    this.args = args;
    return this;
  }
  execute() {
    const stmt = sql.prepare(this.query);
    if (this.query.startsWith('SELECT'))
      return { results: stmt.all(...this.args) };
    return { results: [], meta: stmt.run(...this.args) };
  }
}
const db = {
  prepare: (q: string) => new Statement(q),
  batch: (statements: Statement[]) => {
    sql.exec('BEGIN');
    try {
      const results = statements.map((s) => s.execute());
      sql.exec('COMMIT');
      return results;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  },
};
function as(user: string) {
  const app = new Hono<Runtime>();
  app.use('*', async (c, next) => {
    c.set('userId', user);
    await next();
  });
  app.route('/api/journal', journal);
  app.onError((e, c) =>
    e instanceof ServiceIssue
      ? c.json({ code: e.code }, e.status)
      : /applications.user_id, applications.job_id/.test(e.message)
        ? c.json({ code: 'DUPLICATE_APPLICATION' }, 409)
        : c.json({ code: 'INVALID' }, 400),
  );
  const call = (body?: unknown) =>
    app.request(
      'http://localhost/api/journal',
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              Origin: 'http://localhost',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          },
      { DB: db },
    );
  const state = async () => journalSchema.parse(await (await call()).json());
  const send = async (command: unknown, revision?: number) =>
    call({ revision: revision ?? (await state()).revision, command });
  return { state, send };
}
const job = (title = 'Synthetic role') => ({
  action: 'job',
  job: {
    title,
    company: 'Synthetic GmbH',
    url: 'https://example.org/x',
    description: 'Requirements\nSQL required.',
  },
});
async function withJob(user = 'owner', title?: string) {
  const c = as(user);
  expect((await c.send(job(title))).status).toBe(200);
  const s: Journal = await c.state();
  return { c, jobId: s.jobs[0]!.id };
}

describe('migration', () => {
  it('adds the tracker without touching existing journal rows', () => {
    const old = new DatabaseSync(':memory:');
    for (const n of migrations.slice(0, 3))
      old.exec(readFileSync('migrations/' + n, 'utf8'));
    old
      .prepare(
        'INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)',
      )
      .run('u', 'i', 's', 't');
    old
      .prepare(
        'INSERT INTO opportunities(user_id,id,fingerprint,content) VALUES(?,?,?,?)',
      )
      .run('u', 'j1', 'f', '{}');
    old
      .prepare('INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?)')
      .run('u', 'f1', '{}');
    old.exec(readFileSync('migrations/0004_applications.sql', 'utf8'));
    expect(
      old.prepare('SELECT count(*) AS n FROM opportunities').get(),
    ).toEqual({ n: 1 });
    expect(old.prepare('SELECT count(*) AS n FROM career_facts').get()).toEqual(
      { n: 1 },
    );
    expect(old.prepare('SELECT count(*) AS n FROM applications').get()).toEqual(
      { n: 0 },
    );
    const fk = old
      .prepare("PRAGMA foreign_key_list('applications')")
      .all() as Array<{ table: string; from: string }>;
    expect(
      fk
        .filter((f) => f.table === 'opportunities')
        .map((f) => f.from)
        .sort(),
    ).toEqual(['job_id', 'user_id']);
    old.close();
  });
  it('enforces owner references, uniqueness and bounded fields in the database', () => {
    sql
      .prepare(
        'INSERT INTO opportunities(user_id,id,fingerprint,content) VALUES(?,?,?,?)',
      )
      .run('owner', 'j', 'f', '{}');
    const insert = (
      user: string,
      id: string,
      jobId: string,
      status = 'preparing',
      applied: string | null = null,
    ) =>
      sql
        .prepare(
          "INSERT INTO applications(user_id,id,job_id,status,applied_on,created_at,updated_at) VALUES(?,?,?,?,?,'t','t')",
        )
        .run(user, id, jobId, status, applied);
    expect(() => insert('other', 'a1', 'j')).toThrow(/FOREIGN KEY/);
    expect(() => insert('owner', 'a2', 'missing')).toThrow(/FOREIGN KEY/);
    expect(() => insert('owner', 'a3', 'j', 'hired')).toThrow(/CHECK/);
    expect(() => insert('owner', 'a4', 'j', 'applied', 'yesterday')).toThrow(
      /CHECK/,
    );
    insert('owner', 'a5', 'j');
    expect(() => insert('owner', 'a6', 'j')).toThrow(/UNIQUE/);
    expect(() =>
      sql
        .prepare("UPDATE applications SET notes=? WHERE id='a5'")
        .run('x'.repeat(2001)),
    ).toThrow(/CHECK/);
  });
});

describe('create, update, remove and persistence', () => {
  it('creates one preparing record from an owned job and keeps it after a reload', async () => {
    const { c, jobId } = await withJob();
    expect(
      (await c.send({ action: 'application_create', job: jobId })).status,
    ).toBe(200);
    const s = await c.state(); // a fresh GET is what a reload does
    expect(s.applications).toHaveLength(1);
    expect(s.applications[0]).toMatchObject({
      jobId,
      status: 'preparing',
      appliedOn: null,
      dueOn: null,
      nextAction: '',
      notes: '',
    });
    expect(s.applications[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.jobs[0]!.disposition).toBe('open');
  });
  it('rejects a duplicate and a stale write without creating a second record', async () => {
    const { c, jobId } = await withJob();
    const rev = (await c.state()).revision;
    expect(
      (await c.send({ action: 'application_create', job: jobId }, rev)).status,
    ).toBe(200);
    const again = await c.send({ action: 'application_create', job: jobId });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ code: 'DUPLICATE_APPLICATION' });
    const stale = await c.send(
      { action: 'application_create', job: jobId },
      rev,
    );
    expect(stale.status).toBe(409);
    expect((await c.state()).applications).toHaveLength(1);
  });
  it('updates status, dates, next action and notes; Berlin dates are plain calendar dates', async () => {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    const id = (await c.state()).applications[0]!.id;
    const today = berlinToday();
    const res = await c.send({
      action: 'application_update',
      id,
      status: 'applied',
      appliedOn: today,
      dueOn: '2099-01-31',
      nextAction: 'Nachfragen per E-Mail vorbereiten',
      notes: 'Beworben über das Portal.',
    });
    expect(res.status).toBe(200);
    const a = (await c.state()).applications[0]!;
    expect(a).toMatchObject({
      status: 'applied',
      appliedOn: today,
      dueOn: '2099-01-31',
      nextAction: 'Nachfragen per E-Mail vorbereiten',
    });
    expect(a.updatedAt >= a.createdAt).toBe(true);
  });
  it('validates transitions, corrections and dates', async () => {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    const id = (await c.state()).applications[0]!.id;
    const base = {
      action: 'application_update',
      id,
      appliedOn: null,
      dueOn: null,
      nextAction: '',
      notes: '',
    };
    const code = async (r: Response) =>
      z.object({ code: z.string().optional() }).parse(await r.json()).code;
    expect(await code(await c.send({ ...base, status: 'offer' }))).toBe(
      'INVALID_TRANSITION',
    );
    expect(
      (await c.send({ ...base, status: 'offer', correction: true })).status,
    ).toBe(200);
    expect(
      await code(
        await c.send({
          ...base,
          status: 'applied',
          appliedOn: '2999-01-01',
          correction: true,
        }),
      ),
    ).toBe('INVALID_DATE');
    expect(
      await code(
        await c.send({ ...base, status: 'applied', appliedOn: '2026-02-30' }),
      ),
    ).toBe('INVALID');
    expect(
      await code(
        await c.send({ ...base, status: 'applied', appliedOn: 'tomorrow' }),
      ),
    ).toBe('INVALID');
    expect(
      await code(
        await c.send({
          ...base,
          status: 'preparing',
          appliedOn: berlinToday(),
          correction: true,
        }),
      ),
    ).toBe('INVALID_DATE');
    expect(await code(await c.send({ ...base, status: 'hired' }))).toBe(
      'INVALID',
    );
    expect(
      await code(
        await c.send({
          ...base,
          status: 'applied',
          nextAction: 'x'.repeat(501),
        }),
      ),
    ).toBe('INVALID');
    expect((await c.state()).applications[0]!.status).toBe('offer');
    // a terminal state may be corrected only explicitly, and no history is invented
    expect((await c.send({ ...base, status: 'rejected' })).status).toBe(200);
    expect(await code(await c.send({ ...base, status: 'interview' }))).toBe(
      'INVALID_TRANSITION',
    );
    expect(
      (await c.send({ ...base, status: 'interview', correction: true })).status,
    ).toBe(200);
  });
  it('removes only the tracker record and requires explicit confirmation', async () => {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    const id = (await c.state()).applications[0]!.id;
    expect((await c.send({ action: 'application_remove', id })).status).toBe(
      400,
    );
    expect(
      (await c.send({ action: 'application_remove', id, confirm: false }))
        .status,
    ).toBe(400);
    expect(
      (await c.send({ action: 'application_remove', id, confirm: true }))
        .status,
    ).toBe(200);
    const s = await c.state();
    expect(s.applications).toEqual([]);
    expect(s.jobs).toHaveLength(1);
    expect(
      (await c.send({ action: 'application_create', job: jobId })).status,
    ).toBe(200);
  });
  it('keeps job disposition and application status independent', async () => {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    const id = (await c.state()).applications[0]!.id;
    await c.send({
      action: 'disposition',
      id: jobId,
      status: 'dismissed',
      feedback: 'no',
    });
    let s = await c.state();
    expect(s.jobs[0]!.disposition).toBe('dismissed');
    expect(s.applications[0]!.status).toBe('preparing');
    await c.send({
      action: 'application_update',
      id,
      status: 'applied',
      appliedOn: null,
      dueOn: null,
      nextAction: '',
      notes: '',
    });
    s = await c.state();
    expect(s.applications[0]!.status).toBe('applied');
    expect(s.jobs[0]!.disposition).toBe('dismissed');
  });
  it('lets an incomplete or stale review be tracked and leaves the manual review working', async () => {
    const { c, jobId } = await withJob();
    expect(
      (await c.send({ action: 'application_create', job: jobId })).status,
    ).toBe(200);
    const review = await c.send({
      action: 'disposition',
      id: jobId,
      status: 'saved',
      feedback: 'still reviewing',
    });
    expect(review.status).toBe(200);
    expect((await c.state()).jobs[0]!.disposition).toBe('saved');
  });
});

describe('owner scope', () => {
  it("denies referencing, updating or removing another owner's records", async () => {
    const a = await withJob('owner', 'A role');
    await a.c.send({ action: 'application_create', job: a.jobId });
    const appId = (await a.c.state()).applications[0]!.id;
    const b = as('other');
    const code = async (r: Response) =>
      z.object({ code: z.string().optional() }).parse(await r.json()).code;
    expect(
      await code(await b.send({ action: 'application_create', job: a.jobId })),
    ).toBe('NOT_FOUND');
    expect(
      await code(
        await b.send({
          action: 'application_update',
          id: appId,
          status: 'applied',
          appliedOn: null,
          dueOn: null,
          nextAction: '',
          notes: 'x',
        }),
      ),
    ).toBe('NOT_FOUND');
    expect(
      await code(
        await b.send({
          action: 'application_remove',
          id: appId,
          confirm: true,
        }),
      ),
    ).toBe('NOT_FOUND');
    expect((await b.state()).applications).toEqual([]);
    const mine = (await a.c.state()).applications[0]!;
    expect(mine.notes).toBe('');
  });
  it('ignores a client-supplied owner and unknown fields', async () => {
    const { c, jobId } = await withJob();
    const res = await c.send({
      action: 'application_create',
      job: jobId,
      user_id: 'other',
    });
    expect(res.status).toBe(400);
    expect(sql.prepare('SELECT count(*) AS n FROM applications').get()).toEqual(
      { n: 0 },
    );
  });
  it('shows each owner only their own applications to the same job text', async () => {
    const a = await withJob('owner');
    const b = await withJob('other');
    await a.c.send({ action: 'application_create', job: a.jobId });
    await b.c.send({ action: 'application_create', job: b.jobId });
    expect((await a.c.state()).applications.map((x) => x.jobId)).toEqual([
      a.jobId,
    ]);
    expect((await b.c.state()).applications.map((x) => x.jobId)).toEqual([
      b.jobId,
    ]);
  });
});

describe('private preparation drafts', () => {
  const fact = {
    kind: 'project',
    mode: 'fact',
    text: 'Synthetic SQL project.',
    quote: '',
    source: 'manual',
  };
  const errorCode = async (response: Response) =>
    z.object({ code: z.string() }).parse(await response.json()).code;
  async function prepare() {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    await c.send({ action: 'fact', fact });
    const state = await c.state();
    const id = state.facts[0]!.id;
    const review = {
      action: 'review',
      id: jobId,
      constraints: [],
      reviews: [{ quote: 'SQL required.', status: 'met', evidenceIds: [id] }],
    };
    expect((await c.send(review)).status).toBe(200);
    const slot = {
      applicationId: state.applications[0]!.id,
      documentType: 'cv',
      language: 'de',
    };
    const draft = {
      action: 'draft_save',
      ...slot,
      content: '  Synthetischer Entwurf.\n',
      evidenceIds: [id],
      reviewConfirmed: true,
    };
    return { c, id, draft, review, slot };
  }

  it('adds draft slots without changing an existing application or journal revision', () => {
    const old = new DatabaseSync(':memory:');
    try {
      for (const name of migrations.slice(0, 4))
        old.exec(readFileSync('migrations/' + name, 'utf8'));
      old.exec(`
        INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES('u','i','s','t');
        INSERT INTO opportunities(user_id,id,fingerprint,content) VALUES('u','j','f','{}');
        INSERT INTO applications(user_id,id,job_id,status,notes,created_at,updated_at)
          VALUES('u','a','j','applied','Synthetic note.','t','t');
        INSERT INTO journal_changes(user_id,revision) VALUES('u',1);
      `);
      old.exec(readFileSync('migrations/0005_application_drafts.sql', 'utf8'));
      expect(
        old.prepare('SELECT status, notes FROM applications').get(),
      ).toEqual({ status: 'applied', notes: 'Synthetic note.' });
      expect(
        old.prepare('SELECT revision, profile_edit FROM journal_changes').get(),
      ).toEqual({ revision: 1, profile_edit: 0 });
      expect(
        old.prepare('SELECT count(*) AS n FROM application_drafts').get(),
      ).toEqual({ n: 0 });
    } finally {
      old.close();
    }
  });

  it('upserts a slot with explicit review, keeps the exact text, and deletes drafts with the application', async () => {
    const { c, draft, slot } = await prepare();
    const revision = (await c.state()).revision;
    expect((await c.send(draft, revision)).status).toBe(200);
    expect((await c.state()).drafts[0]).toMatchObject({
      ...slot,
      content: draft.content,
      evidenceIds: draft.evidenceIds,
      status: 'reviewed',
      stale: false,
      version: 'preparation-v1',
    });
    expect(await errorCode(await c.send(draft, revision))).toBe(
      'STALE_REVISION',
    );
    const changed = { ...draft, content: 'Edited.', reviewConfirmed: false };
    expect((await c.send(changed)).status).toBe(200);
    expect(
      (await c.send({ ...changed, language: 'en', documentType: 'letter' }))
        .status,
    ).toBe(200);
    expect((await c.state()).drafts).toHaveLength(2);
    expect(
      (await c.state()).drafts.find((d) => d.language === 'de'),
    ).toMatchObject({
      content: 'Edited.',
      status: 'draft',
      stale: false,
    });
    const remove = { action: 'draft_remove', ...slot, confirm: true };
    expect((await c.send(remove, revision)).status).toBe(409);
    expect((await c.send({ ...remove, confirm: false })).status).toBe(400);
    expect((await c.send(remove)).status).toBe(200);
    expect((await c.state()).drafts.map((d) => d.language)).toEqual(['en']);
    await c.send({
      action: 'application_remove',
      id: slot.applicationId,
      confirm: true,
    });
    const state = await c.state();
    expect(state.drafts).toEqual([]);
    expect(state.jobs).toHaveLength(1);
    expect(state.facts).toHaveLength(1);
  });

  it('invalidates reviewed status on a job re-review or any profile edit, including an edit reverted later', async () => {
    const { c, id, draft, review } = await prepare();
    await c.send(draft);
    await c.send(review);
    expect((await c.state()).drafts[0]).toMatchObject({
      status: 'draft',
      stale: true,
      content: draft.content,
    });
    expect((await c.send(draft)).status).toBe(200);
    await c.send({
      action: 'fact',
      id,
      fact: { ...fact, text: 'Edited project.' },
    });
    await c.send({ action: 'fact', id, fact });
    expect((await c.state()).drafts[0]).toMatchObject({
      status: 'draft',
      stale: true,
      content: draft.content,
    });
    expect(await errorCode(await c.send(draft))).toBe('DRAFT_REVIEW_REQUIRED');
    expect(
      await errorCode(await c.send({ ...draft, reviewConfirmed: false })),
    ).toBe('INVALID_DRAFT_EVIDENCE');
    expect(
      (
        await c.send({
          ...draft,
          evidenceIds: [],
          reviewConfirmed: false,
          content: 'Manual rewrite.',
        })
      ).status,
    ).toBe(200);
    expect((await c.state()).drafts[0]).toMatchObject({
      stale: true,
      status: 'draft',
      content: 'Manual rewrite.',
    });
    await c.send(review);
    expect((await c.send(draft)).status).toBe(200);
    expect((await c.state()).drafts[0]).toMatchObject({
      stale: false,
      status: 'reviewed',
    });
  });

  it('rejects foreign slots and foreign, non-fact, unlinked or invalid evidence claims', async () => {
    const { c, draft, slot } = await prepare();
    const other = as('other');
    await other.send({ action: 'fact', fact });
    await c.send({ action: 'fact', fact: { ...fact, mode: 'explore' } });
    await c.send({
      action: 'fact',
      fact: { ...fact, text: 'Confirmed, but not linked.' },
    });
    const owner = await c.state();
    const review = owner.jobs[0]!;
    await c.send({
      action: 'review',
      id: review.id,
      reviews: review.reviews,
      constraints: [],
    });
    expect((await c.send(draft)).status).toBe(200);
    expect((await other.state()).drafts).toEqual([]);
    expect(await errorCode(await other.send(draft))).toBe('NOT_FOUND');
    expect(
      await errorCode(
        await other.send({ action: 'draft_remove', ...slot, confirm: true }),
      ),
    ).toBe('NOT_FOUND');
    expect(() =>
      sql
        .prepare(
          'INSERT INTO application_drafts SELECT ?,application_id,language,document_type,content,evidence_ids,status,version,profile_key,profile_revision,review_revision,updated_at FROM application_drafts WHERE user_id=?',
        )
        .run('other', 'owner'),
    ).toThrow(/FOREIGN KEY/);
    for (const id of [
      (await other.state()).facts[0]!.id,
      ...owner.facts
        .filter((f) => !draft.evidenceIds.includes(f.id))
        .map((f) => f.id),
    ]) {
      expect(
        await errorCode(await c.send({ ...draft, evidenceIds: [id] })),
      ).toBe('INVALID_DRAFT_EVIDENCE');
    }
    for (const input of [
      { content: 'x'.repeat(16001) },
      { language: 'ko' },
      { evidenceIds: [...draft.evidenceIds, ...draft.evidenceIds] },
    ]) {
      expect((await c.send({ ...draft, ...input })).status).toBe(400);
    }
    expect((await c.state()).drafts[0]?.content).toBe(draft.content);
  });

  it('allows a private manual draft when no job review exists', async () => {
    const { c, jobId } = await withJob();
    await c.send({ action: 'application_create', job: jobId });
    const draft = {
      action: 'draft_save',
      applicationId: (await c.state()).applications[0]!.id,
      documentType: 'letter',
      language: 'en',
      content: 'Manual draft.',
      evidenceIds: [],
    };
    expect(
      await errorCode(await c.send({ ...draft, reviewConfirmed: true })),
    ).toBe('DRAFT_REVIEW_REQUIRED');
    expect((await c.send({ ...draft, reviewConfirmed: false })).status).toBe(
      200,
    );
  });
});

describe('growth persistence', () => {
  const quote = 'SQL required.';
  const edit = {
    title: 'Synthetic SQL exercise',
    purpose: 'Group synthetic rows.',
    deliverable: 'A query with an expected result.',
    minutes: 35,
  };
  async function sample(status: 'gap' | 'unknown' = 'gap') {
    const { c, jobId } = await withJob();
    await c.send({
      action: 'fact',
      fact: {
        kind: 'project',
        mode: 'fact',
        text: 'Synthetic project.',
        quote: '',
        source: 'manual',
      },
    });
    const review = {
      action: 'review',
      id: jobId,
      reviews: [{ quote, status, evidenceIds: [] }],
      constraints: [],
    };
    expect((await c.send(review)).status).toBe(200);
    expect(
      (await c.send({ action: 'growth_select', jobId, selected: true })).status,
    ).toBe(200);
    return {
      c,
      jobId,
      review,
      create: {
        action: 'learning_create',
        jobId,
        quote,
        skill: 'sql',
        ...edit,
        status: 'accepted',
      },
    };
  }

  it('persists selection, label and editable task status, and preserves text and facts after review changes', async () => {
    const { c, jobId, review, create } = await sample();
    const label = { action: 'growth_label', jobId, quote, label: 'excel' };
    expect((await c.send(label)).status).toBe(200);
    expect((await c.state()).growthScope[0]?.labels).toEqual([
      { quote, label: 'excel' },
    ]);
    expect((await c.send(create)).status).toBe(422);
    expect((await c.send({ ...label, label: null })).status).toBe(200);
    const initial = await c.state();
    expect((await c.send(create, initial.revision)).status).toBe(200);
    expect((await c.send(create, initial.revision)).status).toBe(409);
    expect((await c.send(create)).status).toBe(409);
    const id = (await c.state()).learningTasks[0]!.id;
    const update = {
      action: 'learning_update',
      id,
      ...edit,
      title: 'Edited SQL exercise',
      status: 'completed',
      completionNote: 'Synthetic result recorded.',
    };
    expect((await c.send(update)).status).toBe(200);
    const finished = await c.state();
    expect(finished.learningTasks[0]).toMatchObject({
      id,
      title: update.title,
      status: 'completed',
      completionNote: update.completionNote,
    });
    expect(finished.facts).toEqual(initial.facts);
    await c.send(review);
    const afterReview = await c.state();
    expect(afterReview.learningTasks[0]).toEqual(finished.learningTasks[0]);
    expect(
      learningIsStale(
        afterReview,
        afterReview.jobs[0]!,
        afterReview.learningTasks[0]!,
      ),
    ).toBe(true);
    expect(
      (await c.send({ action: 'learning_remove', id, confirm: false })).status,
    ).toBe(400);
    expect(
      (await c.send({ action: 'learning_remove', id, confirm: true })).status,
    ).toBe(200);
    expect((await c.state()).learningTasks).toEqual([]);
  });

  it('keeps task and sample writes owner-private and rejects unknown or unreviewed sources', async () => {
    const { c, jobId, create } = await sample('unknown');
    const other = as('other');
    expect(
      (await other.send({ action: 'growth_select', jobId, selected: true }))
        .status,
    ).toBe(404);
    expect((await other.send(create)).status).toBe(404);
    expect((await c.send(create)).status).toBe(422);
    expect(
      (await c.send({ ...create, quote: 'Invented requirement.' })).status,
    ).toBe(422);
    const { c: owner, jobId: ownedId } = await withJob(
      'owner',
      'Unreviewed example',
    );
    await owner.send({
      action: 'growth_select',
      jobId: ownedId,
      selected: true,
    });
    expect((await owner.send({ ...create, jobId: ownedId })).status).toBe(422);
    expect((await other.state()).growthScope).toEqual([]);
    expect((await other.state()).learningTasks).toEqual([]);
    expect(() =>
      sql
        .prepare(
          'INSERT INTO growth_scope(user_id,job_id,selected,labels) VALUES(?,?,1,?)',
        )
        .run('other', jobId, '[]'),
    ).toThrow(/FOREIGN KEY/);
  });

  it('keeps rejection explicit and rejects foreign edits, deletes, invalid fields and stale reviews', async () => {
    const { c, create } = await sample();
    expect((await c.send({ ...create, minutes: 181 })).status).toBe(400);
    expect((await c.send({ ...create, status: 'rejected' })).status).toBe(200);
    const snapshot = await c.state();
    const task = snapshot.learningTasks[0]!;
    expect(task.status).toBe('rejected');
    const other = as('other');
    const update = {
      action: 'learning_update',
      id: task.id,
      ...edit,
      status: 'completed',
      completionNote: '',
    };
    expect((await other.send(update)).status).toBe(404);
    expect(
      (
        await other.send({
          action: 'learning_remove',
          id: task.id,
          confirm: true,
        })
      ).status,
    ).toBe(404);
    expect((await c.send(update)).status).toBe(422);
    const fact = snapshot.facts[0]!;
    await c.send({
      action: 'fact',
      id: fact.id,
      fact: {
        kind: fact.kind,
        mode: fact.mode,
        source: fact.source,
        text: 'Updated synthetic project.',
        quote: fact.quote,
      },
    });
    const changed = await c.state();
    expect(changed.learningTasks[0]).toEqual(task);
    expect(learningIsStale(changed, changed.jobs[0]!, task)).toBe(true);
    expect((await c.send(create)).status).toBe(422);
  });
});
