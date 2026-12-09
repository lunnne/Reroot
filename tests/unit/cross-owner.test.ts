import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addUsers, as, migrate } from '../support/d1';
import { seed, taskId } from '../support/seed';
import { CONTENT_TABLES } from '../../src/worker/privacy';

// Synthetic data only. "attacker" is a second registered owner who knows the victim's record IDs.
let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  migrate(sql);
  addUsers(sql, ['owner', 'attacker']);
});
afterEach(() => sql.close());

const dump = (user: string) =>
  JSON.stringify(
    [...CONTENT_TABLES, 'ai_usage', 'journal_changes'].map((t) =>
      sql.prepare(`SELECT * FROM ${t} WHERE user_id=? ORDER BY rowid`).all(user),
    ),
  );

async function setup() {
  const owner = await seed(sql, 'owner');
  const attacker = as(sql, 'attacker');
  await attacker.send({ action: 'fact', fact: { kind: 'project', mode: 'fact', text: 'Own fact.', quote: '', source: 'manual' } });
  const s = await owner.state();
  return {
    owner,
    attacker,
    jobId: s.jobs[0]!.id,
    factId: s.facts[0]!.id,
    appId: s.applications[0]!.id,
    runId: '11111111-1111-4111-8111-000000000001',
    task: taskId('owner'),
  };
}

describe('cross-owner references are refused and change nothing', () => {
  it('journal commands that name another owner\'s record', async () => {
    const x = await setup();
    const before = dump('owner');
    const app = { status: 'applied', appliedOn: '2026-12-01', dueOn: null, nextAction: '', notes: '', correction: false };
    const slot = { applicationId: x.appId, documentType: 'cv', language: 'de' };
    const commands: Record<string, unknown> = {
      fact_edit: { action: 'fact', id: x.factId, fact: { kind: 'project', mode: 'fact', text: 'Hijacked', quote: '', source: 'manual' } },
      fact_remove: { action: 'remove', id: x.factId },
      review: { action: 'review', id: x.jobId, constraints: [], reviews: [{ quote: 'SQL required.', status: 'gap', evidenceIds: [] }] },
      disposition: { action: 'disposition', id: x.jobId, status: 'dismissed', feedback: 'x' },
      application_create: { action: 'application_create', job: x.jobId },
      application_update: { action: 'application_update', id: x.appId, ...app },
      application_remove: { action: 'application_remove', id: x.appId, confirm: true },
      draft_save: { action: 'draft_save', ...slot, content: 'Hijacked', evidenceIds: [], reviewConfirmed: false },
      draft_remove: { action: 'draft_remove', ...slot, confirm: true },
      growth_select: { action: 'growth_select', jobId: x.jobId, selected: false },
      growth_label: { action: 'growth_label', jobId: x.jobId, quote: 'SQL required.', label: 'sql' },
      learning_create: { action: 'learning_create', jobId: x.jobId, quote: 'SQL required.', skill: 'sql', title: 't', purpose: 'p', deliverable: 'd', minutes: 30, status: 'accepted' },
      learning_update: { action: 'learning_update', id: x.task, title: 'h', purpose: 'p', deliverable: 'd', minutes: 30, completionNote: '', status: 'completed' },
      learning_remove: { action: 'learning_remove', id: x.task, confirm: true },
    };
    for (const [name, command] of Object.entries(commands)) {
      const res = await x.attacker.send(command);
      expect(res.status, name).toBeGreaterThanOrEqual(400);
      expect(res.status, name).toBeLessThan(500);
    }
    expect(dump('owner')).toBe(before);
  });

  it('briefing run commands that name another owner\'s run', async () => {
    const x = await setup();
    const before = dump('owner');
    for (const command of [
      { action: 'resume', id: x.runId },
      { action: 'delete', id: x.runId, confirm: true },
    ]) {
      const res = await x.attacker.post('/briefing', command);
      expect([404, 409, 400, 422], JSON.stringify(command)).toContain(res.status);
    }
    expect(dump('owner')).toBe(before);
    const view = JSON.stringify(await (await x.attacker.request('/briefing')).json());
    expect(view).not.toContain(x.runId);
  });

  it('reads, export and reset only ever touch the caller', async () => {
    const x = await setup();
    const state = JSON.stringify(await x.attacker.state());
    for (const secret of [x.jobId, x.appId, x.factId, x.task, 'Synthetic role', 'Synthetischer Entwurf']) expect(state).not.toContain(secret);
    expect(JSON.stringify(await (await x.attacker.request('/export')).json())).not.toContain('Synthetic role');
    const before = dump('owner');
    expect((await x.attacker.post('/reset', { revision: (await x.attacker.state()).revision, confirm: 'DELETE MY REROOT DATA' })).status).toBe(200);
    expect(dump('owner')).toBe(before);
  });

  it('usage figures are per owner', async () => {
    const x = await setup();
    expect((await x.owner.state()).usage).toMatchObject({ spent: 40000, held: 250000 });
    expect((await x.attacker.state()).usage).toMatchObject({ spent: 0, held: 0 });
  });
});
