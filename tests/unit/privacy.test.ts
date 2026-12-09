import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, migrate } from '../support/d1';
import { seed, taskId } from '../support/seed';
import {
  CONTENT_TABLES,
  EXPORT_FORMAT,
  RESET_PHRASE,
  RETAINED_TABLES,
} from '../../src/worker/privacy';

// Synthetic data only.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql);
});
afterEach(() => sql.close());

const count = (table: string, user = 'owner') =>
  Number((sql.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id=?`).get(user) as { n: number }).n);

describe('private table inventory', () => {
  it('lists every table that has a user_id column, so a new migration cannot be missed', () => {
    const tables = (sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
      .map((t) => t.name)
      .filter((name) =>
        (sql.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).some((col) => col.name === 'user_id' || (name === 'users' && col.name === 'id')),
      );
    expect([...tables].sort()).toEqual([...CONTENT_TABLES, ...RETAINED_TABLES].sort());
  });
});

describe('owner export', () => {
  it('returns the owner records only, as versioned private JSON', async () => {
    const c = await seed(sql, 'owner');
    await seed(sql, 'other');
    const res = await c.request('/export');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="reroot-export-\d{4}-\d{2}-\d{2}\.json"$/);
    const data = await res.json<{ format: string; version: number; tables: Record<string, Record<string, unknown>[]> }>();
    expect(data.format).toBe(EXPORT_FORMAT);
    expect(data.version).toBe(1);
    for (const table of CONTENT_TABLES) expect(data.tables[table]!.length, table).toBeGreaterThan(0);
    const text = JSON.stringify(data);
    expect(text).not.toContain(taskId('other'));
    expect(text).not.toContain('"user_id"');
    expect(text).not.toContain('cache_key');
    expect(data.tables.ai_usage!.map((r) => r.id).sort()).toEqual(['held-owner', 'u1-owner']);
    expect(data.tables.opportunities![0]!.content).toMatchObject({ title: 'Synthetic role' });
  });
});

describe('private record reset', () => {
  const body = (revision: number, confirm: string = RESET_PHRASE) => ({ revision, confirm });

  it('removes personal content, keeps other owners, and keeps the spend ledger intact', async () => {
    const c = await seed(sql, 'owner');
    await seed(sql, 'other');
    const ledger = () => sql.prepare('SELECT id,reservation,actual,input_tokens,output_tokens FROM ai_usage WHERE user_id=? ORDER BY id').all('owner');
    const before = ledger();
    const otherBefore = CONTENT_TABLES.map((t) => count(t, 'other'));
    const revision = (await c.state()).revision;
    const res = await c.post('/reset', body(revision));
    expect(res.status).toBe(200);
    for (const t of CONTENT_TABLES) expect(count(t), t).toBe(0);
    expect(CONTENT_TABLES.map((t) => count(t, 'other'))).toEqual(otherBefore);
    expect(ledger()).toEqual(before);
    expect(sql.prepare('SELECT count(*) AS n FROM ai_usage WHERE user_id=? AND result IS NOT NULL').get('owner')).toEqual({ n: 0 });
    expect(sql.prepare('SELECT count(*) AS n FROM ai_usage WHERE user_id=? AND result IS NOT NULL').get('other')).toEqual({ n: 1 });
    expect(sql.prepare('SELECT count(*) AS n FROM users WHERE id=?').get('owner')).toEqual({ n: 1 });
    const after = await c.state();
    expect(after.revision).toBe(revision + 1);
    expect(after.facts).toEqual([]);
    // The uncertain reservation still counts toward spend and still blocks nothing it should not.
    expect(after.usage.held).toBe(250000);
    expect(after.usage.spent).toBe(40000);
  });

  it.each([
    ['wrong phrase', (r: number) => body(r, 'delete')],
    ['missing phrase', (r: number) => ({ revision: r })],
    ['extra field', (r: number) => ({ ...body(r), user: 'other' })],
  ])('refuses %s without deleting', async (_name, make) => {
    const c = await seed(sql, 'owner');
    const res = await c.post('/reset', make((await c.state()).revision));
    expect(res.status).toBe(400);
    expect(count('career_facts')).toBe(1);
  });

  it('refuses a stale revision', async () => {
    const c = await seed(sql, 'owner');
    const res = await c.post('/reset', body((await c.state()).revision - 1));
    expect(res.status).toBe(409);
    expect(count('career_facts')).toBe(1);
  });

  it('requires the same origin and JSON', async () => {
    const c = await seed(sql, 'owner');
    const revision = (await c.state()).revision;
    expect((await c.post('/reset', body(revision), { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await c.request('/reset', { method: 'POST', headers: { Origin: 'http://localhost' }, body: JSON.stringify(body(revision)) })).status).toBe(403);
    expect(count('career_facts')).toBe(1);
  });

  it('is blocked while a briefing run is active and deletes nothing', async () => {
    const c = await seed(sql, 'owner');
    sql.exec("UPDATE briefing_runs SET state='running',checkpoint=1,lease_token='22222222-2222-4222-8222-222222222222',lease_until=99999999999999 WHERE user_id='owner'");
    const res = await c.post('/reset', body((await c.state()).revision));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ code: 'BRIEFING_ACTIVE' });
    for (const t of CONTENT_TABLES) expect(count(t), t).toBeGreaterThan(0);
  });

  it('turns the batch into a no-op when a run starts after the check', async () => {
    const c = await seed(sql, 'owner');
    const { resetStatements } = await import('../../src/worker/privacy');
    sql.exec("UPDATE briefing_runs SET state='queued',checkpoint=0 WHERE user_id='owner'");
    const revision = (await c.state()).revision;
    c.db.batch(resetStatements(c.db as never, 'owner', revision) as never);
    for (const t of CONTENT_TABLES) expect(count(t), t).toBeGreaterThan(0);
    expect(count('journal_changes')).toBe(revision);
  });

  it('is safe to repeat on an empty workspace', async () => {
    const c = as(sql, 'owner');
    const res = await c.post('/reset', body(0));
    expect(res.status).toBe(200);
    expect((await c.state()).revision).toBe(1);
  });

  it('does not let a late cached AI answer reappear after a reset', async () => {
    const c = await seed(sql, 'owner');
    const revision = (await c.state()).revision;
    await c.post('/reset', body(revision));
    const fenced = sql.prepare('UPDATE ai_usage SET result=? WHERE id=? AND user_id=? AND (SELECT coalesce(max(revision),0) FROM journal_changes WHERE user_id=?)=?').run('{"late":1}', 'u1-owner', 'owner', 'owner', revision);
    expect(fenced.changes).toBe(0);
  });
});
