import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adzunaConfigured,
  adzunaUrl,
  discoverAdzuna,
  mapAdzuna,
  safeAdzunaLink,
} from '../../src/worker/adzuna';
import { ServiceIssue } from '../../src/worker/ai';
import journal, { type Runtime } from '../../src/worker/journal';

// Synthetic credentials and listings only. No real Adzuna request is made.
const env = { ADZUNA_APP_ID: 'synthid1', ADZUNA_APP_KEY: 'synthetic-key-0001' };
const ad = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Synthetic role ${id}`,
  description: 'Short <strong>snippet</strong> &amp; more',
  created: '2026-12-01T10:00:00Z',
  redirect_url: `https://www.adzuna.de/land/ad/${id}?v=ABC&se=x`,
  location: { display_name: 'Köln, Nordrhein-Westfalen' },
  company: { display_name: 'Synthetic GmbH' },
  ...extra,
});
const reply = (results: unknown[], count?: number) =>
  new Response(JSON.stringify({ results, ...(count === undefined ? {} : { count }) }));
const stub = (make: () => Response | Promise<Response>) => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(make());
  });
  return calls;
};
afterEach(() => vi.unstubAllGlobals());

describe('configuration', () => {
  it('is disabled without credentials and never calls the network', async () => {
    const calls = stub(() => reply([]));
    for (const bad of [{}, { ADZUNA_APP_ID: 'synthid1' }, { ADZUNA_APP_ID: 'a b', ADZUNA_APP_KEY: 'x&y=z' }]) {
      expect(adzunaConfigured(bad)).toBe(false);
      await expect(discoverAdzuna(bad, 'sql', '')).rejects.toMatchObject({
        code: 'ADZUNA_NOT_CONFIGURED',
        status: 409,
      });
    }
    expect(calls).toHaveLength(0);
    expect(adzunaConfigured(env)).toBe(true);
  });
});

describe('request', () => {
  it('targets only the documented Germany endpoint with encoded German terms', async () => {
    const calls = stub(() => reply([]));
    await discoverAdzuna(env, 'Müller & Söhne Fachkraft', 'Köln/Bonn');
    const u = new URL(calls[0]!.url);
    expect(`${u.origin}${u.pathname}`).toBe('https://api.adzuna.com/v1/api/jobs/de/search/1');
    expect(u.searchParams.get('what_and')).toBe('Müller & Söhne Fachkraft');
    expect(u.searchParams.get('where')).toBe('Köln/Bonn');
    expect(u.searchParams.get('results_per_page')).toBe('25');
    expect(calls[0]!.url).toContain('M%C3%BCller%20%26%20S%C3%B6hne%20Fachkraft');
    expect(calls[0]!.url).not.toContain('+');
    expect(calls[0]!.init.redirect).toBe('error');
    expect(calls).toHaveLength(1);
  });
  it('omits empty filters', () => {
    const q = new URL(adzunaUrl({ id: 'a1b2', key: 'k1k2' }, '', '')).searchParams;
    expect([...q.keys()].sort()).toEqual(['app_id', 'app_key', 'content-type', 'results_per_page', 'sort_by']);
  });
  it('sends no career data: only query, location and credentials', async () => {
    const calls = stub(() => reply([]));
    await discoverAdzuna(env, 'sql', 'berlin');
    const keys = [...new URL(calls[0]!.url).searchParams.keys()].sort();
    expect(keys).toEqual(['app_id', 'app_key', 'content-type', 'results_per_page', 'sort_by', 'what_and', 'where']);
  });
});

describe('results', () => {
  it('normalises ads with source-scoped IDs and snippet excerpts', async () => {
    stub(() => reply([ad('123'), ad('456', { company: undefined })], 80));
    const feed = await discoverAdzuna(env, 'sql', '');
    expect(feed.provider).toBe('adzuna');
    expect(feed.items[0]).toEqual({
      title: 'Synthetic role 123',
      company: 'Synthetic GmbH',
      url: 'https://www.adzuna.de/land/ad/123?v=ABC&se=x',
      location: 'Köln, Nordrhein-Westfalen',
      excerpt: 'Short snippet & more',
      sourceId: 'adzuna:123',
      posted: '2026-12-01T10:00:00Z',
    });
    expect(feed.items[1]?.company).toBe('');
    expect(feed.coverage).toMatchObject({
      pagesSearched: 1,
      maxPages: 1,
      returned: 2,
      providerTotal: 80,
      status: 'limit',
      stop: 'page_limit',
    });
  });
  it('treats an empty result as complete and distinguishes it from errors', async () => {
    stub(() => reply([], 0));
    const feed = await discoverAdzuna(env, 'nomatch', '');
    expect(feed.items).toEqual([]);
    expect(feed.coverage).toMatchObject({ returned: 0, status: 'complete', stop: 'end' });
  });
  it('drops unsafe links and invalid IDs and counts them; removes duplicate IDs', () => {
    const mapped = mapAdzuna({
      results: [
        ad('1'),
        ad('2', { redirect_url: 'http://www.adzuna.de/land/ad/2' }),
        ad('3', { redirect_url: 'https://evil.example/adzuna.de' }),
        ad('4', { redirect_url: 'https://u:p@www.adzuna.de/x' }),
        ad('5', { redirect_url: 'javascript:alert(1)' }),
        ad('bad id!'),
        ad('1'),
      ],
    });
    expect(mapped.items.map((i) => i.sourceId)).toEqual(['adzuna:1']);
    expect(mapped).toMatchObject({ skipped: 5, duplicates: 1, scanned: 7 });
    expect(safeAdzunaLink('https://notadzuna.de/x')).toBeNull();
    expect(safeAdzunaLink('https://adzuna.de.evil.example/x')).toBeNull();
    expect(safeAdzunaLink('https://www.adzuna.de/x')).toBe('https://www.adzuna.de/x');
  });
  it('accepts numeric IDs', () => {
    expect(mapAdzuna({ results: [ad('1', { id: 777 })] }).items[0]?.sourceId).toBe('adzuna:777');
  });
});

