import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  commandEnvelope,
  factSchema,
  turnSchema,
  jobSchema,
  insightSchema,
  journalSchema,
} from '../shared/journal';
import type { Command, Journal } from '../shared/journal';
import { briefingCommand } from '../shared/briefing';
import { needsSearchConfirmation } from '../shared/briefing-schedule';
import {
  deleteBriefing,
  dispatchScheduledBriefing,
  resumeBriefing,
  startBriefing,
  viewBriefings,
} from './briefing';
import {
  blockedScheduleCapabilities,
  putSchedule,
  readSchedule,
  scheduleSQL,
} from './briefing-schedule';
import { extractLines, initialInsights } from '../shared/analysis';
import { checkIdentityItem, factFromConfirmation } from '../shared/identity';
import {
  MEMORY_ACTIONS,
  assertNotConfirmed,
  identityReviewStatement,
  identityReviewsSQL,
  marketFamiliesSQL,
  marketObservationsSQL,
  marketSampleSQL,
  marketTermsSQL,
  memoryStatements,
  readIdentityReviews,
  readMarketFamilies,
} from './memory';
import {
  CV_ACTIONS,
  cvStateOf,
  cvStatements,
  documentVersionFactsSQL,
  documentVersionsSQL,
  masterEntriesSQL,
  masterEntryFactsSQL,
  readDocumentVersions,
  readMasterEntries,
} from './cv';
import {
  MATERIAL_ACTIONS,
  materialStatements,
  materialVersionFactsSQL,
  materialVersionsSQL,
  readMaterialVersions,
} from './materials';
import { COMMUNICATION_ACTIONS, communicationStatements, communicationVersionFactsSQL, communicationVersionsSQL, readCommunicationVersions } from './communication';
import { INTERVIEW_ACTIONS, interviewStatements, interviewVersionFactsSQL, interviewVersionsSQL, readInterviewVersions } from './interview';
import { PROFILE_ACTIONS, profileStatements, profileVersionFactsSQL, profileVersionsSQL, readProfileVersions } from './profiles';
import { materialStateOf } from '../shared/materials';
import {
  CONNECTION_ACTIONS,
  connectionFactsSQL,
  connectionReviewsSQL,
  connectionStatements,
  connectionTargetsSQL,
  readConnectionReviews,
} from './connections';
import { applicationSchema, validateApplication } from '../shared/applications';
import {
  DRAFT_VERSION,
  evidenceMap,
  reviewStatus,
  storedDraftSchema,
} from '../shared/preparation';
import {
  exportOwnerData,
  remainingContent,
  resetEnvelope,
  resetStatements,
} from './privacy';
import { aiRequest, analyze, digest, policy, ServiceIssue } from './ai';
import type { AIEnv } from './ai';
import { discover } from './arbeitnow';
import { discoverAll } from './discovery';
import {
  growthScopeSQL,
  learningTasksSQL,
  readGrowthScope,
  readLearningTasks,
  writeGrowth,
} from './growth';
import {
  adzunaConfigured,
  discoverAdzuna,
  type AdzunaEnv,
} from './adzuna';

