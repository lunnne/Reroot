import { z } from 'zod';
import { berlinToday } from '../shared/applications';
import {
  actionSummary,
  BRIEFING_PAGE_SIZE,
  BRIEFING_STAGE_COUNT,
  BRIEFING_VERSION,
  briefingContent,
  briefingRun,
  briefingWorkspace,
  shortlistSummary,
  snapshotSummary,
  summarizeActions,
  summarizeOpportunities,
  summarizeSnapshot,
} from '../shared/briefing';
import type { Journal } from '../shared/journal';
import {
  dueBriefingDay,
  previewBriefingSchedule,
  scheduledDiscovery,
  type tickStatus,
} from '../shared/briefing-schedule';
import {
  blockedScheduleCapabilities,
  planScheduledDiscovery,
  readSchedule,
  scheduleSQL,
  type ScheduleCapabilities,
} from './briefing-schedule';
import { ServiceIssue } from './ai';

export type LoadBriefingJournal = () => Promise<Journal>;
export const BRIEFING_LEASE_MS = 30_000;
const nowIso = (now: number) => new Date(now).toISOString();
const missing = () => new ServiceIssue('NOT_FOUND', 404);
const runFields = `id,CASE WHEN scheduled_day IS NULL THEN 'manual' ELSE 'scheduled' END AS trigger,
  state,checkpoint,journal_revision AS journalRevision,
  profile_revision AS profileRevision,config_version AS configVersion,
  local_day AS localDay,lease_until AS leaseUntil,error_code AS errorCode,
  created_at AS createdAt,updated_at AS updatedAt`;
const rowSchema = briefingRun.extend({ profileKey: z.string().length(64) });
type Row = z.infer<typeof rowSchema>;
const currentRevision = `coalesce((SELECT max(revision) FROM journal_changes
  WHERE user_id=briefing_runs.user_id),0)`;
const retire = `UPDATE briefing_runs SET state='stale',error_code='input_changed',
  lease_token=NULL,lease_until=NULL,updated_at=? WHERE user_id=?
  AND state IN ('queued','running','failed')
  AND (journal_revision != ${currentRevision} OR config_version != ?)`;

const retireExpiredSchedule = `UPDATE briefing_runs SET state='stale',error_code='input_changed',
  lease_token=NULL,lease_until=NULL,updated_at=? WHERE user_id=? AND scheduled_day < ?
  AND (state IN ('queued','failed') OR (state='running' AND lease_until<=?))`;

function insertPinnedRun(
  db: D1Database,
  user: string,
  key: string,
  snapshot: Journal,
  now: number,
  scheduledDay: string | null,
) {
  return db
    .prepare(
      `INSERT OR IGNORE INTO briefing_runs
    (user_id,id,kind,idempotency_key,state,journal_revision,profile_revision,profile_key,
      config_version,local_day,created_at,updated_at,scheduled_day)
    SELECT ?1,?2,'manual',?3,'queued',?4,?5,?6,?7,?8,?9,?9,?10
    WHERE ?4=coalesce((SELECT max(revision) FROM journal_changes WHERE user_id=?1),0)
      AND (?10 IS NULL OR EXISTS (SELECT 1 FROM briefing_schedules WHERE user_id=?1 AND enabled=1))`,
    )
    .bind(
      user,
      crypto.randomUUID(),
      key,
      snapshot.revision,
      snapshot.profileRevision,
      snapshot.profileKey,
      BRIEFING_VERSION,
      berlinToday(new Date(now)),
      nowIso(now),
      scheduledDay,
    );
}

async function findRun(db: D1Database, user: string, id: string): Promise<Row> {
  const row = await db
    .prepare(
      `SELECT ${runFields},profile_key AS profileKey
    FROM briefing_runs WHERE user_id=? AND id=?`,
    )
    .bind(user, id)
    .first();
  if (!row) throw missing();
  return rowSchema.parse(row);
}

