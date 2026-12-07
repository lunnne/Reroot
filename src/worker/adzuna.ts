import { z } from 'zod';
import { ServiceIssue } from './ai';
import { plainText } from './arbeitnow';
import type { Feed } from '../shared/journal';

/**
 * Optional Adzuna Germany adapter (official REST API, no scraping).
 * Docs: https://developer.adzuna.com/docs/search and /docs/terms_of_service (read 2026-12-07).
 * Endpoint: GET https://api.adzuna.com/v1/api/jobs/de/search/1 with app_id/app_key query
 * parameters (the documented authentication; the URL is therefore a secret and is never
 * logged, returned or attached to errors). Results are snippets, not full descriptions.
 */
const ORIGIN = 'https://api.adzuna.com';
const PATH = '/v1/api/jobs/de/search/1';
export const ADZUNA_LIMITS = {
  results: 25,
  maxRows: 50,
  bytes: 1_000_000,
  deadlineMs: 10_000,
};
export type AdzunaEnv = { ADZUNA_APP_ID?: string; ADZUNA_APP_KEY?: string };

const credential = /^[A-Za-z0-9_-]{4,128}$/;
export function adzunaCredentials(env: AdzunaEnv) {
  const id = env.ADZUNA_APP_ID?.trim(),
    key = env.ADZUNA_APP_KEY?.trim();
  return id && key && credential.test(id) && credential.test(key)
    ? { id, key }
    : null;
}
export const adzunaConfigured = (env: AdzunaEnv) =>
  adzunaCredentials(env) !== null;

const ad = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  title: z.string().max(500),
  description: z.string().max(10000).optional().default(''),
  created: z.string().max(40).optional(),
  redirect_url: z.string().max(2000),
  location: z.object({ display_name: z.string().optional() }).optional(),
  company: z.object({ display_name: z.string().optional() }).optional(),
});
const response = z.object({
  results: z.array(ad).max(ADZUNA_LIMITS.maxRows),
  count: z.number().int().nonnegative().optional(),
});
const idPattern = /^[A-Za-z0-9_-]{1,40}$/;

/** Only https links on Adzuna's own domains; provider links are never fetched. */
export function safeAdzunaLink(raw: string): string | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    return u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      (host === 'adzuna.de' ||
        host.endsWith('.adzuna.de') ||
        host === 'adzuna.com' ||
        host.endsWith('.adzuna.com'))
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}
export function adzunaUrl(
  creds: { id: string; key: string },
  keywords: string,
  location: string,
) {
  const q = new URLSearchParams();
  q.set('app_id', creds.id);
  q.set('app_key', creds.key);
  q.set('results_per_page', String(ADZUNA_LIMITS.results));
  q.set('content-type', 'application/json');
  if (keywords) q.set('what_and', keywords);
  if (location) q.set('where', location);
  q.set('sort_by', keywords ? 'relevance' : 'date');
  return `${ORIGIN}${PATH}?${q.toString().replace(/\+/g, '%20')}`;
}

export function mapAdzuna(raw: unknown) {
  const body = response.parse(raw);
  const seen = new Set<string>();
  let skipped = 0,
    duplicates = 0;
  const items: Feed['items'] = [];
  for (const r of body.results) {
    const link = safeAdzunaLink(r.redirect_url);
    if (!link || !idPattern.test(r.id)) {
      skipped++;
      continue;
    }
    if (seen.has(r.id)) {
      duplicates++;
      continue;
    }
    seen.add(r.id);
    items.push({
      title: r.title,
      company: r.company?.display_name ?? '',
      url: link,
      location: r.location?.display_name ?? '',
      excerpt: plainText(r.description).slice(0, 480),
      sourceId: `adzuna:${r.id}`,
      ...(r.created ? { posted: r.created } : {}),
    });
  }
  return {
    items,
    skipped,
    duplicates,
    scanned: body.results.length,
    count: body.count,
  };
}

export async function discoverAdzuna(
  env: AdzunaEnv,
  keywords: string,
  location: string,
  options: { deadlineMs?: number } = {},
): Promise<Feed> {
  const creds = adzunaCredentials(env);
  if (!creds) throw new ServiceIssue('ADZUNA_NOT_CONFIGURED', 409);
  let result: ReturnType<typeof mapAdzuna>;
  try {
    const res = await fetch(adzunaUrl(creds, keywords, location), {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(
        options.deadlineMs ?? ADZUNA_LIMITS.deadlineMs,
      ),
    });
    if (res.status === 401 || res.status === 403)
      throw new ServiceIssue('ADZUNA_REJECTED', 502);
    if (res.status === 429) throw new ServiceIssue('ADZUNA_RATE_LIMIT', 429);
    if (!res.ok) throw new Error('status');
    const reader = res.body?.getReader();
    if (!reader) throw new Error('body');
    const decoder = new TextDecoder();
    let size = 0,
      text = '';
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > ADZUNA_LIMITS.bytes) {
        await reader.cancel();
        throw new Error('too large');
      }
      text += decoder.decode(part.value, { stream: true });
    }
    result = mapAdzuna(JSON.parse(text + decoder.decode()));
  } catch (e) {
    // Never forward the cause: its message or URL could contain the app key.
    if (e instanceof ServiceIssue) throw e;
    throw new ServiceIssue('ADZUNA_UNAVAILABLE', 502);
  }
  const complete = result.count !== undefined && result.count <= result.scanned;
  return {
    provider: 'adzuna',
    collected: new Date().toISOString(),
    items: result.items,
    coverage: {
      pagesSearched: 1,
      maxPages: 1,
      recordsScanned: result.scanned,
      duplicatesRemoved: result.duplicates,
      matched: result.items.length,
      returned: result.items.length,
      skipped: result.skipped,
      ...(result.count !== undefined ? { providerTotal: result.count } : {}),
      status: complete ? 'complete' : 'limit',
      stop: complete ? 'end' : 'page_limit',
    },
  };
}
