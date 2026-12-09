import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { z } from 'zod';
import { beforeEach, afterEach, expect, it, vi, describe } from 'vitest';
import journal, { type Runtime } from '../../src/worker/journal';
import { journalSchema } from '../../src/shared/journal';
import { ServiceIssue } from '../../src/worker/ai';

// Exercise the actual Hono repositories over SQLite. Authentication is injected only in this test harness.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  for (const name of [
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
  ])
    sql.exec(readFileSync('migrations/' + name, 'utf8'));
  for (const user of ['owner', 'other'])
    sql
      .prepare(
        'INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)',
      )
      .run(user, 'test', user, 'test');
});
afterEach(() => {
  sql.close();
  vi.unstubAllGlobals();
});
function client(
  user: string,
  route = '',
  bindings: Record<string, string> = {},
) {
  const app = new Hono<Runtime>();
  app.use('*', async (c, next) => {
    c.set('userId', user);
    await next();
  });
  app.route('/api/journal', journal);
  app.onError((e, c) =>
    c.json({ error: 'test' }, e instanceof ServiceIssue ? e.status : 400),
  );
  class Statement {
    args: SQLInputValue[] = [];
    constructor(readonly query: string) {}
    bind(...args: SQLInputValue[]) {
      this.args = args;
      return this;
    }
    first(field: string) {
      return sql.prepare(this.query).get(...this.args)?.[field] ?? null;
    }
    run() {
      return { meta: sql.prepare(this.query).run(...this.args) };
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
  return (revision?: number, command?: unknown, origin = 'http://localhost') =>
    app.request(
      'http://localhost/api/journal' + route,
      revision === undefined
        ? {}
        : {
            method: 'POST',
            headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify(
              route === '/ai' ? command : { revision, command },
            ),
          },
      { DB: db, ...bindings },
    );
}
it('denies foreign job writes, foreign evidence, stale revisions, duplicate snapshots and cross-origin changes', async () => {
  const owner = client('owner'),
    other = client('other');
  const job = {
    title: 'Synthetic role',
    company: '',
    description: 'SQL required',
    url: '',
  };
  const create = { action: 'job', job };
  const first = await owner(0, create);
  expect(first.status).toBe(200);
  const snapshot = journalSchema.parse(await first.json());
  const id = snapshot.jobs[0]!.id;
  expect(journalSchema.parse(await (await other()).json()).jobs).toEqual([]);
  expect(
    (
      await other(0, {
        action: 'disposition',
        id,
        status: 'dismissed',
        feedback: '',
      })
    ).status,
  ).toBe(404);
  expect((await owner(0, create)).status).toBe(409);
  expect((await owner(1, create)).status).toBeGreaterThanOrEqual(400);
  expect((await owner(1, create, 'https://foreign.example')).status).toBe(403);
  const fact = {
    kind: 'technical',
    mode: 'fact',
    text: 'SQL',
    quote: '',
    source: 'manual',
  };
  const foreign = journalSchema.parse(
    await (await other(0, { action: 'fact', fact })).json(),
  ).facts[0]!;
  await owner(1, { action: 'fact', fact });
  const bad = await owner(2, {
    action: 'review',
    id,
    constraints: [],
    reviews: [
      { quote: 'SQL required', status: 'met', evidenceIds: [foreign.id] },
    ],
  });
  expect(bad.status).toBe(422);
  expect(journalSchema.parse(await (await owner()).json()).revision).toBe(2);
});

it.skipIf(process.env.REROOT_LIVE_FEED !== '1')(
  'reviews and reopens actual source requirements with an isolated synthetic profile',
  async () => {
    const response = await fetch(
      'https://www.arbeitnow.com/api/job-board-api',
      { signal: AbortSignal.timeout(12000), redirect: 'error' },
    );
    expect(response.status).toBe(200);
    const feed = z
      .object({
        data: z.array(
          z.object({
            title: z.string(),
            company_name: z.string(),
            url: z.url(),
            description: z.string(),
          }),
        ),
      })
      .parse(await response.json());
    // Use two actual list items transiently. Never write provider copy to fixtures or logs.
    const candidates = feed.data.map((row) => ({
      row,
      quotes: [...row.description.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((m) =>
          m[1]!
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .trim(),
        )
        .filter(
          (line) =>
            line.length > 10 && line.length < 500 && !line.includes('\n'),
        ),
    }));
    const selected = candidates.find(
      ({ quotes }) => quotes.length >= 2 && quotes[0] !== quotes[1],
    );
    expect(selected).toBeDefined();
    const { row, quotes } = selected!;
    const owner = client('owner');
    expect(
      (
        await owner(0, {
          action: 'fact',
          fact: {
            kind: 'project',
            mode: 'fact',
            text: 'Documented software handovers',
            quote: '',
            source: 'manual',
          },
        })
      ).status,
    ).toBe(200);
    const added = await owner(1, {
      action: 'job',
      job: {
        title: row.title,
        company: row.company_name,
        url: row.url,
        description: quotes.slice(0, 2).join('\n'),
      },
    });
    const job = journalSchema.parse(await added.json()).jobs[0]!;
    expect(job.requirements).toHaveLength(2);
    const reviews = job.requirements.map((r) => ({
      quote: r.quote,
      status: 'unknown',
      evidenceIds: [],
    }));
    expect(
      (
        await owner(2, {
          action: 'review',
          id: job.id,
          reviews,
          constraints: [],
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await owner(3, {
          action: 'disposition',
          id: job.id,
          status: 'saved',
          feedback: '',
        })
      ).status,
    ).toBe(200);
    const reopened = journalSchema.parse(await (await owner()).json()).jobs[0]!;
    expect(reopened).toMatchObject({
      title: row.title,
      url: row.url,
      reviews,
      disposition: 'saved',
    });
    expect(reopened.profileKey).not.toBe('');
  },
  20000,
);

it('reserves before a provider call, reconciles cached tokens, reuses results and holds uncertain requests', async () => {
  const bindings = {
    OPENAI_API_KEY: 'synthetic',
    AI_POLICY: JSON.stringify({
      default: {
        model: 'synthetic',
        priceVersion: 'test',
        validUntil: '2099-01-01T00:00:00Z',
        // Must exceed the 2200-token output budget plus the request; a smaller context is rejected before reserving.
        contextTokens: 10000,
        inputPerMillion: 1000000,
        cachedInputPerMillion: 500000,
        outputPerMillion: 2000000,
      },
    }),
  };
  const ask = client('owner', '/ai', bindings);
  const provider = vi.fn((url: string) => {
    if (url.endsWith('/models/synthetic'))
      return Promise.resolve(Response.json({ id: 'synthetic' }));
    expect(
      sql.prepare('SELECT count(*) n FROM ai_usage WHERE actual IS NULL').get()
        ?.n,
    ).toBe(1);
    return Promise.resolve(
      Response.json({
        status: 'completed',
        usage: {
          input_tokens: 100,
          input_tokens_details: { cached_tokens: 20 },
          output_tokens: 10,
        },
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({ question: 'What was your role?' }),
              },
            ],
          },
        ],
      }),
    );
  });
  vi.stubGlobal('fetch', provider);
  expect((await ask(0, { task: 'interview' })).status).toBe(200);
  expect(
    sql.prepare('SELECT actual,cached_tokens FROM ai_usage').get(),
  ).toMatchObject({ actual: 110, cached_tokens: 20 });
  expect((await ask(0, { task: 'interview' })).status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(2);
  provider.mockImplementation((url: string) =>
    url.endsWith('/models/synthetic')
      ? Promise.resolve(Response.json({ id: 'synthetic' }))
      : Promise.reject(new Error('synthetic timeout')),
  );
  expect((await ask(0, { task: 'cv', text: 'Sample' })).status).toBe(502);
  expect(
    sql.prepare('SELECT reservation FROM ai_usage WHERE actual IS NULL').get()
      ?.reservation,
  ).toBe(14400); // 10000 input tokens at 1 + 2200 output tokens at 2 micro-USD per token
});

// ---- AI gateway readiness (Milestone 5A.1). Mocked transport only: no network, no key. ----
const policyBindings = (override: Record<string, unknown> = {}) => ({
  OPENAI_API_KEY: 'synthetic',
  AI_POLICY: JSON.stringify({
    default: {
      model: 'synthetic',
      priceVersion: 'test',
      validUntil: '2099-01-01T00:00:00Z',
      contextTokens: 10000,
      inputPerMillion: 1000000,
      cachedInputPerMillion: 500000,
      outputPerMillion: 2000000,
      ...override,
    },
  }),
});
const completed = (
  text: string,
  usage: unknown = {
    input_tokens: 100,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens: 10,
  },
  extra: Record<string, unknown> = {},
) =>
  Response.json({
    status: 'completed',
    usage,
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    ...extra,
  });
const mockProvider = (respond: () => Response) => {
  const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    (url) =>
      Promise.resolve(
        url.endsWith('/models/synthetic')
          ? Response.json({ id: 'synthetic' })
          : respond(),
      ),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};
const responseCalls = (fetcher: ReturnType<typeof mockProvider>) =>
  fetcher.mock.calls.filter(([url]) => String(url).endsWith('/responses'));
const heldRows = () =>
  Number(
    sql.prepare('SELECT count(*) n FROM ai_usage WHERE actual IS NULL').get()
      ?.n,
  );
const usageRows = () =>
  Number(sql.prepare('SELECT count(*) n FROM ai_usage').get()?.n);
const question = JSON.stringify({ question: 'What was your role?' });

it('sends a strict, unstored, standard-tier request with no secret in the body', async () => {
  const fetcher = mockProvider(() => completed(question));
  const ask = client('owner', '/ai', policyBindings());
  expect((await ask(0, { task: 'interview' })).status).toBe(200);
  const init = responseCalls(fetcher)[0]![1]!;
  const raw = init.body as string;
  const body = JSON.parse(raw) as Record<string, unknown>;
  expect(body).toMatchObject({
    model: 'synthetic',
    store: false,
    service_tier: 'default',
    max_output_tokens: 2200,
    text: { format: { type: 'json_schema', name: 'interview', strict: true } },
  });
  expect(raw).not.toMatch(/minLength|maxLength/);
  expect(raw).not.toContain('Bearer');
  expect(init.redirect).toBe('error');
});

it.each([
  [
    'a non-standard service tier',
    completed(question, undefined, { service_tier: 'flex' }),
  ],
  [
    'cache writes priced separately',
    completed(question, {
      input_tokens: 100,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 5 },
      output_tokens: 10,
    }),
  ],
  [
    'cached tokens above input tokens',
    completed(question, {
      input_tokens: 10,
      input_tokens_details: { cached_tokens: 20 },
      output_tokens: 1,
    }),
  ],
  [
    'usage missing the token detail object',
    completed(question, { input_tokens: 10, output_tokens: 1 }),
  ],
  ['usage null', completed(question, null)],
])(
  'holds the reservation and stores nothing for %s',
  async (_name, response) => {
    mockProvider(() => response.clone());
    const ask = client('owner', '/ai', policyBindings());
    expect((await ask(0, { task: 'interview' })).status).toBe(502);
    expect(heldRows()).toBe(1);
    expect(
      sql.prepare('SELECT result FROM ai_usage').get()?.result ?? null,
    ).toBeNull();
  },
);

it.each([
  [
    'a refusal',
    {
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'refusal', refusal: 'I cannot help.' }],
        },
      ],
    },
  ],
  [
    'an incomplete response',
    {
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [{ type: 'reasoning', summary: [] }],
    },
  ],
  [
    'text that is not JSON',
    {
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'output_text', text: 'sorry' }] },
      ],
    },
  ],
])(
  'bills reported usage, rejects the result and stores nothing for %s',
  async (_name, partial) => {
    mockProvider(() =>
      Response.json({
        ...partial,
        usage: {
          input_tokens: 100,
          input_tokens_details: { cached_tokens: 0 },
          output_tokens: 50,
        },
      }),
    );
    const ask = client('owner', '/ai', policyBindings());
    expect((await ask(0, { task: 'interview' })).status).toBe(502);
    expect(heldRows()).toBe(0);
    expect(
      sql.prepare('SELECT actual,result FROM ai_usage').get(),
    ).toMatchObject({ actual: 200, result: null });
  },
);

