import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverAll, mergeDuplicates } from '../../src/worker/discovery';
import { ServiceIssue } from '../../src/worker/ai';
import journal, { type Runtime } from '../../src/worker/journal';
import { unifiedSchema, type SourceOutcome } from '../../src/shared/journal';

// Synthetic fixtures only. No request leaves the test process.
const env = { ADZUNA_APP_ID: 'synthid1', ADZUNA_APP_KEY: 'synthetic-key-0001' };
const nowRow = (id: string, extra: Record<string, unknown> = {}) => ({
  slug: `slug-${id}`,
  title: `Synthetic SQL role ${id}`,
  company_name: 'Synthetic GmbH',
  url: `https://arbeitnow.com/view/slug-${id}`,
  location: 'Berlin',
  description: '<p>sql</p>',
  created_at: 1,
  ...extra,
});
const adAd = (id: string) => ({
  id,
  title: `Adzuna SQL role ${id}`,
  description: 'snippet',
  created: '2026-12-01T10:00:00Z',
  redirect_url: `https://www.adzuna.de/land/ad/${id}`,
  location: { display_name: 'Berlin' },
  company: { display_name: 'Other GmbH' },
});
type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
function stub(handlers: { arbeitnow?: Handler; adzuna?: Handler }) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push(url);
    const host = new URL(url).hostname;
    const h = host === 'api.adzuna.com' ? handlers.adzuna : host === 'www.arbeitnow.com' ? handlers.arbeitnow : undefined;
    return h ? Promise.resolve(h(url, init)) : Promise.reject(new Error('unexpected host ' + host));
  });
  return calls;
}
const arbeitnowOk = (rows = [nowRow('1'), nowRow('2')]) => () =>
  new Response(JSON.stringify({ data: rows, links: { next: null } }));
const adzunaOk = (ads = [adAd('10'), adAd('11')]) => () =>
  new Response(JSON.stringify({ results: ads, count: ads.length }));
const never: Handler = (_u, init) =>
  new Promise<Response>(() => {
    void init; // ignores abort on purpose: only the orchestrator deadline can stop this
  });
afterEach(() => vi.unstubAllGlobals());
const byProvider = (r: Awaited<ReturnType<typeof discoverAll>>) =>
  Object.fromEntries(r.sources.map((s) => [s.provider, s]));

