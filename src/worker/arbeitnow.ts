import { z } from 'zod';
import { ServiceIssue } from './ai';
import type { Feed } from '../shared/journal';

/**
 * Arbeitnow free job board API (no key, "please do not abuse", attribution requested).
 * Documented contract: GET /api/job-board-api?page=N, ~100 rows per page, newest first,
 * `links.next` is null on the last page, `meta.current_page` echoes the page.
 * We build every request URL ourselves and never fetch a provider-supplied link.
 */
const ORIGIN = 'https://www.arbeitnow.com';
const PATH = '/api/job-board-api';
const HOSTS = new Set(['arbeitnow.com', 'www.arbeitnow.com']);
export const LIMITS = {
  maxPages: 3,
  maxRecords: 300,
  pageBytes: 4_000_000,
  totalBytes: 8_000_000,
  // A real first page has been observed with 300 rows; reject only absurd sizes.
  pageRows: 1000,
  deadlineMs: 25_000,
  requestMs: 10_000,
  displayed: 25,
};

const row = z.object({
  title: z.string(),
  company_name: z.string(),
  url: z.url({ protocol: /^https$/ }),
  location: z.string(),
  description: z.string(),
  slug: z.string().max(300).optional(),
  created_at: z.number().finite().optional(),
});
const page = z.object({
  data: z.array(row).max(LIMITS.pageRows),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
  meta: z.object({ current_page: z.number().optional() }).optional(),
});
type Row = z.infer<typeof row>;
type Coverage = Feed['coverage'];
type Stop = Coverage['stop'];

class Stopped extends Error {
  constructor(readonly reason: Stop) {
    super(reason);
  }
}

// ---- text normalisation -------------------------------------------------
const UMLAUT: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
/** Form 0 expands umlauts (müller→mueller); form 1 folds them (müller→muller). */
export function normalize(text: string, form: 0 | 1): string {
  let t = text.toLowerCase();
  t =
    form === 0
      ? t.replace(/[äöüß]/g, (c) => UMLAUT[c] ?? c)
      : t.replace(/ß/g, 'ss');
  return t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const wordIn = (hay: string, needle: string) =>
  needle !== '' && ` ${hay} `.includes(` ${needle} `);

export function plainText(html: string) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;|&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---- identity -----------------------------------------------------------
/**
 * Safe vacancy-URL key: lowercase scheme and host (done by URL), default port dropped,
 * fragment and known tracking parameters (utm_*, fbclid, gclid) removed, parameter order
 * normalised. Path case, trailing slash, "www.", other parameters and ports are kept
 * because they may identify a different vacancy or requisition.
 */
export function canonicalUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  for (const key of [...u.searchParams.keys()])
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
  u.searchParams.sort();
  return `${u.protocol}//${u.host}${u.pathname}${u.search}`;
}
const keysOf = (r: Row) => {
  const keys = ['u:' + canonicalUrl(r.url)];
  if (r.slug) keys.push('s:' + r.slug);
  return keys;
};

/** Accept only the provider's own endpoint, exactly the next page number. Never fetched. */
export function validNext(next: string, current: number): boolean {
  try {
    const u = new URL(next);
    const params = [...u.searchParams.entries()];
    return (
      u.protocol === 'https:' &&
      HOSTS.has(u.hostname) &&
      !u.username &&
      !u.password &&
      (u.port === '' || u.port === '443') &&
      u.pathname === PATH &&
      params.length === 1 &&
      params[0]?.[0] === 'page' &&
      params[0][1] === String(current + 1)
    );
  } catch {
    return false;
  }
}

// ---- relevance ----------------------------------------------------------
type Query = { terms: [string[], string[]]; any: boolean };
export function parseQuery(keywords: string): Query {
  const terms = [0, 1].map((f) =>
    normalize(keywords, f as 0 | 1)
      .split(' ')
      .filter(Boolean),
  ) as [string[], string[]];
  return { terms, any: keywords.trim() !== '' };
}
type Scored = { titleTerms: number; score: number };
/**
 * All query words must appear (AND, substring) in title+company+description, in the
 * umlaut-expanded or the umlaut-folded spelling. Ranking never widens the match set.
 */
export function scoreRow(
  r: Row,
  text: string,
  q: Query,
  loc: string,
): Scored | null {
  for (const f of [0, 1] as const) {
    if (loc !== '' && !normalize(r.location, f).includes(normalize(loc, f)))
      continue;
    const terms = q.terms[f];
    if (q.any && terms.length === 0) return null;
    const title = normalize(r.title, f),
      company = normalize(r.company_name, f),
      desc = normalize(text, f);
    const hay = `${title} ${company} ${desc}`;
    if (!terms.every((t) => hay.includes(t))) continue;
    let score = 0,
      titleTerms = 0;
    for (const t of terms) {
      if (wordIn(title, t)) {
        score += 30;
        titleTerms++;
      } else if (title.includes(t)) {
        score += 15;
        titleTerms++;
      }
      score += wordIn(company, t) ? 8 : company.includes(t) ? 4 : 0;
      score += wordIn(desc, t) ? 3 : desc.includes(t) ? 1 : 0;
    }
    if (terms.length > 1) {
      const phrase = terms.join(' ');
      if (wordIn(title, phrase)) score += 50;
      if (wordIn(company, phrase)) score += 10;
      if (wordIn(desc, phrase)) score += 8;
    }
    return { titleTerms, score };
  }
  return null;
}
/**
 * Order: more query words found in the title, then higher score, then newer
 * `created_at` (if provided), then the provider's own order (earlier page/row first).
 */