describe('failures and limits', () => {
  it.each([
    [401, 'ADZUNA_REJECTED', 502],
    [403, 'ADZUNA_REJECTED', 502],
    [429, 'ADZUNA_RATE_LIMIT', 429],
    [404, 'ADZUNA_UNAVAILABLE', 502],
    [500, 'ADZUNA_UNAVAILABLE', 502],
    [503, 'ADZUNA_UNAVAILABLE', 502],
  ])('maps HTTP %i to %s', async (status, code, http) => {
    stub(() => new Response('denied', { status }));
    await expect(discoverAdzuna(env, '', '')).rejects.toMatchObject({ code, status: http });
  });
  it.each([
    ['malformed JSON', () => new Response('{nope')],
    ['wrong shape', () => new Response(JSON.stringify({ results: 'x' }))],
    ['row missing fields', () => reply([{ id: '1' }])],
    ['too many rows', () => reply(Array.from({ length: 51 }, (_, i) => ad(String(i))))],
    ['oversized body', () => new Response('x'.repeat(1_000_001))],
  ])('%s is a source error', async (_n, make) => {
    stub(make);
    await expect(discoverAdzuna(env, '', '')).rejects.toMatchObject({ code: 'ADZUNA_UNAVAILABLE' });
  });
  it('times out on a stalled response', async () => {
    vi.stubGlobal(
      'fetch',
      (_u: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    await expect(discoverAdzuna(env, '', '', { deadlineMs: 30 })).rejects.toMatchObject({
      code: 'ADZUNA_UNAVAILABLE',
    });
  });
  it('never leaks the key or request URL through errors', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      Promise.reject(new Error(`network failure for ${url}`)),
    );
    const error = await discoverAdzuna(env, '', '').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceIssue);
    expect(JSON.stringify([error, String(error), (error as Error).message])).not.toContain('synthetic-key-0001');
    expect(JSON.stringify(error)).not.toContain('app_key');
  });
});

describe('provider selection through the API', () => {
  const app = (bindings: Record<string, string>) => {
    const api = new Hono<Runtime>();
    api.use('*', async (c, next) => {
      c.set('userId', 'owner');
      await next();
    });
    api.route('/api/journal', journal);
    api.onError((e, c) =>
      c.json({ code: e instanceof ServiceIssue ? e.code : 'INVALID' }, e instanceof ServiceIssue ? e.status : 400),
    );
    return (path: string, body?: unknown) =>
      api.request(
        'http://localhost/api/journal' + path,
        body === undefined
          ? {}
          : {
              method: 'POST',
              headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            },
        bindings,
      );
  };
  it('reports Adzuna as disabled until both server settings exist', async () => {
    expect(await (await app({})('/discover/providers')).json()).toEqual({
      providers: [
        { id: 'arbeitnow', enabled: true },
        { id: 'adzuna', enabled: false },
      ],
    });
    const on = await (await app(env)('/discover/providers')).json();
    expect(JSON.stringify(on)).not.toContain('synthetic-key');
    expect(on).toMatchObject({ providers: [{}, { id: 'adzuna', enabled: true }] });
  });
  it('refuses Adzuna when unconfigured without any outbound request', async () => {
    const calls = stub(() => reply([]));
    const res = await app({})('/discover', { query: 'sql', location: '', provider: 'adzuna' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ code: 'ADZUNA_NOT_CONFIGURED' });
    expect(calls).toHaveLength(0);
  });
  it('keeps Arbeitnow as the default and never touches Adzuna for it', async () => {
    const calls = stub(
      () =>
        new Response(
          JSON.stringify({
            data: [
              {
                title: 'Synthetic SQL role',
                company_name: 'Synthetic',
                url: 'https://example.org/a',
                location: 'Berlin',
                description: '<p>x</p>',
              },
            ],
            links: { next: null },
          }),
        ),
    );
    const res = await app(env)('/discover', { query: 'sql', location: '' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ provider: 'arbeitnow', items: [{}] });
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(['www.arbeitnow.com']);
  });
  it('calls only Adzuna when selected and rejects unknown providers', async () => {
    const calls = stub(() => reply([ad('9')], 1));
    const res = await app(env)('/discover', { query: 'sql', location: 'Berlin', provider: 'adzuna' });
    expect(await res.json()).toMatchObject({ provider: 'adzuna', items: [{ sourceId: 'adzuna:9' }] });
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(['api.adzuna.com']);
    expect((await app(env)('/discover', { query: '', location: '', provider: 'other' })).status).toBe(400);
  });
});