describe('all enabled sources', () => {
  it('queries each provider once and keeps grouped, source-labelled results', async () => {
    const calls = stub({ arbeitnow: arbeitnowOk(), adzuna: adzunaOk() });
    const result = unifiedSchema.parse(await discoverAll(env, 'sql', 'berlin'));
    expect(result.ordering).toBe('grouped');
    expect(result.sources.map((s) => s.provider)).toEqual(['arbeitnow', 'adzuna']);
    expect(calls.filter((c) => c.includes('arbeitnow.com'))).toHaveLength(1);
    expect(calls.filter((c) => c.includes('api.adzuna.com'))).toHaveLength(1);
    const s = byProvider(result);
    expect(s.arbeitnow?.items.map((i) => i.sourceId)).toEqual(['slug-1', 'slug-2']);
    expect(s.adzuna?.items.map((i) => i.sourceId)).toEqual(['adzuna:10', 'adzuna:11']);
    expect(s.adzuna?.items[0]?.url).toMatch(/^https:\/\/www\.adzuna\.de\//);
    expect(s.adzuna?.collected).toBeTruthy();
    expect(result.counts).toEqual({ sourceReturned: 4, duplicatesMerged: 0, displayed: 4 });
  });
  it('never contacts an unconfigured provider and reports it as disabled', async () => {
    const calls = stub({ arbeitnow: arbeitnowOk() });
    const result = await discoverAll({}, 'sql', '');
    expect(byProvider(result).adzuna).toMatchObject({ status: 'disabled', items: [], returned: 0 });
    expect(byProvider(result).arbeitnow?.status).toBe('ok');
    expect(calls.every((c) => c.includes('arbeitnow.com'))).toBe(true);
  });
  it('keeps one source when the other fails, with only a fixed error code', async () => {
    stub({
      arbeitnow: arbeitnowOk(),
      adzuna: () => new Response('boom', { status: 500 }),
    });
    const a = await discoverAll(env, 'sql', '');
    expect(byProvider(a).adzuna).toMatchObject({ status: 'failed', error: 'ADZUNA_UNAVAILABLE', items: [] });
    expect(byProvider(a).arbeitnow?.items).toHaveLength(2);
    stub({ arbeitnow: () => new Response('x', { status: 503 }), adzuna: adzunaOk() });
    const b = await discoverAll(env, 'sql', '');
    expect(byProvider(b).arbeitnow).toMatchObject({ status: 'failed', error: 'SOURCE_UNAVAILABLE' });
    expect(byProvider(b).adzuna?.items).toHaveLength(2);
    expect(JSON.stringify([a, b])).not.toContain('synthetic-key');
  });
  it('reports a total failure explicitly instead of faking an empty search', async () => {
    stub({
      arbeitnow: () => new Response('x', { status: 500 }),
      adzuna: () => new Response('x', { status: 401 }),
    });
    const r = await discoverAll(env, 'sql', '');
    expect(r.sources.map((s) => [s.status, s.error])).toEqual([
      ['failed', 'SOURCE_UNAVAILABLE'],
      ['failed', 'ADZUNA_REJECTED'],
    ]);
    expect(r.counts.displayed).toBe(0);
  });
  it('distinguishes empty from partial results', async () => {
    stub({ arbeitnow: arbeitnowOk([]), adzuna: () => new Response(JSON.stringify({ results: [], count: 0 })) });
    const empty = byProvider(await discoverAll(env, 'nomatch', ''));
    expect(empty.arbeitnow?.status).toBe('empty');
    expect(empty.adzuna?.status).toBe('empty');
    let page = 0;
    stub({
      arbeitnow: () => {
        page++;
        return page === 1
          ? new Response(JSON.stringify({ data: [nowRow('1')], links: { next: 'https://www.arbeitnow.com/api/job-board-api?page=2' } }))
          : new Response('x', { status: 500 });
      },
      adzuna: adzunaOk(),
    });
    const partial = byProvider(await discoverAll(env, 'sql', ''));
    expect(partial.arbeitnow).toMatchObject({ status: 'partial', returned: 1 });
    expect(partial.arbeitnow?.coverage?.stop).toBe('error');
  });
  it('enforces an overall deadline and preserves the other source', async () => {
    stub({ arbeitnow: never, adzuna: adzunaOk() });
    const r = await discoverAll(env, 'sql', '', { overallMs: 40 });
    expect(byProvider(r).arbeitnow).toMatchObject({ status: 'failed', error: 'DISCOVERY_DEADLINE' });
    expect(byProvider(r).adzuna?.items).toHaveLength(2);
  });
  it('maps unexpected exceptions to a generic code without their message', async () => {
    stub({
      arbeitnow: () => {
        throw new Error('secret https://x?app_key=abc');
      },
      adzuna: adzunaOk(),
    });
    const r = await discoverAll(env, 'sql', '');
    expect(byProvider(r).arbeitnow?.error).toBe('SOURCE_UNAVAILABLE');
    expect(JSON.stringify(r)).not.toContain('app_key=abc');
  });
});

describe('conservative duplicate handling', () => {
  const item = (provider: 'arbeitnow' | 'adzuna', id: string, url: string, title = 'Same title') => ({
    title,
    company: 'Same Co',
    url,
    location: 'Berlin',
    excerpt: '',
    sourceId: provider === 'adzuna' ? `adzuna:${id}` : id,
  });
  const source = (provider: 'arbeitnow' | 'adzuna', items: ReturnType<typeof item>[]): SourceOutcome => ({
    provider,
    status: 'ok',
    items,
    returned: items.length,
  });
  it('merges only an exact safe vacancy URL and keeps every attribution', () => {
    const { sources, merged } = mergeDuplicates([
      source('arbeitnow', [item('arbeitnow', 'a1', 'https://shared.example/Job/AbC?id=7')]),
      source('adzuna', [item('adzuna', 'z1', 'https://SHARED.example/Job/AbC?id=7&utm_source=x#frag')]),
    ]);
    expect(merged).toBe(1);
    expect(sources[1]?.items).toEqual([]);
    expect(sources[0]?.items[0]?.alsoAt).toEqual([
      { provider: 'adzuna', sourceId: 'adzuna:z1', url: 'https://SHARED.example/Job/AbC?id=7&utm_source=x#frag' },
    ]);
  });
  it('keeps case-different paths, other parameters, ports and same-title listings apart', () => {
    const { sources, merged } = mergeDuplicates([
      source('arbeitnow', [
        item('arbeitnow', 'a1', 'https://x.example/Job/AbC?id=7'),
        item('arbeitnow', 'a2', 'https://x.example/Job/AbC?id=7'.replace('id=7', 'id=8')),
      ]),
      source('adzuna', [
        item('adzuna', 'z1', 'https://x.example/Job/abc?id=7'),
        item('adzuna', 'z2', 'https://x.example:8443/Job/AbC?id=7'),
        item('adzuna', 'z3', 'https://x.example/Job/AbC?id=7&req=9'),
        item('adzuna', 'z4', 'https://www.adzuna.de/land/ad/1'),
      ]),
    ]);
    expect(merged).toBe(0);
    expect(sources.flatMap((s) => s.items)).toHaveLength(6); // identical title/company/location never merge
  });
  it('treats invalid URLs as unmergeable', () => {
    const { merged } = mergeDuplicates([
      source('arbeitnow', [item('arbeitnow', 'a', '')]),
      source('adzuna', [item('adzuna', 'z', '')]),
    ]);
    expect(merged).toBe(0);
  });
});

describe('API compatibility', () => {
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
    return (body: unknown) =>
      api.request(
        'http://localhost/api/journal/discover',
        {
          method: 'POST',
          headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        bindings,
      );
  };
  it('returns the unified shape only for provider "all"', async () => {
    stub({ arbeitnow: arbeitnowOk(), adzuna: adzunaOk() });
    const res = await app(env)({ query: 'sql', location: '', provider: 'all' });
    expect(res.status).toBe(200);
    expect(unifiedSchema.parse(await res.json()).mode).toBe('all');
  });
  it('keeps single-provider and default requests unchanged', async () => {
    const calls = stub({ arbeitnow: arbeitnowOk(), adzuna: adzunaOk() });
    const def = await (await app(env)({ query: 'sql', location: '' })).json();
    expect(def).toMatchObject({ provider: 'arbeitnow' });
    expect(def).not.toHaveProperty('sources');
    const az = await (await app(env)({ query: 'sql', location: '', provider: 'adzuna' })).json();
    expect(az).toMatchObject({ provider: 'adzuna' });
    expect(calls.map((c) => new URL(c).hostname)).toEqual(['www.arbeitnow.com', 'api.adzuna.com']);
  });
  it('still refuses a single Adzuna search when unconfigured and rejects unknown providers', async () => {
    const calls = stub({ arbeitnow: arbeitnowOk() });
    expect((await app({})({ query: '', location: '', provider: 'adzuna' })).status).toBe(409);
    expect((await app({})({ query: '', location: '', provider: 'bing' })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
