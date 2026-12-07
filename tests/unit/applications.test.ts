import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import journal, { type Runtime } from '../../src/worker/journal';
import { journalSchema, type Journal } from '../../src/shared/journal';
import { berlinToday } from '../../src/shared/applications';
import { ServiceIssue } from '../../src/worker/ai';

// Synthetic data only. Real SQLite with the real migrations and the real Hono routes.
const migrations = [
  '0001_users.sql',
  '0002_journal.sql',
  '0003_cached_usage.sql',
  '0004_applications.sql',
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