export async function startBriefing(
  db: D1Database,
  user: string,
  key: string,
  load: LoadBriefingJournal,
  clock = Date.now,
) {
  const byKey = () =>
    db
      .prepare(
        "SELECT id FROM briefing_runs WHERE user_id=? AND kind='manual' AND scheduled_day IS NULL AND idempotency_key=?",
      )
      .bind(user, key)
      .first<string>('id');
  const existing = await byKey();
  if (existing) return findRun(db, user, existing);

  const snapshot = await load();
  const now = clock();
  await db.batch([
    db.prepare(retire).bind(nowIso(now), user, BRIEFING_VERSION),
    db
      .prepare(retireExpiredSchedule)
      .bind(nowIso(now), user, berlinToday(new Date(now)), now),
    insertPinnedRun(db, user, key, snapshot, now, null),
  ]);
  const result = await byKey();
  if (result) return findRun(db, user, result);
  const active = await db
    .prepare(
      "SELECT id FROM briefing_runs WHERE user_id=? AND state IN ('queued','running')",
    )
    .bind(user)
    .first();
  throw new ServiceIssue(
    active ? 'BRIEFING_ACTIVE' : 'BRIEFING_INPUT_CHANGED',
    409,
  );
}

export async function dispatchScheduledBriefing(
  db: D1Database,
  user: string,
  load: LoadBriefingJournal,
  clock = Date.now,
  capabilities = blockedScheduleCapabilities(),
): Promise<z.infer<typeof tickStatus>> {
  const snapshot = await load();
  const now = clock();
  const day = dueBriefingDay(snapshot.briefingSchedule, new Date(now));
  if (!snapshot.briefingSchedule.enabled) return 'disabled';
  if (!day) return 'not_due';
  const byDay = () =>
    db
      .prepare(
        'SELECT id FROM briefing_runs WHERE user_id=? AND scheduled_day=?',
      )
      .bind(user, day)
      .first<string>('id');
  let id = await byDay();
  if (!id) {
    await db.batch([
      db.prepare(retire).bind(nowIso(now), user, BRIEFING_VERSION),
      db.prepare(retireExpiredSchedule).bind(nowIso(now), user, day, now),
      insertPinnedRun(db, user, crypto.randomUUID(), snapshot, now, day),
    ]);
    id = await byDay();
    if (!id) {
      const current = await load();
      if (!current.briefingSchedule.enabled) return 'disabled';
      if (!dueBriefingDay(current.briefingSchedule, new Date(now)))
        return 'not_due';
      const active = await db
        .prepare(
          "SELECT id FROM briefing_runs WHERE user_id=? AND state IN ('queued','running')",
        )
        .bind(user)
        .first();
      return active ? 'busy' : 'input_changed';
    }
  }
  const run = await findRun(db, user, id);
  const recoverable =
    run.state === 'queued' ||
    (run.state === 'running' &&
      run.leaseUntil !== null &&
      run.leaseUntil <= now);
  if (!recoverable) return 'unchanged';
  const resumed = await resumeBriefing(db, user, id, load, clock, capabilities);
  return resumed.state === 'running' || resumed.state === 'queued'
    ? 'busy'
    : 'processed';
}

async function checkpointData(
  db: D1Database,
  user: string,
  id: string,
  stage: number,
) {
  const json = await db
    .prepare(
      'SELECT content FROM briefing_checkpoints WHERE user_id=? AND run_id=? AND stage=?',
    )
    .bind(user, id, stage)
    .first<string>('content');
  if (json === null) throw new Error('briefing_checkpoint_missing');
  const data: unknown = JSON.parse(json);
  return data;
}

class InputsChanged extends Error {}

async function derive(
  db: D1Database,
  user: string,
  run: Row,
  stage: number,
  load: LoadBriefingJournal,
  capabilities: ScheduleCapabilities,
): Promise<object> {
  if (stage === 1 && run.trigger === 'manual')
    return { configVersion: BRIEFING_VERSION, source: 'private_journal' };
  if (stage === 5) {
    const discovery =
      run.trigger === 'scheduled'
        ? z
            .object({ discovery: scheduledDiscovery })
            .parse(await checkpointData(db, user, run.id, 1)).discovery
        : undefined;
    return briefingContent.parse({
      discovery,
      snapshot: snapshotSummary.parse(
        await checkpointData(db, user, run.id, 2),
      ),
      opportunities: shortlistSummary.parse(
        await checkpointData(db, user, run.id, 3),
      ),
      actions: actionSummary.parse(await checkpointData(db, user, run.id, 4)),
      searchedProviders: 0,
      paidMicrousd: 0,
    });
  }
  const state = await load();
  if (
    state.revision !== run.journalRevision ||
    state.profileKey !== run.profileKey ||
    state.profileRevision !== run.profileRevision
  )
    throw new InputsChanged();
  if (stage === 1) {
    if (!state.briefingSchedule.enabled) throw new InputsChanged();
    return {
      configVersion: BRIEFING_VERSION,
      source: 'private_journal',
      discovery: await planScheduledDiscovery(
        state.briefingSchedule,
        capabilities,
      ),
    };
  }
  if (stage === 2) return summarizeSnapshot(state);
  if (stage === 3) return summarizeOpportunities(state);
  return summarizeActions(state, run.localDay);
}

