import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { Hono } from 'hono';
import journal, { type Runtime } from '../../src/worker/journal';
import { ServiceIssue } from '../../src/worker/ai';
import { journalSchema } from '../../src/shared/journal';

// Synthetic data only. Real SQLite with the real migrations behind a D1-shaped adapter.
export const migrationFiles = () =>
  readdirSync('migrations')
    .filter((n) => n.endsWith('.sql'))
    .sort();

export function migrate(sql: DatabaseSync, names = migrationFiles()) {
  names.forEach((n) => sql.exec(readFileSync('migrations/' + n, 'utf8')));
}

class Statement {
  args: SQLInputValue[] = [];
  constructor(
    readonly sql: DatabaseSync,
    readonly query: string,
  ) {}
  bind(...args: SQLInputValue[]) {
    this.args = args;
    return this;
  }
  execute() {
    const stmt = this.sql.prepare(this.query);
    if (/^\s*SELECT/i.test(this.query)) return { results: stmt.all(...this.args) };
    return { results: [], meta: stmt.run(...this.args) };
  }
  first(column?: string) {
    const row = this.sql.prepare(this.query).get(...this.args) as
      | Record<string, unknown>
      | undefined;
    return Promise.resolve(row === undefined ? null : column ? row[column] : row);
  }
  run() {
    return Promise.resolve(this.execute());
  }
  all() {
    return Promise.resolve(this.execute());
  }
}

export function d1(sql: DatabaseSync) {
  return {
    prepare: (q: string) => new Statement(sql, q),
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
}

export function addUsers(sql: DatabaseSync, ids = ['owner', 'other']) {
  ids.forEach((u) =>
    sql
      .prepare('INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)')
      .run(u, 'test', u, 'test'),
  );
}

/** The journal routes with the user fixed by the harness, bypassing authentication. */
export function as(sql: DatabaseSync, user: string, env: Record<string, unknown> = {}) {
  const db = d1(sql);
  const app = new Hono<Runtime>();
  app.use('*', async (c, next) => {
    c.set('userId', user);
    await next();
  });
  app.route('/api/journal', journal);
  app.onError((e, c) =>
    e instanceof ServiceIssue
      ? c.json({ code: e.code }, e.status)
      : c.json({ code: 'INVALID', message: e.message }, 400),
  );
  const request = (path: string, init?: RequestInit) =>
    app.request('http://localhost/api/journal' + path, init, { DB: db, ...env });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    request(path, {
      method: 'POST',
      headers: {
        Origin: 'http://localhost',
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const state = async () =>
    journalSchema.parse(await (await request('')).json());
  const send = async (command: unknown, revision?: number) =>
    post('', { revision: revision ?? (await state()).revision, command });
  return { request, post, state, send, db };
}
