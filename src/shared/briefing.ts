import { z } from 'zod';
import {
  ASSESSMENT_VERSION,
  buildShortlist,
  SHORTLIST_LIMIT,
} from './assessment';
import { isCalendarDate } from './applications';
import {
  analyzeGrowth,
  GROWTH_VERSION,
  learningIsStale,
  skillSchema,
} from './growth';
import type { Journal } from './journal';
import { scheduledDiscovery, tickStatus } from './briefing-schedule';
import { reviewStatus } from './preparation';

export const BRIEFING_VERSION = `briefing-v1/${ASSESSMENT_VERSION}/${GROWTH_VERSION}`;
export const BRIEFING_STAGE_COUNT = 5;
export const BRIEFING_PAGE_SIZE = 12;
const count = z.int().nonnegative();
const id = z.uuid();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isCalendarDate);
const timestamp = z.iso.datetime();

export const briefingRun = z.object({
  id,
  trigger: z.enum(['manual', 'scheduled']).default('manual'),
  state: z.enum(['queued', 'running', 'failed', 'stale', 'complete']),
  checkpoint: count.max(BRIEFING_STAGE_COUNT),
  journalRevision: count,
  profileRevision: count,
  configVersion: z.string().max(100),
  localDay: date,
  leaseUntil: count.nullable(),
  errorCode: z.enum(['stage_failed', 'input_changed']).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type BriefingRun = z.infer<typeof briefingRun>;

export const snapshotSummary = z.strictObject({
  recordedJobs: count,
  reviewedJobs: count,
  activeVerifiedJobs: z.literal(0),
});
const sourceRef = z.strictObject({
  jobId: id,
  mandatoryMet: count,
  mandatoryTotal: count,
  mandatoryGaps: count,
  mandatoryUnknown: count,
  conditionGaps: count,
  conditionUnknown: count,
});
export const shortlistSummary = z.strictObject({
  shortlist: z.array(sourceRef).max(SHORTLIST_LIMIT),
  blocked: count,
  needsCheck: count,
  excluded: count,
  overflow: count,
  followUp: z
    .array(
      sourceRef.extend({
        state: z.enum(['blocked', 'needs_check', 'stale', 'not_reviewed']),
      }),
    )
    .max(8),
});
export const actionSummary = z.strictObject({
  applications: z
    .array(
      z.strictObject({
        applicationId: id,
        jobId: id,
        dueOn: date.nullable(),
        timing: z.enum(['overdue', 'today', 'upcoming', 'undated']),
        recordedAction: z.boolean(),
      }),
    )
    .max(8),
  applicationCount: count,
  learning: z
    .array(z.strictObject({ taskId: id, jobId: id, skill: skillSchema }))
    .max(5),
  staleLearning: count,
  reviewedGrowthVacancies: count,
});
export const briefingContent = z.strictObject({
  snapshot: snapshotSummary,
  opportunities: shortlistSummary,
  actions: actionSummary,
  searchedProviders: z.literal(0),
  paidMicrousd: z.literal(0),
  discovery: scheduledDiscovery.optional(),
});
export const briefingArchiveEntry = z.object({
  runId: id,
  trigger: z.enum(['manual', 'scheduled']).default('manual'),
  localDay: date,
  createdAt: timestamp,
  stale: z.boolean(),
  content: briefingContent,
});
export type BriefingArchiveEntry = z.infer<typeof briefingArchiveEntry>;
export const briefingWorkspace = z.object({
  run: briefingRun.nullable(),
  archive: z.array(briefingArchiveEntry).max(BRIEFING_PAGE_SIZE),
  hasOlder: z.boolean(),
  localWorkflow: z.boolean(),
  schedule: z.object({
    nextAt: timestamp.nullable(),
    waitingForTick: z.boolean(),
    lastRun: briefingRun.nullable(),
    localDispatch: z.boolean(),
    tick: tickStatus.optional(),
  }),
});
export const briefingCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), key: id }),
  z.strictObject({ action: z.literal('tick') }),
  z.strictObject({ action: z.literal('resume'), id }),
  z.strictObject({ action: z.literal('delete'), id, confirm: z.literal(true) }),
]);

export function summarizeSnapshot(state: Journal) {
  return snapshotSummary.parse({
    recordedJobs: state.jobs.length,
    reviewedJobs: state.jobs.filter(
      (job) =>
        job.disposition !== 'dismissed' &&
        reviewStatus(job, state.profileKey, state.profileRevision) === 'current',
    ).length,
    activeVerifiedJobs: 0,
  });
}

export function summarizeOpportunities(state: Journal) {
  const result = buildShortlist(
    state.jobs,
    state.facts,
    state.profileKey,
    SHORTLIST_LIMIT,
    state.profileRevision,
  );
  const reference = ({
    job,
    assessment: a,
  }: (typeof result.shortlist)[number]) => ({
    jobId: job.id,
    mandatoryMet: a.counts.mandatory.met,
    mandatoryTotal: a.counts.mandatory.total,
    mandatoryGaps: a.counts.mandatory.gap,
    mandatoryUnknown: a.counts.mandatory.unknown,
    conditionGaps: a.conditions.filter((c) => c.status === 'gap').length,
    conditionUnknown: a.conditions.filter((c) => c.status === 'unknown').length,
  });
  return shortlistSummary.parse({
    shortlist: result.shortlist.map(reference),
    blocked: result.blocked.length,
    needsCheck: result.needsCheck.length,
    excluded: result.dismissed,
    overflow: result.overflow,
    followUp: [...result.blocked, ...result.needsCheck]
      .slice(0, 8)
      .map((entry) => ({
        ...reference(entry),
        state: entry.assessment.status,
      })),
  });
}

export function summarizeActions(state: Journal, localDay: string) {
  const applications = state.applications
    .filter(
      (a) =>
        !['rejected', 'withdrawn'].includes(a.status) &&
        (a.dueOn || a.nextAction),
    )
    .sort(
      (a, b) =>
        (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31') ||
        a.id.localeCompare(b.id),
    );
  const jobs = new Map(state.jobs.map((job) => [job.id, job]));
  const accepted = state.learningTasks.filter(
    (task) => task.status === 'accepted',
  );
  const currentLearning = accepted.filter((task) => {
    const job = jobs.get(task.jobId);
    return job && !learningIsStale(state, job, task);
  });
  return actionSummary.parse({
    applications: applications.slice(0, 8).map((a) => ({
      applicationId: a.id,
      jobId: a.jobId,
      dueOn: a.dueOn,
      timing: !a.dueOn
        ? 'undated'
        : a.dueOn < localDay
          ? 'overdue'
          : a.dueOn === localDay
            ? 'today'
            : 'upcoming',
      recordedAction: !!a.nextAction,
    })),
    applicationCount: applications.length,
    learning: currentLearning
      .slice(0, 5)
      .map((task) => ({
        taskId: task.id,
        jobId: task.jobId,
        skill: task.skill,
      })),
    staleLearning: accepted.length - currentLearning.length,
    reviewedGrowthVacancies: analyzeGrowth(state).denominator,
  });
}
