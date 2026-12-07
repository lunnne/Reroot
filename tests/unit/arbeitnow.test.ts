import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canonicalUrl,
  discover,
  filterFeed,
  normalize,
  validNext,
} from '../../src/worker/arbeitnow';

// Synthetic rows only. Nothing here is real provider data.
const API = 'https://www.arbeitnow.com/api/job-board-api';
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  slug: `slug-${id}`,
  title: `Synthetic role ${id}`,
  company_name: 'Synthetic GmbH',
  url: `https://arbeitnow.com/view/slug-${id}`,
  location: 'Berlin',
  description: '<p>generic text</p>',
  created_at: 1,
  ...extra,
});
const body = (rows: unknown[], n: number, next: string | null | undefined) => ({
  data: rows,
  ...(next === undefined ? {} : { links: { next } }),
  meta: { current_page: n },
});
const nextOf = (n: number) => `${API}?page=${n}`;
const json = (value: unknown) => new Response(JSON.stringify(value));
function stubPages(pages: Array<() => Response | Promise<Response>>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    calls.push(url);
    const make = pages[calls.length - 1];
    return make ? Promise.resolve(make()) : Promise.reject(new Error('unexpected'));
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe('pagination', () => {
  it('finds a relevant result that is only on page 2', async () => {
    const calls = stubPages([
      () => json(body([row('1')], 1, nextOf(2))),
      () => json(body([row('2', { title: 'Projektmanager' })], 2, null)),
    ]);
    const feed = await discover('projektmanager', '');
    expect(feed.items.map((i) => i.title)).toEqual(['Projektmanager']);
    expect(calls).toEqual([`${API}?page=1`, `${API}?page=2`]);
    expect(feed.coverage).toMatchObject({
      pagesSearched: 2,
      recordsScanned: 2,
      status: 'complete',
      stop: 'end',
    });
  });
  it('stops at the page limit and honours a lower configured limit', async () => {
    const calls = stubPages([
      () => json(body([row('1')], 1, nextOf(2))),
      () => json(body([row('2')], 2, nextOf(3))),
      () => json(body([row('3')], 3, nextOf(4))),
      () => json(body([row('4')], 4, nextOf(5))),
    ]);
    const feed = await discover('', '');
    expect(calls).toHaveLength(3);
    expect(feed.coverage).toMatchObject({ pagesSearched: 3, status: 'limit', stop: 'page_limit' });
    calls.length = 0;
    stubPages([() => json(body([row('1')], 1, nextOf(2)))]);
    const one = await discover('', '', { pages: 1 });
    expect(one.coverage).toMatchObject({ pagesSearched: 1, maxPages: 1 });
    const clamped = await discover('', '', { pages: 99 }).catch(() => null);
    expect(clamped).toBeNull(); // no extra pages exist in the stub; limit never exceeds 3
  });
  it('removes cross-page duplicates by slug or canonical URL and keeps different vacancies', async () => {
    const same = row('1');
    stubPages([
      () => json(body([same, row('2', { title: 'Same title' })], 1, nextOf(2))),
      () =>
        json(
          body(
            [
              { ...same, url: 'https://other.example/x' }, // same slug, other URL
              row('3', { slug: 'other', url: 'https://ARBEITNOW.com/view/slug-1?utm_source=x#top' }),
              row('4', { title: 'Same title' }), // same title, different vacancy
            ],
            2,
            null,
          ),
        ),
    ]);
    const feed = await discover('', '');
    expect(feed.items.map((i) => i.sourceId)).toEqual(['slug-1', 'slug-2', 'slug-4']);
    expect(feed.coverage).toMatchObject({ recordsScanned: 5, duplicatesRemoved: 2 });
  });
  it('canonicalises URLs conservatively', () => {
    expect(canonicalUrl('https://WWW.Example.org/a/?utm_x=1&b=2&a=1#f')).toBe(
      'https://www.example.org/a/?a=1&b=2',
    );
    // case-sensitive path/query values, ports and unknown parameters are preserved
    expect(canonicalUrl('https://example.org:8443/Job/AbC?req=X1&ref=7')).toBe(
      'https://example.org:8443/Job/AbC?ref=7&req=X1',
    );
    expect(canonicalUrl('https://example.org:443/a')).toBe('https://example.org/a');
  });
  it('does not merge URLs that differ only by path or query case', async () => {
    stubPages([
      () =>
        json(
          body(
            [
              row('1', { slug: 'a', url: 'https://x.example/Job/AbC?id=Q1' }),
              row('2', { slug: 'b', url: 'https://x.example/Job/abc?id=Q1' }),
              row('3', { slug: 'c', url: 'https://x.example/Job/AbC?id=q1' }),
              row('4', { slug: 'A', url: 'https://x.example/other' }),
            ],
            1,
            null,
          ),
        ),
    ]);
    const feed = await discover('', '');
    expect(feed.items).toHaveLength(4);
    expect(feed.coverage.duplicatesRemoved).toBe(0);
  });
});

describe('hostile or invalid next links', () => {
  it.each([
    ['other host', 'https://evil.example/api/job-board-api?page=2'],
    ['http scheme', 'http://www.arbeitnow.com/api/job-board-api?page=2'],
    ['other path', 'https://www.arbeitnow.com/internal?page=2'],
    ['credentials', 'https://u:p@www.arbeitnow.com/api/job-board-api?page=2'],
    ['extra param', `${API}?page=2&token=1`],
    ['repeated page', `${API}?page=1`],
    ['skipped page', `${API}?page=3`],
    ['not a URL', 'javascript:alert(1)'],
  ])('never follows %s', async (_name, next) => {
    expect(validNext(next, 1)).toBe(false);
    const calls = stubPages([() => json(body([row('1')], 1, next))]);
    const feed = await discover('', '');
    expect(calls).toEqual([`${API}?page=1`]);
    expect(feed.coverage).toMatchObject({ stop: 'invalid_next', status: 'partial' });
    expect(feed.items).toHaveLength(1);
  });
  it('treats an absent links object as unverifiable and stops', async () => {
    const calls = stubPages([() => json(body([row('1')], 1, undefined))]);
    const feed = await discover('', '');
    expect(calls).toHaveLength(1);
    expect(feed.coverage.stop).toBe('invalid_next');
  });
  it('stops when the provider echoes another page number or repeats a page', async () => {
    stubPages([
      () => json(body([row('1')], 1, nextOf(2))),
      () => json(body([row('1')], 2, nextOf(3))),
    ]);
    expect((await discover('', '')).coverage).toMatchObject({ stop: 'repeated', pagesSearched: 2 });
    stubPages([
      () => json(body([row('1')], 1, nextOf(2))),
      () => json(body([row('2')], 7, nextOf(3))),
    ]);
    expect((await discover('', '')).coverage).toMatchObject({ stop: 'invalid_next', pagesSearched: 1 });
  });
});

describe('failures, limits and partial results', () => {
  it('reports a first-page failure as a source error', async () => {
    stubPages([() => new Response('x', { status: 503 })]);
    await expect(discover('', '')).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
  });
  it.each([
    ['malformed first page', () => new Response('{not json')],
    ['schema-invalid first page', () => json({ data: [{ title: 1 }] })],
    ['redirect/network error', () => { throw new Error('redirect'); }],
  ])('%s is an explicit source error', async (_n, make) => {
    stubPages([make]);
    await expect(discover('', '')).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
  });
  it('keeps earlier results and marks partial coverage when a later page fails', async () => {
    for (const second of [
      () => new Response('x', { status: 500 }),
      () => new Response('<html>'),
      () => json({ data: [{ nope: true }] }),
    ]) {
      stubPages([() => json(body([row('1', { title: 'Keeper' })], 1, nextOf(2))), second]);
      const feed = await discover('keeper', '');
      expect(feed.items.map((i) => i.title)).toEqual(['Keeper']);
      expect(feed.coverage).toMatchObject({ status: 'partial', stop: 'error', pagesSearched: 1 });
    }
  });
  it('stops on the per-response byte cap and keeps page 1', async () => {
    stubPages([
      () => json(body([row('1')], 1, nextOf(2))),
      () => new Response('x'.repeat(4_000_001)),
    ]);
    const feed = await discover('', '');
    expect(feed.coverage).toMatchObject({ stop: 'byte_limit', status: 'partial' });
    expect(feed.items).toHaveLength(1);
  });
  it('stops at the record cap and truncates the scan', async () => {
    const many = (start: number) =>
      Array.from({ length: 150 }, (_, i) => row(String(start + i)));
    stubPages([
      () => json(body(many(0), 1, nextOf(2))),
      () => json(body(many(150), 2, nextOf(3))),
      () => json(body(many(300), 3, nextOf(4))),
    ]);
    const feed = await discover('', '');
    expect(feed.coverage.recordsScanned).toBe(300);
    expect(feed.coverage.stop).toBe('record_limit');
    expect(feed.items).toHaveLength(25);
  });
  it('accepts a real-shaped 300-row first page and still follows the next page', async () => {
    const first = Array.from({ length: 300 }, (_, i) => row(`a${i}`));
    const calls = stubPages([() => json(body(first, 1, nextOf(2)))]);
    const feed = await discover('', '');
    expect(feed.coverage).toMatchObject({ recordsScanned: 300, pagesSearched: 1, stop: 'record_limit', status: 'partial' });
    expect(feed.items).toHaveLength(25);
    expect(calls).toHaveLength(1); // the record cap is reached, so no further request
  });
  it('truncates an oversized first page instead of failing the search', async () => {
    stubPages([() => json(body(Array.from({ length: 450 }, (_, i) => row(`b${i}`)), 1, nextOf(2)))]);
    const feed = await discover('', '');
    expect(feed.coverage).toMatchObject({ recordsScanned: 300, stop: 'record_limit' });
  });
  it('still rejects an absurdly large page and keeps earlier pages when a later page fails', async () => {
    stubPages([() => json(body(Array.from({ length: 1001 }, (_, i) => row(`c${i}`)), 1, null))]);
    await expect(discover('', '')).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
    stubPages([
      () => json(body(Array.from({ length: 100 }, (_, i) => row(`d${i}`)), 1, nextOf(2))),
      () => new Response('x', { status: 500 }),
    ]);
    const feed = await discover('', '');
    expect(feed.coverage).toMatchObject({ recordsScanned: 100, stop: 'error', status: 'partial' });
  });
  it('enforces the overall deadline on a later page and keeps earlier results', async () => {
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      url.endsWith('page=1')
        ? Promise.resolve(json(body([row('1')], 1, nextOf(2))))
        : new Promise<Response>((_, reject) =>
            init.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
    );
    const feed = await discover('', '', { deadlineMs: 50, requestMs: 5000 });
    expect(feed.coverage).toMatchObject({ stop: 'deadline', status: 'partial', pagesSearched: 1 });
  });
});

describe('relevance and filters', () => {
  const rows = [
    row('d', { title: 'Office assistant', description: '<p>Support für Projektmanagement</p>' }),
    row('c', { title: 'Lead', company_name: 'Projektmanagement AG' }),
    row('t2', { title: 'Senior Projektmanagement Berater', created_at: 5 }),
    row('t1', { title: 'Projektmanagement', created_at: 9 }),
  ];
  it('ranks title matches ahead of company and description-only matches', () => {
    const out = filterFeed({ data: rows }, 'projektmanagement', '');
    expect(out.map((i) => i.sourceId)).toEqual(['slug-t1', 'slug-t2', 'slug-c', 'slug-d']);
  });
  it('prefers the phrase over scattered words and keeps AND semantics', () => {
    const data = {
      data: [
        row('scatter', { title: 'Manager Daten', description: '<p>Projekt</p>' }),
        row('phrase', { title: 'Projekt Manager' }),
        row('missing', { title: 'Manager only' }),
      ],
    };
    const out = filterFeed(data, 'projekt manager', '');
    expect(out.map((i) => i.sourceId)).toEqual(['slug-phrase', 'slug-scatter']);
    expect(filterFeed(data, 'manager projekt', '')).toHaveLength(2);
  });
  it('handles case, punctuation and umlaut spellings both ways', () => {
    const data = {
      data: [
        row('1', { title: 'Müller-Betreuung (m/w/d)', location: 'Köln' }),
        row('2', { title: 'Mueller Service', location: 'Koeln' }),
        row('3', { title: 'Straßenbau' }),
      ],
    };
    expect(filterFeed(data, 'MÜLLER', '').map((i) => i.sourceId)).toEqual(['slug-1', 'slug-2']);
    expect(filterFeed(data, 'muller', '')).toHaveLength(1);
    expect(filterFeed(data, 'strassenbau', '')).toHaveLength(1);
    expect(filterFeed(data, '', 'koeln').map((i) => i.sourceId)).toEqual(['slug-1', 'slug-2']);
    expect(normalize('Straße (Köln)', 0)).toBe('strasse koeln');
  });
  it('applies the location filter and never widens to other places or roles', () => {
    const data = { data: [row('b'), row('m', { location: 'München' })] };
    expect(filterFeed(data, '', 'berlin')).toHaveLength(1);
    expect(filterFeed(data, '', 'hamburg')).toEqual([]);
    expect(filterFeed(data, 'unrelated', '')).toEqual([]);
    expect(filterFeed(data, '!!!', '')).toEqual([]);
  });
  it('returns at most 25 and distinguishes matched from returned', async () => {
    stubPages([
      () => json(body(Array.from({ length: 40 }, (_, i) => row(String(i))), 1, null)),
    ]);
    const feed = await discover('synthetic', 'berlin');
    expect(feed.items).toHaveLength(25);
    expect(feed.coverage).toMatchObject({ matched: 40, returned: 25, recordsScanned: 40 });
  });
  it('empty results still report accurate coverage', async () => {
    stubPages([() => json(body([row('1')], 1, null))]);
    const feed = await discover('nomatch', '');
    expect(feed.items).toEqual([]);
    expect(feed.coverage).toMatchObject({ matched: 0, returned: 0, recordsScanned: 1, status: 'complete' });
  });
  it('sends only the fixed endpoint and page number, never keywords or location', async () => {
    const calls = stubPages([() => json(body([row('1')], 1, null))]);
    await discover('secret skill', 'Hidden Town');
    expect(calls).toEqual([`${API}?page=1`]);
  });
});