async function commitStage(
  db: D1Database,
  user: string,
  run: Row,
  stage: number,
  token: string,
  content: object,
  now: number,
) {
  const guard = `user_id=? AND id=? AND lease_token=? AND lease_until>? AND checkpoint=?
    AND journal_revision=${currentRevision}`;
  const pin = [user, run.id, token, now, stage - 1] as const;
  const final = stage === BRIEFING_STAGE_COUNT;
  const writes = [
    db
      .prepare(
        `INSERT INTO briefing_checkpoints(user_id,run_id,stage,content)
      SELECT user_id,id,?,? FROM briefing_runs WHERE ${guard}`,
      )
      .bind(
        stage,
        JSON.stringify(final ? { archived: true } : content),
        ...pin,
      ),
  ];
  if (final) {
    writes.push(
      db
        .prepare(
          `INSERT INTO briefing_archive(user_id,run_id,content,created_at)
      SELECT user_id,id,?,? FROM briefing_runs WHERE ${guard}`,
        )
        .bind(JSON.stringify(content), nowIso(now), ...pin),
    );
  }
  writes.push(
    db
      .prepare(
        `UPDATE briefing_runs SET checkpoint=?,updated_at=?,state=?,lease_token=?,lease_until=?
    WHERE ${guard}`,
      )
      .bind(
        stage,
        nowIso(now),
        final ? 'complete' : 'running',
        final ? null : token,
        final ? null : now + BRIEFING_LEASE_MS,
        ...pin,
      ),
  );
  const results = await db.batch(writes);
  return !!results.at(-1)?.meta.changes;
}

export async function resumeBriefing(
  db: D1Database,
  user: string,
  id: string,
  load: LoadBriefingJournal,
  clock = Date.now,
  capabilities = blockedScheduleCapabilities(),
) {
  const initial = await findRun(db, user, id);
  if (initial.state === 'complete' || initial.state === 'stale') return initial;
  const now = clock();
  const token = crypto.randomUUID();
  // A stale caller can never reacquire a lease over a newer journal revision.
  await db.prepare(retire).bind(nowIso(now), user, BRIEFING_VERSION).run();
  await db
    .prepare(retireExpiredSchedule)
    .bind(nowIso(now), user, berlinToday(new Date(now)), now)
    .run();
  const claim = await db
    .prepare(
      `UPDATE OR IGNORE briefing_runs
    SET state='running',lease_token=?,lease_until=?,error_code=NULL,updated_at=?
    WHERE user_id=? AND id=? AND journal_revision=${currentRevision}
    AND (state IN ('queued','failed') OR (state='running' AND lease_until<=?))`,
    )
    .bind(token, now + BRIEFING_LEASE_MS, nowIso(now), user, id, now)
    .run();
  if (!claim.meta.changes) return findRun(db, user, id);

  const run = await findRun(db, user, id);
  let snapshot: Promise<Journal> | undefined;
  const loadSnapshot = () => (snapshot ??= load());
  try {
    for (
      let stage = run.checkpoint + 1;
      stage <= BRIEFING_STAGE_COUNT;
      stage++
    ) {
      const content = await derive(
        db,
        user,
        run,
        stage,
        loadSnapshot,
        capabilities,
      );
      const committed = await commitStage(
        db,
        user,
        run,
        stage,
        token,
        content,
        clock(),
      );
      if (!committed) {
        await db
          .prepare(retire)
          .bind(nowIso(clock()), user, BRIEFING_VERSION)
          .run();
        break;
      }
    }
  } catch (error) {
    const changed = error instanceof InputsChanged;
    await db
      .prepare(
        `UPDATE briefing_runs SET state=?,error_code=?,updated_at=?,lease_token=NULL,lease_until=NULL
      WHERE user_id=? AND id=? AND lease_token=?`,
      )
      .bind(
        changed ? 'stale' : 'failed',
        changed ? 'input_changed' : 'stage_failed',
        nowIso(clock()),
        user,
        id,
        token,
      )
      .run();
  }
  return findRun(db, user, id);
}

