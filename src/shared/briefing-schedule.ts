import { z } from 'zod';
import { berlinToday } from './applications';

const locale = 'Europe/Berlin';
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: locale,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const minuteMs = 60_000;
const term = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\p{M}\p{N} .+#&/()_-]+$/u)
  .refine((value) => /\p{L}/u.test(value));
export const briefingSchedule = z
  .strictObject({
    enabled: z.boolean(),
    localTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    discoveryEnabled: z.boolean(),
    terms: z
      .array(term)
      .max(4)
      .refine((values) => values.join(' ').length <= 120),
    location: z
      .string()
      .trim()
      .max(80)
      .regex(/^[\p{L}\p{M}\p{N} .,'’()-]*$/u),
  })
  .refine(
    (settings) => !settings.discoveryEnabled || settings.terms.length > 0,
  );
export type BriefingSchedule = z.infer<typeof briefingSchedule>;
export const DEFAULT_BRIEFING_SCHEDULE: BriefingSchedule = {
  enabled: false,
  localTime: '09:00',
  discoveryEnabled: false,
  terms: [],
  location: '',
};

export function needsSearchConfirmation(
  next: BriefingSchedule,
  previous: BriefingSchedule,
) {
  return (
    next.discoveryEnabled &&
    (!previous.discoveryEnabled ||
      next.location !== previous.location ||
      next.terms.join('\n') !== previous.terms.join('\n'))
  );
}

export function dueBriefingDay(settings: BriefingSchedule, now: Date) {
  if (!settings.enabled) return null;
  const day = berlinToday(now);
  return firstMatchingMinute(day, settings.localTime) <= now.getTime()
    ? day
    : null;
}

function firstMatchingMinute(day: string, localTime: string) {
  const nominal = Date.parse(`${day}T${localTime}:00Z`);
  // The range covers both Berlin UTC offsets and the spring-forward gap.
  for (let ms = nominal - 180 * minuteMs; ms <= nominal; ms += minuteMs) {
    const candidate = new Date(ms);
    if (berlinToday(candidate) === day && clock.format(candidate) >= localTime)
      return ms;
  }
  throw new Error('briefing_berlin_time_unresolvable');
}

export function previewBriefingSchedule(
  settings: BriefingSchedule,
  now: Date,
  lastScheduledDay: string | null,
) {
  if (!settings.enabled) return { nextAt: null, waitingForTick: false };
  const day = berlinToday(now);
  const startedToday = day === lastScheduledDay;
  const plannedDay = startedToday
    ? new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
        .toISOString()
        .slice(0, 10)
    : day;
  const nextAt = firstMatchingMinute(plannedDay, settings.localTime);
  return {
    nextAt: new Date(nextAt).toISOString(),
    waitingForTick: !startedToday && nextAt <= now.getTime(),
  };
}

export const tickStatus = z.enum([
  'disabled',
  'not_due',
  'busy',
  'input_changed',
  'unchanged',
  'processed',
]);
export const scheduledProvider = z.enum(['arbeitnow', 'adzuna']);
export type ScheduledProvider = z.infer<typeof scheduledProvider>;
export const scheduledSourceStatus = z.enum([
  'disabled',
  'not_configured',
  'permission_blocked',
  'simulated_success',
  'simulated_failure',
]);
export const scheduledDiscovery = z.strictObject({
  status: z.enum(['disabled', 'blocked', 'simulated', 'partial', 'failed']),
  sources: z
    .array(
      z.strictObject({
        provider: scheduledProvider,
        status: scheduledSourceStatus,
      }),
    )
    .length(2)
    .refine(
      (sources) =>
        new Set(sources.map((source) => source.provider)).size ===
        sources.length,
    ),
  liveRequests: z.literal(0),
});
export type ScheduledDiscovery = z.infer<typeof scheduledDiscovery>;
