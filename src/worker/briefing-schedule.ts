import { z } from 'zod';
import {
  briefingSchedule,
  DEFAULT_BRIEFING_SCHEDULE,
  scheduledDiscovery,
  scheduledProvider,
  type BriefingSchedule,
  type ScheduledDiscovery,
  type ScheduledProvider,
} from '../shared/briefing-schedule';

export const scheduleSQL = `SELECT enabled,local_time AS localTime,discovery_enabled AS discoveryEnabled,
  terms,location FROM briefing_schedules WHERE user_id=?`;

export function readSchedule(
  record: Record<string, unknown> | undefined,
): BriefingSchedule {
  if (!record) return DEFAULT_BRIEFING_SCHEDULE;
  const flag = z.union([z.literal(0), z.literal(1)]);
  const terms: unknown = JSON.parse(z.string().parse(record.terms));
  return briefingSchedule.parse({
    ...record,
    terms,
    enabled: flag.parse(record.enabled) === 1,
    discoveryEnabled: flag.parse(record.discoveryEnabled) === 1,
  });
}

export function putSchedule(
  db: D1Database,
  user: string,
  settings: BriefingSchedule,
) {
  return db
    .prepare(
      `INSERT INTO briefing_schedules(user_id,enabled,local_time,discovery_enabled,terms,location)
    VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,
      local_time=excluded.local_time, discovery_enabled=excluded.discovery_enabled,
      terms=excluded.terms, location=excluded.location`,
    )
    .bind(
      user,
      Number(settings.enabled),
      settings.localTime,
      Number(settings.discoveryEnabled),
      JSON.stringify(settings.terms),
      settings.location,
    );
}

type OfflineProbe = (
  query: { terms: readonly string[]; location: string },
  signal: AbortSignal,
) => Promise<void>;
type Capability =
  | { configured: boolean; authorization: 'blocked' }
  | { configured: boolean; authorization: 'offline_test'; probe: OfflineProbe };

export type ScheduleCapabilities = Readonly<
  Record<ScheduledProvider, Capability>
>;
export function blockedScheduleCapabilities(
  adzunaConfigured = false,
): ScheduleCapabilities {
  return {
    arbeitnow: { configured: true, authorization: 'blocked' },
    adzuna: { configured: adzunaConfigured, authorization: 'blocked' },
  };
}

const deadlineMs = 1_000;
async function runOfflineProbe(
  probe: OfflineProbe,
  settings: BriefingSchedule,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      probe(
        { terms: settings.terms, location: settings.location },
        controller.signal,
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('offline_probe_timeout'));
        }, deadlineMs);
      }),
    ]);
    return 'simulated_success' as const;
  } catch {
    return 'simulated_failure' as const;
  } finally {
    clearTimeout(timer);
  }
}

export async function planScheduledDiscovery(
  settings: BriefingSchedule,
  capabilities: ScheduleCapabilities,
): Promise<ScheduledDiscovery> {
  const statuses = await Promise.all(
    scheduledProvider.options.map(async (provider) => {
      const capability = capabilities[provider];
      if (!settings.discoveryEnabled)
        return { provider, status: 'disabled' } as const;
      if (!capability.configured)
        return { provider, status: 'not_configured' } as const;
      if (capability.authorization === 'blocked')
        return { provider, status: 'permission_blocked' } as const;
      return {
        provider,
        status: await runOfflineProbe(capability.probe, settings),
      };
    }),
  );
  const success = statuses.filter(
    (source) => source.status === 'simulated_success',
  ).length;
  const failed = statuses.some(
    (source) => source.status === 'simulated_failure',
  );
  let status: ScheduledDiscovery['status'] = 'blocked';
  if (!settings.discoveryEnabled) status = 'disabled';
  else if (success)
    status = success === statuses.length ? 'simulated' : 'partial';
  else if (failed) status = 'failed';
  return scheduledDiscovery.parse({
    status,
    sources: statuses,
    liveRequests: 0,
  });
}
