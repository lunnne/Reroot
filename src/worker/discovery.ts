import { ServiceIssue } from './ai';
import { adzunaConfigured, discoverAdzuna, type AdzunaEnv } from './adzuna';
import { canonicalUrl, discover, LIMITS } from './arbeitnow';
import type { Feed, Provider, SourceOutcome, Unified } from '../shared/journal';

/**
 * "All enabled sources" search. One user-triggered, bounded search per eligible provider
 * (Arbeitnow <= 3 pages, Adzuna 1 page), no retries, no storage. Providers fail
 * independently. Results stay in per-provider groups in each provider's own order: neither
 * provider's terms clearly permit interleaving or re-ranking, so none is done.
 */
export const ORDER: Provider[] = ['arbeitnow', 'adzuna'];
export type DiscoverAllOptions = {
  pages?: number;
  deadlineMs?: number;
  /** Hard stop for the whole search, independent of the per-provider deadlines. */
  overallMs?: number;
};

const empty = (
  provider: Provider,
  extra: Partial<SourceOutcome>,
): SourceOutcome => ({
  provider,
  status: 'failed',
  items: [],
  returned: 0,
  ...extra,
});
async function settle(
  provider: Provider,
  task: () => Promise<Feed>,
  overallMs: number,
): Promise<SourceOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const feed = await Promise.race([
      task(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ServiceIssue('DISCOVERY_DEADLINE', 503)),
          overallMs,
        );
      }),
    ]);
    const { coverage } = feed;
    return {
      provider,
      status: !feed.items.length
        ? coverage.status === 'partial'
          ? 'partial'
          : 'empty'
        : coverage.status === 'partial'
          ? 'partial'
          : 'ok',
      collected: feed.collected,
      items: feed.items,
      returned: feed.items.length,
      coverage,
    };
  } catch (e) {
    // Only a fixed code is kept: causes may carry request URLs or credentials.
    return empty(provider, {
      error: e instanceof ServiceIssue ? e.code : 'SOURCE_ERROR',
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Merge only exact safe vacancy URLs across providers; everything else stays separate. */
export function mergeDuplicates(sources: SourceOutcome[]) {
  const first = new Map<string, Feed['items'][number]>();
  let merged = 0;
  const out = sources.map((source) => {
    const items: Feed['items'] = [];
    for (const item of source.items) {
      let key: string | null = null;
      try {
        key = item.url ? canonicalUrl(item.url) : null;
      } catch {
        key = null;
      }
      const primary = key ? first.get(key) : undefined;
      if (primary) {
        const also = primary.alsoAt ?? [];
        if (also.length < 5)
          primary.alsoAt = [
            ...also,
            {
              provider: source.provider,
              ...(item.sourceId ? { sourceId: item.sourceId } : {}),
              url: item.url,
            },
          ];
        merged++;
        continue;
      }
      const copy = { ...item };
      if (key) first.set(key, copy);
      items.push(copy);
    }
    return { ...source, items };
  });
  return { sources: out, merged };
}

export async function discoverAll(
  env: AdzunaEnv,
  keywords: string,
  location: string,
  options: DiscoverAllOptions = {},
): Promise<Unified> {
  const overall = options.overallMs ?? LIMITS.deadlineMs + 2000;
  const sub = options.deadlineMs ? { deadlineMs: options.deadlineMs } : {};
  const tasks: Array<Promise<SourceOutcome>> = [
    settle(
      'arbeitnow',
      () =>
        discover(keywords, location, {
          ...sub,
          ...(options.pages ? { pages: options.pages } : {}),
        }),
      overall,
    ),
    adzunaConfigured(env)
      ? settle(
          'adzuna',
          () => discoverAdzuna(env, keywords, location, sub),
          overall,
        )
      : Promise.resolve(empty('adzuna', { status: 'disabled' })),
  ];
  const settled = await Promise.all(tasks);
  const { sources, merged } = mergeDuplicates(settled);
  return {
    mode: 'all',
    ordering: 'grouped',
    collected: new Date().toISOString(),
    sources,
    counts: {
      sourceReturned: settled.reduce((n, s) => n + s.returned, 0),
      duplicatesMerged: merged,
      displayed: sources.reduce((n, s) => n + s.items.length, 0),
    },
  };
}
