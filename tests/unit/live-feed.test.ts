import { expect, it } from 'vitest';
import { discover } from '../../src/worker/arbeitnow';
it.skipIf(process.env.REROOT_LIVE_FEED !== '1')(
  'returns real attributed leads from the current Arbeitnow page',
  async () => {
    const feed = await discover('', '');
    expect(feed.items.length).toBeGreaterThan(0);
    expect(
      feed.items.every(
        (x) => x.title && x.url.startsWith('https://') && x.company,
      ),
    ).toBe(true);
  },
  20000,
);