export type BriefingWorkflowParams = { userId: string; runId: string };
export type Runtime = {
  Bindings: Env & AIEnv & AdzunaEnv & {
    BRIEFING_WORKFLOW?: Workflow<BriefingWorkflowParams>;
  };
  Variables: { userId: string };
};
const journal = new Hono<Runtime>();
const row = z.object({ content: z.string() });
const applicationRow = z.object({
  id: z.string(),
  job_id: z.string(),
  status: z.string(),
  applied_on: z.string().nullable(),
  due_on: z.string().nullable(),
  next_action: z.string(),
  notes: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
const readApplications = (rows: unknown[]) =>
  rows.map((v) => {
    const r = applicationRow.parse(v);
    return applicationSchema.parse({
      id: r.id,
      jobId: r.job_id,
      status: r.status,
      appliedOn: r.applied_on,
      dueOn: r.due_on,
      nextAction: r.next_action,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  });
const readRows = <T>(rows: unknown[], schema: z.ZodType<T>) =>
  rows.map((v) => schema.parse(JSON.parse(row.parse(v).content)));
const revisionSQL = `SELECT coalesce(max(revision),0) AS n,
    (SELECT coalesce(max(revision),0) FROM journal_changes WHERE user_id=?1 AND profile_edit=1) AS profile_revision
    FROM journal_changes WHERE user_id=?1`;
export async function loadJournal(
  db: D1Database,
  user: string,
  env: AIEnv,
): Promise<Journal> {
  const queries = [
    revisionSQL,
    'SELECT content FROM career_facts WHERE user_id=? ORDER BY id',
    'SELECT content FROM interview_turns WHERE user_id=? ORDER BY rowid',
    'SELECT content FROM opportunities WHERE user_id=? ORDER BY rowid DESC',
    'SELECT content FROM career_insights WHERE user_id=?',
    "SELECT coalesce(sum(CASE WHEN created_at >= strftime('%Y-%m-01','now') THEN actual END),0) AS spent,coalesce(sum(CASE WHEN actual IS NULL THEN reservation END),0) AS held FROM ai_usage WHERE user_id=?",
    'SELECT id,job_id,status,applied_on,due_on,next_action,notes,created_at,updated_at FROM applications WHERE user_id=? ORDER BY created_at DESC,id',
    `SELECT application_id AS applicationId, language, document_type AS documentType,
      content, evidence_ids AS evidenceIds, status, version, profile_key AS profileKey,
      profile_revision AS profileRevision, review_revision AS reviewRevision, updated_at AS updatedAt
      FROM application_drafts WHERE user_id=? ORDER BY application_id,language,document_type`,
    growthScopeSQL,
    learningTasksSQL,
    scheduleSQL,
    identityReviewsSQL,
    marketFamiliesSQL,
    marketTermsSQL,
    marketSampleSQL,
    marketObservationsSQL,
    connectionReviewsSQL,
    connectionFactsSQL,
    connectionTargetsSQL,
    masterEntriesSQL,
    masterEntryFactsSQL,
    documentVersionsSQL,
    documentVersionFactsSQL,
    materialVersionsSQL,
    materialVersionFactsSQL,
    profileVersionsSQL,
    profileVersionFactsSQL,
    interviewVersionsSQL,
    interviewVersionFactsSQL,
    communicationVersionsSQL,
    communicationVersionFactsSQL,
  ];
  const [
    rev, facts, turns, jobs, insights, usage, apps, drafts, scope, tasks, schedule,
    reviewRows, familyRows, termRows, sampleRows, observationRows, connectionRows, connectionFactRows, connectionTargetRows,
    entryRows, entryFactRows, versionRows, versionFactRows, materialRows, materialFactRows, profileRows, profileFactRows, interviewRows, interviewFactRows, communicationRows, communicationFactRows,
  ] =
    await db.batch<Record<string, unknown>>(
      queries.map((q) => db.prepare(q).bind(user)),
    );
  const profile = readRows(facts!.results, factSchema);
  const profileKey = await digest(profile);
  const profileRevision = z
    .int()
    .nonnegative()
    .parse(rev!.results[0]?.profile_revision);
  const applications = readApplications(apps!.results);
  const opportunities = readRows(jobs!.results, jobSchema);
  const turnList = readRows(turns!.results, turnSchema);
  const jobsById = new Map(opportunities.map((job) => [job.id, job]));
  const jobsByApplication = new Map(
    applications.map((a) => [a.id, jobsById.get(a.jobId)]),
  );
  const identityReviews = await readIdentityReviews(
    reviewRows!.results,
    profile,
    turnList,
    profileKey,
    profileRevision,
  );
  const marketFamilies = readMarketFamilies(
    familyRows!.results,
    termRows!.results,
    sampleRows!.results,
    observationRows!.results,
    opportunities,
  );
  const connectionReviews = readConnectionReviews(
    connectionRows!.results,
    connectionFactRows!.results,
    connectionTargetRows!.results,
    { facts: profile, jobs: opportunities, identityReviews, marketFamilies, profileKey, profileRevision },
  );
  const masterEntries = readMasterEntries(entryRows!.results, entryFactRows!.results);
  const documentVersions = readDocumentVersions(
    versionRows!.results,
    versionFactRows!.results,
    cvStateOf({ facts: profile, jobs: opportunities, masterEntries, profileKey, profileRevision, identityReviews, marketFamilies, connectionReviews }),
  );
  const cv = cvStateOf({ facts: profile, jobs: opportunities, masterEntries, profileKey, profileRevision, identityReviews, marketFamilies, connectionReviews });
  const materialVersions = readMaterialVersions(
    materialRows!.results,
    materialFactRows!.results,
    materialStateOf(cv, { applications, documentVersions, materialVersions: [] }),
  );
  const profileVersions = readProfileVersions(profileRows!.results, profileFactRows!.results, cv);
  const interviewVersions = readInterviewVersions(interviewRows!.results, interviewFactRows!.results, { ...cv, applications });
  const communicationVersions = readCommunicationVersions(communicationRows!.results, communicationFactRows!.results, { ...cv, applications });
  return journalSchema.parse({
    profileRevision,
    revision: rev!.results[0]?.n,
    facts: profile,
    profileKey,
    turns: turnList,
    jobs: opportunities,
    identityReviews,
    marketFamilies,
    connectionReviews,
    masterEntries,
    documentVersions,
    materialVersions,
    profileVersions,
    interviewVersions,
    communicationVersions,
    applications,
    growthScope: readGrowthScope(scope!.results),
    learningTasks: readLearningTasks(tasks!.results),
    briefingSchedule: readSchedule(schedule!.results[0]),
    drafts: drafts!.results.map((r) => {
      const evidenceIds: unknown = JSON.parse(z.string().parse(r.evidenceIds));
      const draft = storedDraftSchema.parse({ ...r, evidenceIds });
      const job = jobsByApplication.get(draft.applicationId);
      const stale =
        draft.version !== DRAFT_VERSION ||
        draft.profileKey !== profileKey ||
        draft.profileRevision !== profileRevision ||
        !job ||
        draft.reviewRevision !== (job.reviewRevision ?? 0) ||
        reviewStatus(job, profileKey, profileRevision) !== 'current';
      return { ...draft, status: stale ? 'draft' : draft.status, stale };
    }),
    insights:
      readRows(insights!.results, insightSchema)[0] ?? initialInsights(profile),
    usage: { ...usage!.results[0], aiConfigured: !!policy(env) },
  });
}
function bump(
  db: D1Database,
  user: string,
  revision: number,
  profileEdit = false,
) {
  return db
    .prepare(
      'INSERT INTO journal_changes(user_id,revision,profile_edit) VALUES(?,?,?)',
    )
    .bind(user, revision + 1, Number(profileEdit));
}
type MemoryCommand = Extract<Command, { action: 'identity_reject' | 'identity_review_revalidate' | 'identity_review_clear' | 'market_family_save' | 'market_family_delete' | 'market_revalidate' }>;
type ConnectionCommand = Extract<Command, { action: 'connection_review' | 'connection_review_clear' }>;
type CvCommand = Extract<Command, { action: 'master_entry_save' | 'master_entry_delete' | 'document_save' }>;
type MaterialCommand = Extract<Command, { action: 'material_save' }>;
type ProfileCommand = Extract<Command, { action: 'profile_save' }>;
type InterviewCommand = Extract<Command, { action: 'interview_save' }>;
type CommunicationCommand = Extract<Command, { action: 'communication_save' }>;
type StoredCommand = Exclude<Command, { action: 'identity_confirm' } | MemoryCommand | ConnectionCommand | CvCommand | MaterialCommand | ProfileCommand | InterviewCommand | CommunicationCommand>;
/**
 * Turns an owner-reviewed identity item into the existing `fact` command, or refuses.
 * Nothing the model or the rules wrote is stored except through the owner's own text.
 */
async function resolveIdentity(
  cmd: Extract<Command, { action: 'identity_confirm' }>,
  state: Journal,
  db: D1Database,
  user: string,
) {
  if (
    cmd.basis.profileKey !== state.profileKey ||
    cmd.basis.profileRevision !== state.profileRevision
  )
    throw new ServiceIssue('IDENTITY_STALE', 409);
  const verdict = checkIdentityItem(cmd.item, state);
  if (!verdict.ok) throw new ServiceIssue('INVALID_IDENTITY', 422);
  const made = factFromConfirmation(verdict.item, cmd.text, cmd.kind);
  if (!made.ok)
    throw new ServiceIssue(
      made.code === 'NOT_CONFIRMABLE' ? 'IDENTITY_NOT_CONFIRMABLE' : 'INVALID_IDENTITY',
      422,
    );
  if (
    state.facts.some(
      (f) => f.text === made.fact.text && f.quote === made.fact.quote && f.mode === made.fact.mode,
    )
  )
    throw new ServiceIssue('ALREADY_CONFIRMED', 409);
  // A current review that already settled this exact proposal blocks a second fact.
  assertNotConfirmed(state, verdict.item);
  const factId = crypto.randomUUID();
  // Editing the owner's own sentence is a correction; an interpretation has no default text.
  const corrected =
    verdict.item.status !== 'interpretation' &&
    cmd.text.trim() !== (verdict.item.quote ?? '').trim();
  const review = await identityReviewStatement(db, user, {
    item: verdict.item,
    decision: corrected ? 'corrected' : 'confirmed',
    factId,
    state,
  });
  return {
    cmd: { action: 'fact', fact: made.fact } as StoredCommand,
    factId,
    extra: [review],
  };
}
async function mutate(
  db: D1Database,
  user: string,
  state: Journal,
  cmd: StoredCommand,
  opts: { factId?: string; extra?: D1PreparedStatement[] } = {},
) {
  const writes = [
    bump(
      db,
      user,
      state.revision,
      cmd.action === 'fact' || cmd.action === 'remove',
    ),
  ];
  const put = (sql: string, ...args: (string | number | null)[]) =>
    writes.push(db.prepare(sql).bind(user, ...args));
  const missing = () => new ServiceIssue('NOT_FOUND', 404);
  if (cmd.action === 'fact' || cmd.action === 'remove') {
    if (cmd.id && !state.facts.some((f) => f.id === cmd.id)) throw missing();
    const id = cmd.id ?? opts.factId ?? crypto.randomUUID();
    const facts = state.facts.filter((f) => f.id !== id);
    if (cmd.action === 'remove')
      put('DELETE FROM career_facts WHERE user_id=? AND id=?', id);
    else {
      const fact = { ...cmd.fact, id };
      facts.push(fact);
      put(
        'INSERT INTO career_facts(user_id,id,content) VALUES(?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET content=excluded.content',
        id,
        JSON.stringify(fact),
      );
    }
    put(
      'INSERT INTO career_insights(user_id,content) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET content=excluded.content',
      JSON.stringify(initialInsights(facts)),
    );
    put('UPDATE ai_usage SET result=NULL WHERE user_id=?');
  } else if (cmd.action === 'turn') {
    if (!cmd.skipped && !cmd.answer)
      throw new ServiceIssue('ANSWER_REQUIRED', 422);
    if (state.turns.some((t) => t.question === cmd.question))
      throw new ServiceIssue('ALREADY_ANSWERED', 409);
    const turn = {
      id: crypto.randomUUID(),
      question: cmd.question,
      answer: cmd.skipped ? '' : cmd.answer,
      skipped: cmd.skipped,
    };
    put(
      'INSERT INTO interview_turns(user_id,id,content) VALUES(?,?,?)',
      turn.id,
      JSON.stringify(turn),
    );
  } else if (cmd.action === 'job') {
    const hash = await digest(
      [cmd.job.title, cmd.job.company, cmd.job.url, cmd.job.description].map(
        (v) => v.trim().toLowerCase().replace(/\s+/g, ' '),
      ),
    );
    const job = jobSchema.parse({
      ...cmd.job,
      id: crypto.randomUUID(),
      collected: new Date().toISOString(),
      disposition: 'open',
      feedback: '',
      requirements: extractLines(cmd.job.description),
      reviews: [],
      constraints: [],
      profileKey: '',
    });
    if (!job.requirements.length)
      throw new ServiceIssue('SPLIT_REQUIREMENTS', 422);
    put(
      'INSERT INTO opportunities(user_id,id,fingerprint,content) VALUES(?,?,?,?)',
      job.id,
      hash,
      JSON.stringify(job),
    );
  } else if (cmd.action === 'application_create') {
    // The owner-scoped state, not the client, decides which jobs may be referenced.
    if (!state.jobs.some((j) => j.id === cmd.job)) throw missing();
    if (state.applications.some((a) => a.jobId === cmd.job))
      throw new ServiceIssue('DUPLICATE_APPLICATION', 409);
    const now = new Date().toISOString();
    put(
      "INSERT INTO applications(user_id,id,job_id,status,applied_on,due_on,next_action,notes,created_at,updated_at) VALUES(?,?,?,'preparing',NULL,NULL,'','',?,?)",
      crypto.randomUUID(),
      cmd.job,
      now,
      now,
    );
  } else if (cmd.action === 'application_update') {
    const current = state.applications.find((a) => a.id === cmd.id);
    if (!current) throw missing();
    const problem = validateApplication(current, cmd);
    if (problem) throw new ServiceIssue(problem, 422);
    writes.push(
      db
        .prepare(
          'UPDATE applications SET status=?,applied_on=?,due_on=?,next_action=?,notes=?,updated_at=? WHERE user_id=? AND id=?',
        )
        .bind(
          cmd.status,
          cmd.appliedOn,
          cmd.dueOn,
          cmd.nextAction,
          cmd.notes,
          new Date().toISOString(),
          user,
          cmd.id,
        ),
    );
  } else if (cmd.action === 'application_remove') {
    if (!state.applications.some((a) => a.id === cmd.id)) throw missing();
    // The application owns its drafts. The job snapshot and facts remain.
    put('DELETE FROM applications WHERE user_id=? AND id=?', cmd.id);
  } else if (cmd.action === 'draft_save' || cmd.action === 'draft_remove') {
    const application = state.applications.find(
      (a) => a.id === cmd.applicationId,
    );
    const job = state.jobs.find((j) => j.id === application?.jobId);
    if (!job) throw missing();
    const slot = [cmd.applicationId, cmd.language, cmd.documentType];
    if (cmd.action === 'draft_remove') {
      if (
        !state.drafts.some(
          (d) =>
            d.applicationId === cmd.applicationId &&
            d.language === cmd.language &&
            d.documentType === cmd.documentType,
        )
      )
        throw missing();
      put(
        'DELETE FROM application_drafts WHERE user_id=? AND application_id=? AND language=? AND document_type=?',
        ...slot,
      );
    } else {
      const map = evidenceMap(
        job,
        state.facts,
        state.profileKey,
        state.profileRevision,
      );
      if (cmd.reviewConfirmed && map.status !== 'current')
        throw new ServiceIssue('DRAFT_REVIEW_REQUIRED', 422);
      if (cmd.evidenceIds.some((id) => !map.selectable.has(id)))
        throw new ServiceIssue('INVALID_DRAFT_EVIDENCE', 422);
      put(
        `INSERT INTO application_drafts
          (user_id,application_id,language,document_type,content,evidence_ids,status,version,
            profile_key,profile_revision,review_revision,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(user_id,application_id,language,document_type) DO UPDATE SET
            content=excluded.content,evidence_ids=excluded.evidence_ids,status=excluded.status,
            version=excluded.version,profile_key=excluded.profile_key,
            profile_revision=excluded.profile_revision,review_revision=excluded.review_revision,
            updated_at=excluded.updated_at`,
        ...slot,
        cmd.content,
        JSON.stringify(cmd.evidenceIds),
        cmd.reviewConfirmed ? 'reviewed' : 'draft',
        DRAFT_VERSION,
        state.profileKey,
        state.profileRevision,
        job.reviewRevision ?? 0,
        new Date().toISOString(),
      );
    }
  } else if (cmd.action === 'briefing_schedule') {
    if (needsSearchConfirmation(cmd.settings, state.briefingSchedule) && !cmd.confirmSearch)
      throw new ServiceIssue('BRIEFING_SEARCH_CONFIRM_REQUIRED', 422);
    writes.push(putSchedule(db, user, cmd.settings));
  } else if (
    cmd.action === 'growth_select' ||
    cmd.action === 'growth_label' ||
    cmd.action === 'learning_create' ||
    cmd.action === 'learning_update' ||
    cmd.action === 'learning_remove'
  ) {
    writeGrowth(state, cmd, put);
  } else {
    const job = state.jobs.find((j) => j.id === cmd.id);
    if (!job) throw missing();
    if (cmd.action === 'review') {
      if (!state.facts.length) throw new ServiceIssue('PROFILE_REQUIRED', 422);
      const quotes = new Set(cmd.reviews.map((r) => r.quote));
      if (
        quotes.size !== cmd.reviews.length ||
        quotes.size !== job.requirements.length ||
        job.requirements.some((r) => !quotes.has(r.quote))
      )
        throw new ServiceIssue('INVALID_REQUIREMENTS', 422);
      const ids = new Set(
        state.facts.filter((f) => f.mode === 'fact').map((f) => f.id),
      );
      for (const r of cmd.reviews) {
        if (
          r.evidenceIds.some((id) => !ids.has(id)) ||
          (['met', 'partial'].includes(r.status) && !r.evidenceIds.length)
        )
          throw new ServiceIssue('INVALID_EVIDENCE', 422);
      }
      const required = state.facts.filter((f) => f.mode === 'mandatory');
      if (
        required.length !== cmd.constraints.length ||
        required.some((f) => !cmd.constraints.some((c) => c.id === f.id))
      )
        throw new ServiceIssue('INVALID_CONSTRAINTS', 422);
      Object.assign(job, {
        requirements: job.requirements.map((r) => ({
          ...r,
          kind: cmd.reviews.find((v) => v.quote === r.quote)?.kind ?? r.kind,
        })),
        reviews: cmd.reviews,
        constraints: cmd.constraints,
        profileKey: state.profileKey,
        reviewRevision: state.revision + 1,
      });
    } else
      Object.assign(job, { disposition: cmd.status, feedback: cmd.feedback });
    writes.push(
      db
        .prepare('UPDATE opportunities SET content=? WHERE user_id=? AND id=?')
        .bind(JSON.stringify(job), user, job.id),
    );
  }
  // The review of an identity confirmation commits with the fact and the revision, or not at all.
  await db.batch([...writes, ...(opts.extra ?? [])]);
}
journal.use('*', async (c, next) => {
  if (
    c.req.method !== 'GET' &&
    (c.req.header('Origin') !== new URL(c.req.url).origin ||
      !c.req.header('Content-Type')?.startsWith('application/json'))
  )
    throw new ServiceIssue('ORIGIN_DENIED', 403);
  await next();
});
journal.use(
  '*',
  bodyLimit({
    maxSize: 256 * 1024,
    onError: () => {
      throw new ServiceIssue('BODY_TOO_LARGE', 422);
    },
  }),
);
journal.get('/', async (c) =>
  c.json(await loadJournal(c.env.DB, c.get('userId'), c.env)),
);
journal.post('/', async (c) => {
  const user = c.get('userId'),
    db = c.env.DB;
  const { revision, command } = commandEnvelope.parse(await c.req.json());
  const state = await loadJournal(db, user, c.env);
  if (state.revision !== revision)
    throw new ServiceIssue('STALE_REVISION', 409);
  if (command.action === 'identity_confirm') {
    const { cmd, factId, extra } = await resolveIdentity(command, state, db, user);
    await mutate(db, user, state, cmd, { factId, extra });
  } else if (MEMORY_ACTIONS.has(command.action)) {
    // Memory commands change no profile fact, so the profile revision does not move.
    const writes = await memoryStatements(db, user, state, command as MemoryCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (CONNECTION_ACTIONS.has(command.action)) {
    // Decisions about connections change no profile fact either.
    const writes = connectionStatements(db, user, state, command as ConnectionCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (CV_ACTIONS.has(command.action)) {
    // The master record and document versions change no profile fact either.
    const writes = cvStatements(db, user, state, command as CvCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (MATERIAL_ACTIONS.has(command.action)) {
    // Letters and emails change no profile fact either. Nothing here sends or attaches anything.
    const writes = materialStatements(db, user, state, command as MaterialCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (PROFILE_ACTIONS.has(command.action)) {
    // Profile drafts and portfolio cases change no profile fact. Nothing is published or uploaded.
    const writes = profileStatements(db, user, state, command as ProfileCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (INTERVIEW_ACTIONS.has(command.action)) {
    // Practice answers change no profile fact. Nothing is recorded, published or sent.
    const writes = interviewStatements(db, user, state, cvStateOf(state), command as InterviewCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else if (COMMUNICATION_ACTIONS.has(command.action)) {
    // Drafts change no profile fact or application status. Nothing is sent, scheduled or notified.
    const writes = communicationStatements(db, user, state, cvStateOf(state), command as CommunicationCommand);
    await db.batch([bump(db, user, state.revision), ...writes]);
  } else await mutate(db, user, state, command as StoredCommand);
  return c.json(await loadJournal(db, user, c.env));
});
journal.get('/export', async (c) => {
  const data = await exportOwnerData(c.env.DB, c.get('userId'));
  const day = data.exportedAt.slice(0, 10);
  return c.body(JSON.stringify(data, null, 2), 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': 'attachment; filename="reroot-export-' + day + '.json"',
    'Cache-Control': 'no-store',
  });
});
// Removes personal content only. The spend ledger, uncertain reservations, the revision
// sequence and the owner's identity row stay so that caps cannot be reset by deleting data.
journal.post('/reset', async (c) => {
  const user = c.get('userId'),
    db = c.env.DB;
  const { revision } = resetEnvelope.parse(await c.req.json());
  const state = await loadJournal(db, user, c.env);
  if (state.revision !== revision) throw new ServiceIssue('STALE_REVISION', 409);
  const active = await db
    .prepare(
      "SELECT id FROM briefing_runs WHERE user_id=? AND state IN ('queued','running') LIMIT 1",
    )
    .bind(user)
    .first();
  if (active) throw new ServiceIssue('BRIEFING_ACTIVE', 409);
  await db.batch(resetStatements(db, user, revision));
  // A run that started after the check turns every statement above into a no-op.
  if ((await remainingContent(db, user)) > 0)
    throw new ServiceIssue('BRIEFING_ACTIVE', 409);
  return c.json(await loadJournal(db, user, c.env));
});
const localJournal = (url: string) =>
  import.meta.env.DEV &&
  import.meta.env.MODE === 'journal' &&
  ['127.0.0.1', 'localhost'].includes(new URL(url).hostname);
const briefingPage = z.coerce.number().int().min(0).max(1000).default(0);
journal.get('/briefing', async (c) =>
  c.json(await viewBriefings(
    c.env.DB,
    c.get('userId'),
    briefingPage.parse(c.req.query('page')),
    {
      localWorkflow: localJournal(c.req.url) && !!c.env.BRIEFING_WORKFLOW,
      localDispatch: localJournal(c.req.url),
    },
  )),
);
journal.post('/briefing', async (c) => {
  const cmd = briefingCommand.parse(await c.req.json());
  const db = c.env.DB;
  const user = c.get('userId');
  const load = () => loadJournal(db, user, c.env);
  const localDispatch = localJournal(c.req.url);
  const workflow = localDispatch ? c.env.BRIEFING_WORKFLOW : undefined;
  const capabilities = blockedScheduleCapabilities(adzunaConfigured(c.env));
  const options = { localWorkflow: !!workflow, localDispatch };
  if (cmd.action === 'tick') {
    if (!localDispatch) throw new ServiceIssue('NOT_FOUND', 404);
    const tick = await dispatchScheduledBriefing(db, user, load, Date.now, capabilities);
    return c.json(await viewBriefings(db, user, 0, { ...options, tick }));
  }
  if (cmd.action === 'start') {
    const run = await startBriefing(db, user, cmd.key, load);
    if (run.state === 'queued') {
      if (workflow) {
        try {
          await workflow.create({ id: run.id, params: { userId: user, runId: run.id } });
        } catch {
          // A duplicate dispatch can reuse the Workflow instance for this run.
          try {
            const instance = await workflow.get(run.id);
            await instance.status();
          } catch {
            throw new ServiceIssue('BRIEFING_WORKFLOW_UNAVAILABLE', 503);
          }
        }
      } else {
        await resumeBriefing(db, user, run.id, load);
      }
    }
  } else if (cmd.action === 'resume') {
    await resumeBriefing(db, user, cmd.id, load, Date.now, capabilities);
  } else {
    await deleteBriefing(db, user, cmd.id);
  }
  return c.json(await viewBriefings(db, user, 0, options));
});
journal.get('/discover/providers', (c) =>
  c.json({
    providers: [
      { id: 'arbeitnow', enabled: true },
      { id: 'adzuna', enabled: adzunaConfigured(c.env) },
    ],
  }),
);
journal.post('/discover', async (c) => {
  const { query, location, pages, provider } = z
    .strictObject({
      query: z.string().max(120),
      location: z.string().max(100),
      pages: z.number().int().min(1).max(3).optional(),
      provider: z.enum(['arbeitnow', 'adzuna', 'all']).default('arbeitnow'),
    })
    .parse(await c.req.json());
  if (provider === 'all')
    return c.json(
      await discoverAll(
        c.env,
        query.trim(),
        location.trim(),
        pages ? { pages } : {},
      ),
    );
  if (provider === 'adzuna')
    return c.json(await discoverAdzuna(c.env, query.trim(), location.trim()));
  return c.json(
    await discover(query.trim(), location.trim(), pages ? { pages } : {}),
  );
});
journal.post('/ai', async (c) => {
  const req = aiRequest.parse(await c.req.json());
  const user = c.get('userId'),
    db = c.env.DB,
    state = await loadJournal(db, user, c.env);
  const out = await analyze(db, user, c.env, req, state);
  if (req.task === 'insights') {
    const checked = insightSchema.parse(out);
    await db.batch([
      bump(db, user, state.revision),
      db
        .prepare(
          'INSERT INTO career_insights(user_id,content) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET content=excluded.content',
        )
        .bind(user, JSON.stringify(checked)),
    ]);
  }
  return c.json(out);
});
export default journal;