export function rank<T extends { s: Scored; at: number; i: number }>(
  items: T[],
) {
  return items.sort(
    (a, b) =>
      b.s.titleTerms - a.s.titleTerms ||
      b.s.score - a.s.score ||
      b.at - a.at ||
      a.i - b.i,
  );
}

// ---- collection ---------------------------------------------------------
type Found = { s: Scored; at: number; i: number; row: Row; text: string };
type Acc = {
  seen: Set<string>;
  found: Found[];
  scanned: number;
  duplicates: number;
  index: number;
};
function absorb(acc: Acc, rows: Row[], q: Query, loc: string) {
  let duplicatesHere = 0,
    truncated = false;
  for (const r of rows) {
    if (acc.scanned >= LIMITS.maxRecords) {
      truncated = true;
      break;
    }
    acc.scanned++;
    const keys = keysOf(r);
    if (keys.some((k) => acc.seen.has(k))) {
      acc.duplicates++;
      duplicatesHere++;
      continue;
    }
    keys.forEach((k) => acc.seen.add(k));
    const text = plainText(r.description);
    const s = scoreRow(r, text, q, loc);
    if (s)
      acc.found.push({
        s,
        at: r.created_at ?? 0,
        i: acc.index++,
        row: r,
        text,
      });
  }
  return { dup: duplicatesHere, truncated };
}
// kept for existing callers/tests: single already-fetched page
export function filterFeed(raw: unknown, keywords: string, location: string) {
  const acc: Acc = {
    seen: new Set(),
    found: [],
    scanned: 0,
    duplicates: 0,
    index: 0,
  };
  absorb(acc, page.parse(raw).data, parseQuery(keywords), location.trim());
  return present(acc);
}
function present(acc: Acc) {
  return rank(acc.found)
    .slice(0, LIMITS.displayed)
    .map(({ row: r, text }) => ({
      title: r.title,
      company: r.company_name,
      url: r.url,
      location: r.location,
      excerpt: text.slice(0, 480),
      ...(r.slug ? { sourceId: r.slug } : {}),
    }));
}

async function readCapped(res: Response, limit: number) {
  const reader = res.body?.getReader();
  if (!reader) throw new Error('no body');
  const decoder = new TextDecoder();
  let size = 0,
    body = '';
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Stopped('byte_limit');
    }
    body += decoder.decode(part.value, { stream: true });
  }
  return { text: body + decoder.decode(), size };
}

export type DiscoverOptions = {
  pages?: number;
  deadlineMs?: number;
  requestMs?: number;
};
export async function discover(
  keywords: string,
  location: string,
  options: DiscoverOptions = {},
): Promise<Feed> {
  const maxPages = Math.min(
    Math.max(options.pages ?? LIMITS.maxPages, 1),
    LIMITS.maxPages,
  );
  const overall = AbortSignal.timeout(options.deadlineMs ?? LIMITS.deadlineMs);
  const q = parseQuery(keywords),
    loc = location.trim();
  const acc: Acc = {
    seen: new Set(),
    found: [],
    scanned: 0,
    duplicates: 0,
    index: 0,
  };
  let bytes = 0,
    pages = 0,
    stop: Stop = 'page_limit';
  for (let n = 1; n <= maxPages; n++) {
    try {
      const signal = AbortSignal.any([
        overall,
        AbortSignal.timeout(options.requestMs ?? LIMITS.requestMs),
      ]);
      const res = await fetch(`${ORIGIN}${PATH}?page=${n}`, {
        redirect: 'error',
        signal,
      });
      if (!res.ok) throw new Error('status');
      const { text, size } = await readCapped(
        res,
        Math.min(LIMITS.pageBytes, LIMITS.totalBytes - bytes),
      );
      bytes += size;
      const body = page.parse(JSON.parse(text));
      if (body.meta?.current_page !== undefined && body.meta.current_page !== n)
        throw new Stopped('invalid_next');
      pages = n;
      const { dup, truncated } = absorb(acc, body.data, q, loc);
      const next = body.links?.next;
      if (truncated) {
        stop = 'record_limit';
        break;
      }
      if (body.data.length === 0 || next === null) {
        stop = 'end';
        break;
      }
      if (n > 1 && dup === body.data.length) {
        stop = 'repeated';
        break;
      }
      if (next === undefined || !validNext(next, n)) {
        stop = 'invalid_next';
        break;
      }
      if (acc.scanned >= LIMITS.maxRecords && n < maxPages) {
        stop = 'record_limit'; // do not request a page we could not scan
        break;
      }
      stop = 'page_limit';
    } catch (e) {
      if (n === 1) throw new ServiceIssue('SOURCE_UNAVAILABLE', 502);
      stop =
        e instanceof Stopped
          ? e.reason
          : overall.aborted
            ? 'deadline'
            : 'error';
      break;
    }
  }
  const items = present(acc);
  return {
    provider: 'arbeitnow',
    collected: new Date().toISOString(),
    items,
    coverage: {
      pagesSearched: pages,
      maxPages,
      recordsScanned: acc.scanned,
      duplicatesRemoved: acc.duplicates,
      matched: acc.found.length,
      returned: items.length,
      stop,
      status:
        stop === 'end'
          ? 'complete'
          : stop === 'page_limit'
            ? 'limit'
            : 'partial',
    },
  };
}
