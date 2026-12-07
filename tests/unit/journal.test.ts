import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filterFeed, discover } from '../../src/worker/arbeitnow';
import { policy, reserveSQL, validateResult } from '../../src/worker/ai';
import {
  extractLines,
  nextQuestion,
  suggestedEvidence,
  initialInsights,
} from '../../src/shared/analysis';
import { journalSchema, type Fact } from '../../src/shared/journal';

const fact: Fact = {
  id: '11111111-1111-4111-8111-111111111111',
  text: 'Coordinated customer projects',
  kind: 'project',
  mode: 'fact',
  source: 'manual',
  quote: '',
};
const state = journalSchema.parse({
  revision: 1,
  profileKey: 'test',
  facts: [fact],
  turns: [],
  jobs: [],
  insights: { points: [], directions: [] },
  usage: { spent: 0, held: 0, aiConfigured: false },
});
describe('synthetic identity evidence', () => {
  it('distinguishes responsibilities and mandatory and preferred quotes', () => {
    expect(
      extractLines(
        'Aufgaben\nSupport clients\nRequirements\nGerman B2 required\nSQL preferred',
      ).map((x) => x.kind),
    ).toEqual(['responsibility', 'mandatory', 'preferred']);
  });
  it('keeps possible transferable evidence separate from a decision', () => {
    expect(suggestedEvidence('Kundenkommunikation', state.facts)).toEqual([
      fact,
    ]);
    expect(suggestedEvidence('SQL required', state.facts)).toEqual([]);
    expect(initialInsights(state.facts).points[0]?.ids).toEqual([fact.id]);
  });
  it('resumes after a skipped profile-dependent question', () => {
    const first = nextQuestion([fact], [])!;
    expect(first).toContain(fact.text);
    expect(
      nextQuestion(
        [fact],
        [{ id: 'turn', question: first, answer: '', skipped: true }],
      ),
    ).not.toBe(first);
  });
  it('rejects invented CV quotes, invalid output and foreign evidence IDs', () => {
    expect(() =>
      validateResult(
        { task: 'cv', text: 'SQL' },
        { proposals: [{ kind: 'technical', quote: 'Java' }], questions: [] },
        state,
      ),
    ).toThrow();
    expect(() =>
      validateResult({ task: 'cv', text: 'SQL' }, {}, state),
    ).toThrow();
    const points = initialInsights(state.facts).points.map((p) => ({
      ...p,
      ids: ['foreign'],
    }));
    expect(() =>
      validateResult({ task: 'insights' }, { points, directions: [] }, state),
    ).toThrow();
  });
  it('fails closed without verified unexpired prices', () => {
    expect(policy({})).toBeNull();
    expect(policy({ OPENAI_API_KEY: 'synthetic', AI_POLICY: '{}' })).toBeNull();
  });
});
describe('Arbeitnow adapter', () => {
  afterEach(() => vi.unstubAllGlobals());
  const item = {
    url: 'https://example.org/synthetic',
    title: 'Projekt Lead',
    company_name: 'Synthetic',
    location: 'Berlin',
    description: '<p>Customer support</p>',
  };
  it('filters German and English without sending personal keywords and deduplicates URLs', () => {
    const data = { data: [item, item] };
    expect(filterFeed(data, 'projekt', 'berlin')).toHaveLength(1);
    expect(filterFeed(data, 'customer', 'Berlin')[0]?.excerpt).toBe(
      'Customer support',
    );
    expect(filterFeed(data, 'customer', 'Bonn')).toEqual([]);
  });
  it('separates upstream errors from empty search results', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('denied', { status: 403 })),
    );
    await expect(discover('', '')).rejects.toMatchObject({
      code: 'SOURCE_UNAVAILABLE',
    });
    expect(() => filterFeed({ data: [{}] }, '', '')).toThrow();
  });
});
describe('SQLite migration, owners and reservations', () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    for (const file of [
      '0001_users.sql',
      '0002_journal.sql',
      '0003_cached_usage.sql',
    ])
      db.exec(readFileSync('migrations/' + file, 'utf8'));
    for (const id of ['a', 'b'])
      db.prepare(
        'INSERT INTO users(id,auth_issuer,auth_subject,created_at) VALUES(?,?,?,?)',
      ).run(id, 'test', id, 'test');
  });
  afterEach(() => db.close());
  function reserve(
    id: string,
    user = 'a',
    amount = 1000000,
    date = '2026-12-01',
  ) {
    return db
      .prepare(reserveSQL)
      .run(
        id,
        user,
        date,
        'test',
        'test',
        'extract',
        'test',
        amount,
        date.slice(0, 7) + '-01',
        amount,
        user,
        date.slice(0, 10),
        amount,
      ).changes;
  }
  it('keeps reservations atomic and retains unsettled costs across rollover', () => {
    expect(reserve('one')).toBe(1);
    expect(reserve('two')).toBe(1);
    expect(reserve('three')).toBe(0);
    expect(reserve('next', 'a', 1000000, '2027-01-02')).toBe(0);
    db.prepare('UPDATE ai_usage SET actual=0 WHERE id=?').run('one');
    expect(reserve('after', 'a', 1000000, '2027-01-02')).toBe(1);
  });
  it('applies the global cap across accounts', () => {
    reserve('prior', 'b', 30000000); // Daily limit denies a single oversized reservation.
    reserve('settled', 'b');
    db.exec("UPDATE ai_usage SET actual=reservation WHERE id='settled'");
    for (let i = 0; i < 29; i++) {
      db.prepare(
        'INSERT INTO ai_usage SELECT ?,user_id,created_at,model,price_version,task,cache_key,reservation,actual,input_tokens,output_tokens,result,cached_tokens FROM ai_usage WHERE id=?',
      ).run('row' + i, 'settled');
    }
    expect(reserve('denied', 'a')).toBe(0);
  });
  it('checks revision and per-owner snapshot uniqueness in the database', () => {
    db.exec("INSERT INTO journal_changes VALUES('a',1),('b',1)");
    expect(() =>
      db.exec("INSERT INTO journal_changes VALUES('a',1)"),
    ).toThrow();
    db.exec(
      "INSERT INTO opportunities VALUES('a','1','hash','{}'),('b','1','hash','{}')",
    );
    expect(() =>
      db.exec("INSERT INTO opportunities VALUES('a','2','hash','{}')"),
    ).toThrow();
    expect(
      db
        .prepare('SELECT * FROM opportunities WHERE user_id=? AND id=?')
        .all('b', '2'),
    ).toEqual([]);
  });
});
