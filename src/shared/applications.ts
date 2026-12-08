import { z } from 'zod';

export const applicationStatuses = [
  'preparing',
  'applied',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

const dateText = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isCalendarDate, 'invalid date');
export function isCalendarDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m! - 1 &&
    date.getUTCDate() === d
  );
}
const berlinDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's calendar date in Berlin (YYYY-MM-DD). */
export function berlinToday(now = new Date()) {
  return berlinDate.format(now);
}

export const applicationFields = {
  status: z.enum(applicationStatuses),
  appliedOn: dateText.nullable(),
  dueOn: dateText.nullable(),
  nextAction: z.string().trim().max(500),
  notes: z.string().trim().max(2000),
};
export const applicationSchema = z.object({
  id: z.uuid(),
  jobId: z.uuid(),
  ...applicationFields,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Application = z.infer<typeof applicationSchema>;

/** Normal forward moves. Anything else is allowed only as an explicit owner correction. */
const forward: Record<ApplicationStatus, ApplicationStatus[]> = {
  preparing: ['applied', 'withdrawn'],
  applied: ['interview', 'offer', 'rejected', 'withdrawn'],
  interview: ['offer', 'rejected', 'withdrawn'],
  offer: ['rejected', 'withdrawn'],
  rejected: [],
  withdrawn: [],
};
export const isForward = (from: ApplicationStatus, to: ApplicationStatus) =>
  from === to || forward[from].includes(to);

/** Returns an error code, or null if the proposed values are consistent. */
export function validateApplication(
  prev: Pick<Application, 'status'> | null,
  next: {
    status: ApplicationStatus;
    appliedOn: string | null;
    correction?: boolean;
  },
  today = berlinToday(),
): 'INVALID_TRANSITION' | 'INVALID_DATE' | null {
  if (prev && !isForward(prev.status, next.status) && !next.correction)
    return 'INVALID_TRANSITION';
  if (next.appliedOn) {
    // The date is what the owner reports; never inferred, never in the future.
    if (next.status === 'preparing' || next.appliedOn > today)
      return 'INVALID_DATE';
  }
  return null;
}