it('fails closed without a call for an expired policy, an over-limit reservation or an oversized request', async () => {
  const fetcher = mockProvider(() => completed(question));
  const expired = client(
    'owner',
    '/ai',
    policyBindings({ validUntil: '2000-01-01T00:00:00Z' }),
  );
  expect((await expired(0, { task: 'interview' })).status).toBe(503);
  // 10000 input tokens at $200 per million is $2 for one call, above the $1 call limit.
  const costly = client(
    'owner',
    '/ai',
    policyBindings({ inputPerMillion: 200000000, cachedInputPerMillion: 1 }),
  );
  expect((await costly(0, { task: 'interview' })).status).toBe(429);
  const add = client('owner');
  for (let i = 0; i < 6; i++)
    expect(
      (
        await add(i, {
          action: 'fact',
          fact: {
            kind: 'project',
            mode: 'fact',
            text: 'x'.repeat(2000),
            quote: '',
            source: 'manual',
          },
        })
      ).status,
    ).toBe(200);
  const ask = client('owner', '/ai', policyBindings());
  expect((await ask(0, { task: 'interview' })).status).toBe(422);
  expect(usageRows()).toBe(0);
  expect(responseCalls(fetcher)).toHaveLength(0);
});

it('stops all new calls after any settled cost exceeded its reservation', async () => {
  const fetcher = mockProvider(() => completed(question));
  sql
    .prepare(
      "INSERT INTO ai_usage(id,user_id,created_at,model,price_version,task,cache_key,reservation,actual) VALUES('over','other','2026-12-01T00:00:00Z','m','p','t','k',10,11)",
    )
    .run();
  const ask = client('owner', '/ai', policyBindings());
  expect((await ask(0, { task: 'interview' })).status).toBe(429);
  expect(responseCalls(fetcher)).toHaveLength(0);
  expect(usageRows()).toBe(1);
});

