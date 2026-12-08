import { describe, expect, it, vi } from 'vitest';
import {
  briefingSchedule,
  DEFAULT_BRIEFING_SCHEDULE,
  dueBriefingDay,
  needsSearchConfirmation,
  previewBriefingSchedule,
} from '../../src/shared/briefing-schedule';
import {
  blockedScheduleCapabilities,
  planScheduledDiscovery,
} from '../../src/worker/briefing-schedule';

const schedule = {
  ...DEFAULT_BRIEFING_SCHEDULE,
  enabled: true,
  localTime: '02:30',
};
const search = {
  ...schedule,
  discoveryEnabled: true,
  terms: ['Synthetic design'],
  location: 'Berlin',
};

describe('Berlin-local schedule clock', () => {
  it('uses the first eligible instant after a nonexistent spring-forward time', () => {
    const before = new Date('2026-03-29T00:59:59Z');
    expect(dueBriefingDay(schedule, before)).toBeNull();
    expect(previewBriefingSchedule(schedule, before, null)).toEqual({
      nextAt: '2026-03-29T01:00:00.000Z',
      waitingForTick: false,
    });
    expect(dueBriefingDay(schedule, new Date('2026-03-29T01:00:00Z'))).toBe(
      '2026-03-29',
    );
  });

  it('uses the first repeated time and remains due until the Berlin day ends', () => {
    const before = new Date('2026-10-25T00:29:59Z');
    expect(dueBriefingDay(schedule, before)).toBeNull();
    expect(previewBriefingSchedule(schedule, before, null).nextAt).toBe(
      '2026-10-25T00:30:00.000Z',
    );
    for (const utc of [
      '2026-10-25T00:30:00Z',
      '2026-10-25T01:10:00Z',
      '2026-10-25T01:30:00Z',
    ]) {
      expect(dueBriefingDay(schedule, new Date(utc))).toBe('2026-10-25');
    }
    expect(
      previewBriefingSchedule(
        schedule,
        new Date('2026-10-25T01:30:00Z'),
        '2026-10-25',
      ),
    ).toEqual({
      nextAt: '2026-10-26T01:30:00.000Z',
      waitingForTick: false,
    });
    expect(
      dueBriefingDay(schedule, new Date('2026-10-25T23:00:00Z')),
    ).toBeNull();
  });

  it('validates time, bounded owner terms and explicit search edits', () => {
    for (const localTime of ['24:00', '02:60', '9:30', '12:00Z']) {
      expect(
        briefingSchedule.safeParse({ ...schedule, localTime }).success,
      ).toBe(false);
    }
    expect(briefingSchedule.safeParse(search).success).toBe(true);
    for (const terms of [
      [],
      ['private@example.org'],
      ['https://example.org'],
      Array(5).fill('term'),
      Array(4).fill('a'.repeat(40)),
    ]) {
      expect(briefingSchedule.safeParse({ ...search, terms }).success).toBe(
        false,
      );
    }
    expect(needsSearchConfirmation(search, schedule)).toBe(true);
    expect(
      needsSearchConfirmation({ ...search, location: 'Hamburg' }, search),
    ).toBe(true);
    expect(needsSearchConfirmation({ ...search, enabled: false }, search)).toBe(
      false,
    );
  });
});

describe('scheduled provider permission gate', () => {
  it('gates configured and unconfigured sources independently and never treats configuration as permission', async () => {
    expect(
      await planScheduledDiscovery(search, blockedScheduleCapabilities()),
    ).toEqual({
      status: 'blocked',
      liveRequests: 0,
      sources: [
        { provider: 'arbeitnow', status: 'permission_blocked' },
        { provider: 'adzuna', status: 'not_configured' },
      ],
    });
    expect(
      (await planScheduledDiscovery(search, blockedScheduleCapabilities(true)))
        .sources[1]?.status,
    ).toBe('permission_blocked');
    const probe = vi.fn(async () => {});
    const capabilities = {
      arbeitnow: { configured: true, authorization: 'offline_test', probe },
      adzuna: { configured: false, authorization: 'offline_test', probe },
    } as const;
    expect((await planScheduledDiscovery(schedule, capabilities)).status).toBe(
      'disabled',
    );
    expect(probe).not.toHaveBeenCalled();
    const result = await planScheduledDiscovery(search, capabilities);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'partial', liveRequests: 0 });
  });

  it('bounds an offline probe and labels a timeout as a source failure', async () => {
    vi.useFakeTimers();
    try {
      const probe = vi.fn(
        (_query: unknown, signal: AbortSignal) =>
          new Promise<void>((_resolve, reject) => {
            signal.addEventListener(
              'abort',
              () => reject(new Error('synthetic timeout')),
              { once: true },
            );
          }),
      );
      const pending = planScheduledDiscovery(search, {
        arbeitnow: { configured: true, authorization: 'offline_test', probe },
        adzuna: { configured: true, authorization: 'blocked' },
      });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await pending).toMatchObject({
        status: 'failed',
        sources: [
          { provider: 'arbeitnow', status: 'simulated_failure' },
          { provider: 'adzuna', status: 'permission_blocked' },
        ],
      });
      expect(probe).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
