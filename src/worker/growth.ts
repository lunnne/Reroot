import { z } from 'zod';
import {
  eligibleLearningSource,
  growthScope,
  GROWTH_VERSION,
  labelList,
  learningTask,
  suggestSkill,
  type LearningTask,
} from '../shared/growth';
import type { Command, Journal } from '../shared/journal';
import { reviewStatus } from '../shared/preparation';
import { ServiceIssue } from './ai';

export const growthScopeSQL =
  'SELECT job_id AS jobId,selected,labels FROM growth_scope WHERE user_id=? ORDER BY job_id';
export const learningTasksSQL =
  'SELECT id,job_id AS jobId,quote,skill,content FROM learning_tasks WHERE user_id=? ORDER BY rowid DESC';

export function readGrowthScope(rows: Record<string, unknown>[]) {
  return rows.map(({ selected, labels, jobId }) => {
    const decoded: unknown = JSON.parse(z.string().parse(labels));
    return growthScope.parse({
      jobId,
      selected: selected === 1,
      labels: decoded,
    });
  });
}

export function readLearningTasks(rows: Record<string, unknown>[]) {
  return rows.map(({ id, jobId, quote, skill, content }) => {
    const decoded = z
      .record(z.string(), z.unknown())
      .parse(JSON.parse(z.string().parse(content)));
    return learningTask.parse({ ...decoded, id, jobId, quote, skill });
  });
}

type GrowthCommand = Extract<
  Command,
  {
    action:
      | 'growth_select'
      | 'growth_label'
      | 'learning_create'
      | 'learning_update'
      | 'learning_remove';
  }
>;
type Put = (sql: string, ...args: (string | number | null)[]) => unknown;

const missing = () => new ServiceIssue('NOT_FOUND', 404);
const invalidReference = () =>
  new ServiceIssue('INVALID_GROWTH_REFERENCE', 422);

export function writeGrowth(state: Journal, cmd: GrowthCommand, put: Put) {
  if (cmd.action === 'growth_select' || cmd.action === 'growth_label') {
    const job = state.jobs.find((item) => item.id === cmd.jobId);
    if (!job) throw missing();
    const scope = state.growthScope.find((item) => item.jobId === job.id);
    let selected = scope?.selected ?? false;
    let labels = scope?.labels ?? [];
    if (cmd.action === 'growth_select') {
      if (cmd.selected && job.disposition === 'dismissed')
        throw invalidReference();
      selected = cmd.selected;
    } else {
      if (
        !selected ||
        job.disposition === 'dismissed' ||
        reviewStatus(job, state.profileKey, state.profileRevision) !==
          'current' ||
        !job.requirements.some((r) => r.quote === cmd.quote) ||
        suggestSkill(cmd.quote) === 'verification'
      )
        throw invalidReference();
      labels = labels.filter((item) => item.quote !== cmd.quote);
      if (cmd.label !== null)
        labels.push({ quote: cmd.quote, label: cmd.label });
    }
    put(
      `INSERT INTO growth_scope(user_id,job_id,selected,labels) VALUES(?,?,?,?)
       ON CONFLICT(user_id,job_id) DO UPDATE SET selected=excluded.selected,labels=excluded.labels`,
      job.id,
      Number(selected),
      JSON.stringify(labelList.parse(labels)),
    );
    return;
  }
  if (cmd.action === 'learning_create') {
    const job = state.jobs.find((item) => item.id === cmd.jobId);
    if (!job) throw missing();
    if (!eligibleLearningSource(state, job, cmd)) throw invalidReference();
    if (
      state.learningTasks.some(
        (task) =>
          task.jobId === job.id &&
          task.quote === cmd.quote &&
          task.skill === cmd.skill,
      )
    )
      throw new ServiceIssue('DUPLICATE_LEARNING_TASK', 409);
    const task = {
      title: cmd.title,
      purpose: cmd.purpose,
      deliverable: cmd.deliverable,
      minutes: cmd.minutes,
      completionNote: '',
      status: cmd.status,
      version: GROWTH_VERSION,
      profileKey: state.profileKey,
      profileRevision: state.profileRevision,
      reviewRevision: job.reviewRevision ?? 0,
      updatedRevision: state.revision + 1,
    } satisfies Omit<LearningTask, 'id' | 'jobId' | 'quote' | 'skill'>;
    put(
      'INSERT INTO learning_tasks(user_id,id,job_id,quote,skill,content) VALUES(?,?,?,?,?,?)',
      crypto.randomUUID(),
      job.id,
      cmd.quote,
      cmd.skill,
      JSON.stringify(task),
    );
    return;
  }
  const task = state.learningTasks.find((item) => item.id === cmd.id);
  if (!task) throw missing();
  if (cmd.action === 'learning_remove') {
    put('DELETE FROM learning_tasks WHERE user_id=? AND id=?', task.id);
    return;
  }
  if (cmd.status === 'completed' && task.status === 'rejected')
    throw new ServiceIssue('LEARNING_ACCEPT_REQUIRED', 422);
  const content = {
    title: cmd.title,
    purpose: cmd.purpose,
    deliverable: cmd.deliverable,
    minutes: cmd.minutes,
    completionNote: cmd.completionNote,
    status: cmd.status,
    version: task.version,
    profileKey: task.profileKey,
    profileRevision: task.profileRevision,
    reviewRevision: task.reviewRevision,
    updatedRevision: state.revision + 1,
  } satisfies Omit<LearningTask, 'id' | 'jobId' | 'quote' | 'skill'>;
  put(
    'UPDATE learning_tasks SET content=?2 WHERE user_id=?1 AND id=?3',
    JSON.stringify(content),
    task.id,
  );
}
