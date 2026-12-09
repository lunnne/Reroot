import type { DatabaseSync } from 'node:sqlite';
import { as } from './d1';
import { buildConnections } from '../../src/shared/connections';
import { buildCv } from '../../src/shared/cv';
import { cvStateOf } from '../../src/worker/cv';
import { buildCase, buildProfile } from '../../src/shared/profiles';
import { buildCommunication } from '../../src/shared/communication';
import { buildAnswer, planFor } from '../../src/shared/interview';
import { buildApplicationEmail, buildMotivationLetter, materialStateOf } from '../../src/shared/materials';

// Synthetic data only.
export const fact = { kind: 'project', mode: 'fact', text: 'Synthetic SQL project.', quote: '', source: 'manual' };
export const taskId = (user: string) => '33333333-3333-4333-8333-' + (user === 'owner' ? '000000000001' : '000000000002');
export async function seed(sql: DatabaseSync, user = 'owner') {
  const c = as(sql, user);
  await c.send({ action: 'job', job: { title: 'Synthetic role', company: 'Synthetic GmbH', url: 'https://example.org/x', description: 'Requirements\nSQL required.' } });
  await c.send({ action: 'fact', fact });
  const s = await c.state();
  const jobId = s.jobs[0]!.id;
  await c.send({ action: 'application_create', job: jobId });
  await c.send({ action: 'review', id: jobId, constraints: [], reviews: [{ quote: 'SQL required.', status: 'met', evidenceIds: [s.facts[0]!.id] }] });
  const s2 = await c.state();
  await c.send({ action: 'draft_save', applicationId: s2.applications[0]!.id, documentType: 'cv', language: 'de', content: 'Synthetischer Entwurf.', evidenceIds: [s.facts[0]!.id], reviewConfirmed: true });
  // Memory rows (issue #34): a skipped identity question and a saved market family.
  const s3 = await c.state();
  await c.send({
    action: 'identity_reject',
    basis: { profileKey: s3.profileKey, profileRevision: s3.profileRevision },
    item: {
      id: 'seed-unknown', status: 'unknown', text: 'Outcome is not recorded.', source: { type: 'fact', id: s.facts[0]!.id },
      quote: null, factIds: [], skillKey: null, skillLabel: null, dimension: 'outcome',
      explanation: 'Unknown.', limitation: '', followUp: 'What changed because of the project?',
    },
  });
  const s4 = await c.state();
  await c.send({
    action: 'market_family_save',
    name: 'Synthetic family', relation: 'target', conceptKeys: [],
    terms: [{ text: 'SQL analyst', language: 'en', origin: 'owner', confirmed: true }],
    sampleJobIds: [jobId],
    observations: [{ jobId, quote: 'SQL required.', kind: 'mandatory', category: 'skill', skillKey: 'sql', skillLabel: 'SQL', origin: 'owner', confirmed: true, ignored: false, reviewRevision: s4.jobs.find((j) => j.id === jobId)!.reviewRevision ?? 0 }],
    basis: { profileKey: s4.profileKey, profileRevision: s4.profileRevision },
  });
  // Connection memory (issue #41): one confirmed decision through the real command path.
  const s5 = await c.state();
  const proposal = buildConnections(s5).connections.find((x) => x.skillKey === 'sql')!;
  await c.send({ action: 'connection_review', key: proposal.id, decision: 'confirmed' });
  // CV Studio (issue #45): one master entry citing a fact and one tailored version, through the real commands.
  const s6 = await c.state();
  await c.send({
    action: 'master_entry_save',
    entry: { content: { kind: 'project', name: 'Synthetic SQL project', role: '', start: { year: 2024 }, end: { year: 2025 } }, factIds: [s6.facts[0]!.id] },
  });
  const s7 = await c.state();
  const app = s7.applications[0]!;
  const doc = buildCv(cvStateOf(s7), { language: 'en', job: s7.jobs.find((j) => j.id === app.jobId)!, applicationId: app.id }).document;
  await c.send({ action: 'document_save', applicationId: app.id, language: 'en', documentType: 'cv', variant: 'tailored', document: doc, reviewed: false, expectedSeq: 0 });
  // Application materials (issue #47): one motivation letter and one email, through the real command.
  const s8 = await c.state();
  const job8 = s8.jobs.find((j) => j.id === app.jobId)!;
  const ms = materialStateOf(cvStateOf(s8), s8);
  await c.send({ action: 'material_save', applicationId: app.id, language: 'en', kind: 'motivation_letter', document: buildMotivationLetter(ms, { language: 'en', job: job8, applicationId: app.id }).document, reviewed: false, expectedSeq: 0 });
  await c.send({ action: 'material_save', applicationId: app.id, language: 'en', kind: 'application_email', document: buildApplicationEmail(ms, { language: 'en', job: job8, applicationId: app.id }).document, reviewed: false, expectedSeq: 0 });
  // Profile and portfolio (issue #49): one LinkedIn draft and one case study, through the real command.
  const s9 = await c.state();
  const ps = cvStateOf(s9);
  await c.send({ action: 'profile_save', language: 'en', kind: 'linkedin_profile', document: buildProfile(ps, { language: 'en', platform: 'linkedin_profile' }).document, reviewed: false, expectedSeq: 0 });
  const entry9 = s9.masterEntries.find((e) => e.content.kind === 'project')!;
  await c.send({ action: 'profile_save', language: 'en', kind: 'portfolio_case', document: buildCase(ps, { language: 'en', subject: { entryId: entry9.id } }).document, reviewed: false, expectedSeq: 0 });
  // Interview practice (issue #51): one STAR answer citing a confirmed fact, through the real command.
  const s10 = await c.state();
  const plan10 = planFor({ ...cvStateOf(s10), applications: s10.applications }, app.id, 'en')!;
  const q10 = plan10.questions.find((q) => q.origin === 'requirement') ?? plan10.questions[0]!;
  await c.send({ action: 'interview_save', applicationId: app.id, language: 'en', kind: 'star_answer', document: buildAnswer(cvStateOf(s10), { language: 'en', question: q10, applicationId: app.id, jobId: app.jobId, factIds: [s10.facts[0]!.id] }), reviewed: false, expectedSeq: 0 });
  // Application communication (issue #53): one follow-up citing a confirmed fact, through the real command.
  const s11 = await c.state();
  const built = buildCommunication({ ...cvStateOf(s11), applications: s11.applications }, { type: 'application_follow_up', language: 'en', applicationId: app.id, events: { appliedOn: { date: '2026-12-01', source: 'owner' } }, factIds: [s11.facts[0]!.id] })!;
  await c.send({ action: 'communication_save', applicationId: app.id, language: 'en', kind: 'application_follow_up', document: built.document, reviewed: false, expectedSeq: 0 });
  sql.prepare('INSERT INTO growth_scope(user_id,job_id,selected,labels) VALUES(?,?,1,?)').run(user, jobId, '[]');
  sql.prepare('INSERT INTO learning_tasks(user_id,id,job_id,quote,skill,content) VALUES(?,?,?,?,?,?)').run(user, taskId(user), jobId, 'SQL required.', 'sql', JSON.stringify({ title: 't', purpose: 'p', deliverable: 'd', minutes: 30, completionNote: '', status: 'accepted', version: 'v', profileKey: '', profileRevision: 0, reviewRevision: 0, updatedRevision: 1 }));
  sql.prepare("INSERT INTO briefing_schedules(user_id,enabled,local_time,discovery_enabled,terms,location) VALUES(?,1,'07:30',0,'[]','')").run(user);
  sql.prepare('INSERT INTO interview_turns(user_id,id,content) VALUES(?,?,?)').run(user, 'turn-' + user, '{"id":"t","question":"q","answer":"a","skipped":false}');
  const run = '11111111-1111-4111-8111-' + (user === 'owner' ? '000000000001' : '000000000002');
  sql.prepare("INSERT INTO briefing_runs(user_id,id,kind,idempotency_key,state,checkpoint,journal_revision,profile_revision,profile_key,config_version,local_day,created_at,updated_at) VALUES(?,?,'manual',?,'complete',5,1,1,?,'v','2026-12-09','t','t')").run(user, run, run, 'a'.repeat(64));
  sql.prepare("INSERT INTO briefing_checkpoints(user_id,run_id,stage,content) VALUES(?,?,1,'{}')").run(user, run);
  sql.prepare("INSERT INTO briefing_archive(user_id,run_id,content,created_at) VALUES(?,?,'{}','t')").run(user, run);
  sql.prepare("INSERT INTO ai_usage(id,user_id,created_at,model,price_version,task,cache_key,reservation,actual,input_tokens,output_tokens,result) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run('u1-' + user, user, new Date().toISOString(), 'm', 'p', 'insights', 'k', 100000, 40000, 10, 5, '{"personal":"cached"}');
  sql.prepare("INSERT INTO ai_usage(id,user_id,created_at,model,price_version,task,cache_key,reservation) VALUES(?,?,?,?,?,?,?,?)").run('held-' + user, user, new Date().toISOString(), 'm', 'p', 'match', 'k2', 250000);
  return c;
}
