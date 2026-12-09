import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BRIEFING_SCHEDULE,
  type BriefingSchedule,
} from '../../src/shared/briefing-schedule';
import { berlinToday } from '../../src/shared/applications';
import { summarizeActions } from '../../src/shared/briefing';
import { journalSchema } from '../../src/shared/journal';
import {
  BRIEFING_LEASE_MS,
  deleteBriefing,
  dispatchScheduledBriefing,
  resumeBriefing,
  startBriefing,
  viewBriefings,
} from '../../src/worker/briefing';
import journal, { loadJournal, type Runtime } from '../../src/worker/journal';
import { ServiceIssue } from '../../src/worker/ai';

let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  for (const name of readdirSync('migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort())
    sql.exec(readFileSync('migrations/' + name, 'utf8'));
  for (const user of ['owner', 'other'])
    sql
      .prepare(
        'INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)',
      )
      .run(user, 'test', user, 'test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  sql.close();
});

class Statement {
  args: SQLInputValue[] = [];
  constructor(readonly query: string) {}
  bind(...args: SQLInputValue[]) {
    this.args = args;
    return this;
  }
  first(field?: string) {
    const row = sql.prepare(this.query).get(...this.args);
    return field ? (row?.[field] ?? null) : (row ?? null);
  }
  run() {
    return { meta: sql.prepare(this.query).run(...this.args) };
  }
  execute() {
    return this.query.startsWith('SELECT')
      ? { results: sql.prepare(this.query).all(...this.args) }
      : { ...this.run(), results: [] };
  }
}
const db = {
  prepare: (query: string) => new Statement(query),
  batch(statements: Statement[]) {
    sql.exec('BEGIN');
    try {
      const results = statements.map((statement) => statement.execute());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  },
} as unknown as D1Database;

const owner = 'owner';
const load = () => loadJournal(db, owner, {});
const start = (key = crypto.randomUUID(), clock?: () => number) =>
  startBriefing(db, owner, key, load, clock);
// Pass the injected clock where a test fakes time: the default is the real clock, which made
// these assertions depend on today's date.
const view = (user = owner, now = new Date()) =>
  viewBriefings(db, user, 0, { localWorkflow: false }, now);
const updateJournal = () =>
  sql
    .prepare('INSERT INTO journal_changes(user_id,revision) VALUES(?,1)')
    .run(owner);

describe('manual briefing persistence', () => {
  it('deduplicates concurrent starts, enforces one active run and finalizes an empty journal only once', async () => {
    const network = vi.fn(() => {
      throw new Error('network not expected');
    });
    vi.stubGlobal('fetch', network);
    const key = crypto.randomUUID();
    const [opened, same] = await Promise.all([start(key), start(key)]);
    expect(same.id).toBe(opened.id);
    await expect(start()).rejects.toMatchObject({ code: 'BRIEFING_ACTIVE' });
    const results = await Promise.all([
      resumeBriefing(db, owner, opened.id, load),
      resumeBriefing(db, owner, opened.id, load),
    ]);
    expect(results.some((result) => result.state === 'complete')).toBe(true);
    expect(await resumeBriefing(db, owner, opened.id, load)).toMatchObject({
      id: opened.id,
      checkpoint: 5,
      state: 'complete',
    });
    const archive = (await view()).archive;
    expect(archive).toHaveLength(1);
    expect(archive[0]).toMatchObject({
      runId: opened.id,
      stale: false,
      content: {
        snapshot: { recordedJobs: 0, reviewedJobs: 0, activeVerifiedJobs: 0 },
        opportunities: { shortlist: [], followUp: [] },
        searchedProviders: 0,
        paidMicrousd: 0,
      },
    });
    expect(network).not.toHaveBeenCalled();
  });

  it('resumes a failed stage from its saved checkpoints and keeps the previous good briefing', async () => {
    const first = await start();
    await resumeBriefing(db, owner, first.id, load);
    const second = await start();
    const fail = () =>
      Promise.reject(new Error('synthetic fault with sensitive details'));
    const failed = await resumeBriefing(db, owner, second.id, fail);
    expect(failed).toMatchObject({
      state: 'failed',
      checkpoint: 1,
      errorCode: 'stage_failed',
    });
    expect((await view()).archive.map((entry) => entry.runId)).toEqual([
      first.id,
    ]);
    expect(JSON.stringify(await view())).not.toContain('sensitive details');
    const before = sql
      .prepare(
        'SELECT content FROM briefing_checkpoints WHERE run_id=? AND stage=1',
      )
      .get(second.id);
    expect(await resumeBriefing(db, owner, second.id, load)).toMatchObject({
      state: 'complete',
      checkpoint: 5,
    });
    expect(
      sql
        .prepare(
          'SELECT content FROM briefing_checkpoints WHERE run_id=? AND stage=1',
        )
        .get(second.id),
    ).toEqual(before);
    expect((await view()).archive).toHaveLength(2);
  });

  it('lets an expired lease resume while fencing out the old process', async () => {
    let now = Date.parse('2026-12-08T12:00:00Z');
    const clock = () => now;
    const run = await start(undefined, clock);
    let release!: () => void;
    let arrived!: () => void;
    const waiting = new Promise<void>((done) => {
      release = done;
    });
    const entered = new Promise<void>((done) => {
      arrived = done;
    });
    const old = resumeBriefing(
      db,
      owner,
      run.id,
      async () => {
        arrived();
        await waiting;
        return load();
      },
      clock,
    );
    try {
      await entered;
      expect((await view(owner, new Date(now))).run).toMatchObject({
        state: 'running',
        checkpoint: 1,
      });
      expect(
        await resumeBriefing(db, owner, run.id, load, clock),
      ).toMatchObject({ state: 'running', checkpoint: 1 });
      now += BRIEFING_LEASE_MS + 1;
      expect(
        await resumeBriefing(db, owner, run.id, load, clock),
      ).toMatchObject({ state: 'complete', checkpoint: 5 });
    } finally {
      release();
    }
    await old;
    expect((await view()).archive).toHaveLength(1);
    expect(
      sql
        .prepare(
          'SELECT count(*) AS n FROM briefing_checkpoints WHERE run_id=?',
        )
        .get(run.id),
    ).toEqual({ n: 5 });
  });

  it('rejects a mixed journal revision even if a stage loads the old snapshot successfully', async () => {
    const first = await start();
    await resumeBriefing(db, owner, first.id, load);
    const newer = await start();
    const changed = await resumeBriefing(db, owner, newer.id, async () => {
      const pin = await load();
      updateJournal();
      return pin;
    });
    expect(changed).toMatchObject({
      state: 'stale',
      checkpoint: 1,
      errorCode: 'input_changed',
    });
    expect((await view()).archive).toEqual([
      expect.objectContaining({ runId: first.id, stale: true }),
    ]);
    const fresh = await start();
    expect((await resumeBriefing(db, owner, fresh.id, load)).state).toBe(
      'complete',
    );
    expect(
      (await view()).archive
        .filter((entry) => !entry.stale)
        .map((entry) => entry.runId),
    ).toEqual([fresh.id]);
  });

  it('keeps archive and mutations tenant-private, enforces same-origin and removes checkpoint data on deletion', async () => {
    const key = crypto.randomUUID();
    const run = await start(key);
    await resumeBriefing(db, owner, run.id, load);
    await expect(
      resumeBriefing(db, 'other', run.id, load),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(deleteBriefing(db, 'other', run.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await view('other')).toMatchObject({ run: null, archive: [] });

    const app = new Hono<Runtime>();
    app.use('*', async (c, next) => {
      c.set('userId', owner);
      await next();
    });
    app.route('/api/journal', journal);
    app.onError((e, c) =>
      e instanceof ServiceIssue
        ? c.json({ code: e.code }, e.status)
        : c.json({ code: 'INVALID' }, 400),
    );
    const post = (body: object, origin = 'http://localhost') =>
      app.request(
        'http://localhost/api/journal/briefing',
        {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        { DB: db },
      );
    expect(
      (
        await post(
          { action: 'delete', id: run.id, confirm: true },
          'https://example.org',
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post({
          action: 'delete',
          id: run.id,
          confirm: true,
          userId: 'other',
        })
      ).status,
    ).toBe(400);
    expect(
      (await post({ action: 'delete', id: run.id, confirm: true })).status,
    ).toBe(200);
    expect((await view()).archive).toEqual([]);
    expect(
      sql
        .prepare(
          'SELECT count(*) AS n FROM briefing_checkpoints WHERE run_id=?',
        )
        .get(run.id),
    ).toEqual({ n: 0 });
    expect((await start(key)).id).toBe(run.id);
    await resumeBriefing(db, owner, run.id, load);
    expect((await view()).archive).toEqual([]);
  });

  it.each([
    ['2026-03-29T22:15:00Z', '2026-03-30'],
    ['2026-10-25T22:15:00Z', '2026-10-25'],
  ])(
    'uses the Berlin day across DST for %s and orders overdue owner actions',
    async (utc, day) => {
      const run = await start(undefined, () => Date.parse(utc));
      expect(run.localDay).toBe(day);
      expect(berlinToday(new Date(utc))).toBe(day);
      const state = journalSchema.parse({
        ...(await load()),
        applications: [
          {
            id: crypto.randomUUID(),
            jobId: crypto.randomUUID(),
            status: 'applied',
            appliedOn: null,
            dueOn: day,
            nextAction: 'Synthetic action',
            notes: '',
            createdAt: utc,
            updatedAt: utc,
          },
          {
            id: crypto.randomUUID(),
            jobId: crypto.randomUUID(),
            status: 'interview',
            appliedOn: null,
            dueOn: '2026-03-01',
            nextAction: '',
            notes: '',
            createdAt: utc,
            updatedAt: utc,
          },
          {
            id: crypto.randomUUID(),
            jobId: crypto.randomUUID(),
            status: 'withdrawn',
            appliedOn: null,
            dueOn: day,
            nextAction: 'Synthetic old action',
            notes: '',
            createdAt: utc,
            updatedAt: utc,
          },
        ],
      });
      const actions = summarizeActions(state, day);
      expect(actions.applications.map(({ timing }) => timing)).toEqual([
        'overdue',
        'today',
      ]);
      expect(actions.applicationCount).toBe(2);
      expect(JSON.stringify(actions)).not.toContain('Synthetic action');
    },
  );
});

describe('scheduled briefing persistence', () => {
  const settings = {
    ...DEFAULT_BRIEFING_SCHEDULE,
    enabled: true,
    localTime: '02:30',
  };
  const search = {
    ...settings,
    discoveryEnabled: true,
    terms: ['Synthetic design'],
    location: 'Berlin',
  };
  const fixed = (utc: string) => () => Date.parse(utc);
  const post = (
    who: string,
    revision: number,
    settings: BriefingSchedule,
    confirmSearch = false,
  ) => {
    const app = new Hono<Runtime>();
    app.use('*', async (c, next) => {
      c.set('userId', who);
      await next();
    });
    app.route('/api/journal', journal);
    app.onError((e, c) =>
      e instanceof ServiceIssue
        ? c.json({ code: e.code }, e.status)
        : c.json({ code: 'INVALID' }, 400),
    );
    return app.request(
      'http://localhost/api/journal',
      {
        method: 'POST',
        headers: {
          Origin: 'http://localhost',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          revision,
          command: { action: 'briefing_schedule', settings, confirmSearch },
        }),
      },
      { DB: db },
    );
  };
  const save = async (value: BriefingSchedule) => {
    expect(
      (await post(owner, (await load()).revision, value, true)).status,
    ).toBe(200);
  };
  const scheduledRows = () =>
    sql
      .prepare(
        'SELECT user_id,scheduled_day,state FROM briefing_runs WHERE scheduled_day IS NOT NULL ORDER BY scheduled_day',
      )
      .all();

  it('starts disabled, requires confirmation, protects revisions and keeps opt-in private', async () => {
    const clock = fixed('2026-10-25T05:00:00Z');
    expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
      'disabled',
    );
    expect((await post(owner, 0, search)).status).toBe(422);
    expect((await post(owner, 0, search, true)).status).toBe(200);
    expect((await post(owner, 0, { ...search, enabled: false })).status).toBe(
      409,
    );
    expect((await loadJournal(db, 'other', {})).briefingSchedule.enabled).toBe(
      false,
    );
    expect(
      await dispatchScheduledBriefing(
        db,
        'other',
        () => loadJournal(db, 'other', {}),
        clock,
      ),
    ).toBe('disabled');
    expect((await post(owner, 1, { ...search, enabled: false })).status).toBe(
      200,
    );
    expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
      'disabled',
    );
    expect(scheduledRows()).toEqual([]);

    await save(search);
    let read = false;
    const racingLoad = async () => {
      const snapshot = await load();
      if (!read) {
        read = true;
        await save({ ...search, enabled: false });
      }
      return snapshot;
    };
    expect(await dispatchScheduledBriefing(db, owner, racingLoad, clock)).toBe(
      'disabled',
    );
    expect(scheduledRows()).toEqual([]);
  });

  it('serializes overlapping manual and scheduled starts, using one run across the repeated Berlin hour', async () => {
    await save(settings);
    const first = fixed('2026-10-25T00:30:00Z');
    const second = fixed('2026-10-25T01:10:00Z');
    expect(
      await dispatchScheduledBriefing(
        db,
        owner,
        load,
        fixed('2026-10-25T00:29:00Z'),
      ),
    ).toBe('not_due');
    const manual = await start(undefined, first);
    expect(await dispatchScheduledBriefing(db, owner, load, first)).toBe(
      'busy',
    );
    expect(scheduledRows()).toEqual([]);
    await resumeBriefing(db, owner, manual.id, load, first);
    const status = await Promise.all([
      dispatchScheduledBriefing(db, owner, load, first),
      dispatchScheduledBriefing(db, owner, load, second),
    ]);
    expect(status).toContain('processed');
    expect(await dispatchScheduledBriefing(db, owner, load, second)).toBe(
      'unchanged',
    );
    expect(scheduledRows()).toEqual([
      { user_id: owner, scheduled_day: '2026-10-25', state: 'complete' },
    ]);
    expect((await view()).archive.map((entry) => entry.trigger).sort()).toEqual(
      ['manual', 'scheduled'],
    );
  });

  it('skips missed days and preserves the previous good briefing on partial discovery', async () => {
    await save(search);
    const first = fixed('2026-12-01T10:00:00Z');
    const later = fixed('2026-12-04T10:00:00Z');
    const manual = await start(undefined, first);
    await resumeBriefing(db, owner, manual.id, load, first);
    const probe = vi.fn(async () => {});
    const failed = vi.fn(() =>
      Promise.reject(new Error('synthetic provider failure')),
    );
    const network = vi.fn(() => {
      throw new Error('network not expected');
    });
    vi.stubGlobal('fetch', network);
    expect(
      await dispatchScheduledBriefing(db, owner, load, later, {
        arbeitnow: { configured: true, authorization: 'offline_test', probe },
        adzuna: {
          configured: true,
          authorization: 'offline_test',
          probe: failed,
        },
      }),
    ).toBe('processed');
    expect(scheduledRows()).toEqual([
      { user_id: owner, scheduled_day: '2026-12-04', state: 'complete' },
    ]);
    const archive = (await view()).archive;
    expect(archive).toHaveLength(2);
    expect(
      archive.find((entry) => entry.runId === manual.id)?.content.discovery,
    ).toBeUndefined();
    expect(
      archive.find((entry) => entry.trigger === 'scheduled')?.content,
    ).toMatchObject({
      searchedProviders: 0,
      discovery: { status: 'partial', liveRequests: 0 },
    });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(network).not.toHaveBeenCalled();
  });

  it('recovers an expired lease on the same scheduled day and fences the old process', async () => {
    await save(search);
    let time = Date.parse('2026-12-08T10:00:00Z');
    const clock = () => time;
    let entered!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((done) => {
      entered = done;
    });
    const wait = new Promise<void>((done) => {
      release = done;
    });
    const first = dispatchScheduledBriefing(db, owner, load, clock, {
      arbeitnow: {
        configured: true,
        authorization: 'offline_test',
        probe: async () => {
          entered();
          await wait;
        },
      },
      adzuna: { configured: false, authorization: 'blocked' },
    });
    try {
      await arrived;
      expect((await view(owner, new Date(time))).run).toMatchObject({
        state: 'running',
        trigger: 'scheduled',
      });
      time += BRIEFING_LEASE_MS + 1;
      expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
        'processed',
      );
    } finally {
      release();
    }
    await first;
    expect(scheduledRows()).toEqual([
      { user_id: owner, scheduled_day: '2026-12-08', state: 'complete' },
    ]);
    expect((await view()).archive).toHaveLength(1);
  });

  it('lets an opt-out fence in-flight work and keeps pending previous days from blocking today', async () => {
    await save(search);
    let time = Date.parse('2026-12-08T10:00:00Z');
    const clock = () => time;
    let entered!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((done) => {
      entered = done;
    });
    const wait = new Promise<void>((done) => {
      release = done;
    });
    const first = dispatchScheduledBriefing(db, owner, load, clock, {
      arbeitnow: {
        configured: true,
        authorization: 'offline_test',
        probe: async () => {
          entered();
          await wait;
        },
      },
      adzuna: { configured: false, authorization: 'blocked' },
    });
    try {
      await arrived;
      await save({ ...search, enabled: false });
      expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
        'disabled',
      );
    } finally {
      release();
    }
    await first;
    expect((await view()).archive).toEqual([]);
    expect(scheduledRows()).toEqual([
      { user_id: owner, scheduled_day: '2026-12-08', state: 'stale' },
    ]);
    await save(search);
    expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
      'unchanged',
    );
    time = Date.parse('2026-12-09T10:00:00Z');
    expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
      'processed',
    );
    expect((await view()).archive).toHaveLength(1);
    expect((await view('other')).archive).toEqual([]);
  });
  it('retires an expired previous-day attempt when today becomes due', async () => {
    await save(search);
    let time = Date.parse('2026-12-08T22:59:45Z');
    const clock = () => time;
    let entered!: () => void;
    let release!: () => void;
    const arrived = new Promise<void>((done) => {
      entered = done;
    });
    const waiting = new Promise<void>((done) => {
      release = done;
    });
    const abandoned = dispatchScheduledBriefing(db, owner, load, clock, {
      arbeitnow: {
        configured: true,
        authorization: 'offline_test',
        probe: async () => {
          entered();
          await waiting;
        },
      },
      adzuna: { configured: false, authorization: 'blocked' },
    });
    try {
      await arrived;
      time = Date.parse('2026-12-09T01:30:00Z');
      expect(await dispatchScheduledBriefing(db, owner, load, clock)).toBe(
        'processed',
      );
    } finally {
      release();
    }
    await abandoned;
    expect(scheduledRows()).toEqual([
      { user_id: owner, scheduled_day: '2026-12-08', state: 'stale' },
      { user_id: owner, scheduled_day: '2026-12-09', state: 'complete' },
    ]);
    expect((await view()).archive.map((entry) => entry.localDay)).toEqual([
      '2026-12-09',
    ]);
  });
});