const viewRun = briefingRun.extend({ outdated: z.number() });
const viewRunFields = `${runFields},
  (state IN ('queued','running','failed') AND
    (journal_revision != ${currentRevision} OR config_version != ?)) AS outdated`;

function presentRun(value: unknown, now: Date) {
  if (!value) return null;
  const run = viewRun.parse(value);
  const closedWindow =
    run.trigger === 'scheduled' &&
    run.localDay < berlinToday(now) &&
    (run.state === 'queued' ||
      run.state === 'failed' ||
      (run.state === 'running' && (run.leaseUntil ?? 0) <= now.getTime()));
  return run.outdated || closedWindow
    ? {
        ...run,
        state: 'stale' as const,
        errorCode: 'input_changed' as const,
        leaseUntil: null,
      }
    : run;
}
const archiveRow = z.object({
  runId: z.uuid(),
  trigger: z.enum(['manual', 'scheduled']),
  localDay: z.string(),
  createdAt: z.string(),
  stale: z.number(),
  content: z.string(),
});
export async function viewBriefings(
  db: D1Database,
  user: string,
  page: number,
  options: {
    localWorkflow: boolean;
    localDispatch?: boolean;
    tick?: z.infer<typeof tickStatus>;
  },
  now = new Date(),
) {
  const [runs, archives, schedules, latestScheduled] = await db.batch<
    Record<string, unknown>
  >([
    db
      .prepare(
        `SELECT ${viewRunFields} FROM briefing_runs WHERE user_id=?
      ORDER BY (state IN ('queued','running')) DESC,created_at DESC,rowid DESC LIMIT 1`,
      )
      .bind(BRIEFING_VERSION, user),
    db
      .prepare(
        `SELECT a.run_id AS runId,r.local_day AS localDay,a.created_at AS createdAt,a.content,
      CASE WHEN r.scheduled_day IS NULL THEN 'manual' ELSE 'scheduled' END AS trigger,
      (r.journal_revision != coalesce((SELECT max(revision) FROM journal_changes WHERE user_id=a.user_id),0)
       OR r.config_version != ?) AS stale
      FROM briefing_archive a JOIN briefing_runs r ON r.user_id=a.user_id AND r.id=a.run_id
      WHERE a.user_id=? ORDER BY a.created_at DESC,a.run_id DESC LIMIT ? OFFSET ?`,
      )
      .bind(
        BRIEFING_VERSION,
        user,
        BRIEFING_PAGE_SIZE + 1,
        page * BRIEFING_PAGE_SIZE,
      ),
    db.prepare(scheduleSQL).bind(user),
    db
      .prepare(
        `SELECT ${viewRunFields} FROM briefing_runs WHERE user_id=? AND scheduled_day IS NOT NULL
      ORDER BY scheduled_day DESC LIMIT 1`,
      )
      .bind(BRIEFING_VERSION, user),
  ]);
  const lastRun = presentRun(latestScheduled!.results[0], now);
  return briefingWorkspace.parse({
    run: presentRun(runs!.results[0], now),
    archive: archives!.results.slice(0, BRIEFING_PAGE_SIZE).map((value) => {
      const row = archiveRow.parse(value);
      const content: unknown = JSON.parse(row.content);
      return { ...row, stale: row.stale === 1, content };
    }),
    hasOlder: archives!.results.length > BRIEFING_PAGE_SIZE,
    localWorkflow: options.localWorkflow,
    schedule: {
      ...previewBriefingSchedule(
        readSchedule(schedules!.results[0]),
        now,
        lastRun?.localDay ?? null,
      ),
      lastRun,
      localDispatch: options.localDispatch ?? false,
      tick: options.tick,
    },
  });
}

export async function deleteBriefing(db: D1Database, user: string, id: string) {
  const run = await findRun(db, user, id);
  if (run.state !== 'complete') throw missing();
  // Retain the completed run and its idempotency key after deleting the result.
  await db.batch([
    db
      .prepare('DELETE FROM briefing_archive WHERE user_id=? AND run_id=?')
      .bind(user, id),
    db
      .prepare('DELETE FROM briefing_checkpoints WHERE user_id=? AND run_id=?')
      .bind(user, id),
  ]);
}