// ---- Isolated smoke guard (Milestone 5B.1). Mocked transport only. ----
describe('smoke guard', () => {
  const guarded = (smoke: unknown) => {
    const base = JSON.parse(policyBindings().AI_POLICY) as Record<string, unknown>;
    return { OPENAI_API_KEY: 'synthetic', AI_POLICY: JSON.stringify({ ...base, smoke }) };
  };
  // Reservation is 14400 micro-USD per request with the shared fixture (10000 + 2200 tokens).
  it('stops at the call limit even though the application caps would allow more', async () => {
    const fetcher = mockProvider(() => completed(question));
    const ask = client('owner', '/ai', guarded({ maxCalls: 2, ceilingMicroUsd: 500000 }));
    expect((await ask(0, { task: 'interview' })).status).toBe(200);
    // A different task avoids the result cache so each call needs its own reservation.
    expect((await ask(0, { task: 'cv', text: 'Alpha' })).status).toBe(502);
    expect((await ask(0, { task: 'cv', text: 'Beta' })).status).toBe(429);
    expect(responseCalls(fetcher)).toHaveLength(2);
    expect(usageRows()).toBe(2);
  });

  it('stops at the spend ceiling counting held reservations and settled cost', async () => {
    const fetcher = mockProvider(() => completed(question));
    const ask = client('owner', '/ai', guarded({ maxCalls: 2, ceilingMicroUsd: 14500 }));
    expect((await ask(0, { task: 'interview' })).status).toBe(200);
    // 120 settled + a new 14400 reservation is 14520, above the 14500 ceiling.
    const res = await ask(0, { task: 'cv', text: 'Alpha' });
    expect(res.status).toBe(429);
    expect(responseCalls(fetcher)).toHaveLength(1);
  });

  it('counts rows from every owner because the guard is for an isolated database', async () => {
    mockProvider(() => completed(question));
    const ask = client('owner', '/ai', guarded({ maxCalls: 1, ceilingMicroUsd: 500000 }));
    expect((await ask(0, { task: 'interview' })).status).toBe(200);
    const other = client('other', '/ai', guarded({ maxCalls: 1, ceilingMicroUsd: 500000 }));
    expect((await other(0, { task: 'interview' })).status).toBe(429);
  });

  it.each([
    ['three calls', { maxCalls: 3, ceilingMicroUsd: 500000 }],
    ['a ceiling above USD 0.50', { maxCalls: 2, ceilingMicroUsd: 500001 }],
    ['zero calls', { maxCalls: 0, ceilingMicroUsd: 1000 }],
    ['an unknown key', { maxCalls: 2, ceilingMicroUsd: 1000, extra: true }],
    ['text values', { maxCalls: '2', ceilingMicroUsd: '1000' }],
  ])('treats %s as an invalid policy and makes no request', async (_name, smoke) => {
    const fetcher = mockProvider(() => completed(question));
    const ask = client('owner', '/ai', guarded(smoke));
    expect((await ask(0, { task: 'interview' })).status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
    expect(usageRows()).toBe(0);
  });

  it('leaves normal operation untouched when no smoke limit is configured', async () => {
    mockProvider(() => completed(question));
    const ask = client('owner', '/ai', policyBindings());
    expect((await ask(0, { task: 'interview' })).status).toBe(200);
    expect((await ask(0, { task: 'cv', text: 'Alpha' })).status).toBe(502);
    expect((await ask(0, { task: 'cv', text: 'Beta' })).status).toBe(502);
  });
});
