import { describe, expect, it } from 'vitest';
import { buildConnections, type ConnectionState, type StoredConnection } from '../../src/shared/connections';
import {
  buildGrowthPlan,
  defaultConstraints,
  parseConstraints,
  planFreshness,
  type Constraints,
} from '../../src/shared/growth-plan';
import type { Fact, Job } from '../../src/shared/journal';
import type { MarketFamilyRow } from '../../src/shared/memory';

// SYNTHETIC, fictional, multilingual cases. Mechanical checks only; no model, no provider.
const PK = 'profile-key';
const REV = 3;
const uuid = () => crypto.randomUUID();
type Line = { quote: string; kind?: 'mandatory' | 'preferred'; status?: 'met' | 'partial' | 'gap' | 'unknown'; evidence?: string[] };
const fact = (text: string): Fact => ({ id: uuid(), kind: 'employment', mode: 'fact', text, quote: '', source: 'manual' });
function job(n: number, lines: Line[], over: Partial<Job> = {}): Job {
  return {
    id: uuid(), title: `Rolle ${n}`, company: 'Synthetic GmbH', url: `https://jobs.example.org/${n}`, description: 'x',
    collected: `2026-12-0${(n % 8) + 1}T10:00:00.000Z`, disposition: 'saved', feedback: '',
    requirements: lines.map((l) => ({ quote: l.quote, kind: l.kind ?? 'mandatory' })),
    reviews: lines.map((l) => ({ quote: l.quote, status: l.status ?? 'unknown', evidenceIds: l.evidence ?? [] })),
    profileKey: PK, reviewRevision: REV, constraints: [], ...over,
  };
}
const family = (jobs: Job[], over: Partial<MarketFamilyRow> = {}): MarketFamilyRow => ({
  id: uuid(), name: 'Daten-Analyse', relation: 'target', conceptKeys: ['sql'], terms: [],
  sampleJobIds: jobs.map((j) => j.id), observations: [], createdRevision: 1, updatedRevision: 1, ...over,
});
const stateOf = (facts: Fact[], jobs: Job[], fam: MarketFamilyRow): ConnectionState => ({
  facts, jobs, identityReviews: [], marketFamilies: [fam], profileKey: PK, profileRevision: REV,
});
const five = (lines: Line[], facts: Fact[] = []) => {
  const jobs = [1, 2, 3, 4, 5].map((n) => job(n, lines));
  const fam = family(jobs);
  return { jobs, fam, s: stateOf(facts, jobs, fam) };
};
const plan = (s: ConnectionState, id: string, c?: Constraints, connections?: StoredConnection[]) =>
  buildGrowthPlan({ state: s, familyId: id, constraints: c, connections })!;
const by = (p: ReturnType<typeof plan>, skill: string) => p.items.find((i) => i.skillKey === skill);

describe('priority: mandatory gap vs unknown', () => {
  const { s, fam } = five([
    { quote: 'Fundierte SQL-Kenntnisse', status: 'gap' },
    { quote: 'Sicherer Umgang mit Excel', status: 'unknown' },
    { quote: 'Erfahrung mit Python', kind: 'preferred', status: 'gap' },
  ]);
  const p = plan(s, fam.id);
  it('puts a mandatory gap first, then a mandatory unknown, then the rest', () => {
    expect(p.items.map((i) => [i.skillKey, i.priority.tier])).toEqual([['sql', 1], ['excel', 2], ['python', 4]]);
  });
  it('unknown gets a verification task, never training', () => {
    const excel = by(p, 'excel')!;
    expect(excel.kind).toBe('verify_unknown');
    expect(excel.ownerState).toBe('unknown');
    expect(excel.task).toContain('학습 과제를 만들지 않습니다');
    expect(by(p, 'sql')!.kind).toBe('develop_skill');
  });
  it('shows every priority input and counts only a sample of five', () => {
    expect(p.sample).toMatchObject({ frequency: true, denominator: 5 });
    expect(by(p, 'sql')!.priority.inputs).toMatchObject({ mandatoryExample: true, jobs: 5, mandatoryJobs: 5 });
    expect(by(p, 'sql')!.priority.reason).toContain('5건');
  });
  it('every item cites exact stored lines with the review pin', () => {
    for (const i of p.items) {
      expect(i.refs.length).toBeGreaterThan(0);
      for (const r of i.refs) {
        expect(r.reviewRevision).toBe(REV);
        expect(s.jobs.find((j) => j.id === r.jobId)!.requirements.some((q) => q.quote === r.quote)).toBe(true);
      }
    }
  });
});

describe('small and duplicate samples', () => {
  it('below five identifiable jobs: examples only, no counts, order by label', () => {
    const jobs = [1, 2, 3].map((n) => job(n, [{ quote: 'Python Grundlagen' }, { quote: 'Excel Kenntnisse' }]));
    const fam = family(jobs);
    const p = plan(stateOf([], jobs, fam), fam.id);
    expect(p.sample.frequency).toBe(false);
    for (const i of p.items) expect(i.priority.inputs.jobs).toBeNull();
    expect(p.items.map((i) => i.label)).toEqual(['Excel', 'Python']);
    expect(p.items[0]!.priority.reason).toContain('표본이 적어');
  });
  it('one vacancy posted five times counts once', () => {
    const jobs = [1, 2, 3, 4, 5].map((n) => job(n, [{ quote: 'SQL Kenntnisse' }], { url: 'https://jobs.example.org/same' }));
    const fam = family(jobs);
    const p = plan(stateOf([], jobs, fam), fam.id);
    expect(p.sample.denominator).toBe(1);
    expect(p.sample.frequency).toBe(false);
  });
});

describe('credential and condition lines are verified, not trained', () => {
  const { s, fam } = five([
    { quote: 'Abgeschlossenes Studium der Informatik', status: 'unknown' },
    { quote: 'Vollzeit, Standort Berlin', status: 'unknown' },
    { quote: 'SQL Kenntnisse', status: 'gap' },
  ]);
  const p = plan(s, fam.id);
  it('creates one grouped verification item each, with no skill key', () => {
    const cred = p.items.find((i) => i.kind === 'credential')!;
    const cond = p.items.find((i) => i.kind === 'condition')!;
    expect(cred.skillKey).toBeNull();
    expect(cred.task).toContain('추측하지 않습니다');
    expect(cred.refs).toHaveLength(5);
    expect(cond.skillKey).toBeNull();
    expect(p.items.filter((i) => i.kind === 'credential')).toHaveLength(1);
  });
  it('language is its own kind', () => {
    const t = five([{ quote: 'Verhandlungssicheres Deutsch', status: 'gap' }]);
    expect(by(plan(t.s, t.fam.id), 'german')!.kind).toBe('language');
  });
});

describe('only the owner review sets state', () => {
  it('a met requirement produces no item', () => {
    const f = fact('Built SQL reports for a logistics team');
    const t = five([{ quote: 'SQL Kenntnisse', status: 'met', evidence: [f.id] }], [f]);
    expect(plan(t.s, t.fam.id).items).toHaveLength(0);
  });
  it('a confirmed link is shown as a hypothesis and never changes ownerState', () => {
    const f = fact('Built SQL reports for a logistics team');
    const t = five([{ quote: 'SQL Kenntnisse', status: 'unknown' }], [f]);
    const base = buildConnections(t.s).connections.find((c) => c.skillKey === 'sql');
    const rows: StoredConnection[] = base
      ? [{
          id: uuid(), key: base.id, decision: 'confirmed', proposal: base, connection: { ...base, status: 'confirmed' },
          createdRevision: 1, updatedRevision: 1, createdAt: 'x', state: 'current', code: null,
        }]
      : [];
    const p = plan(t.s, t.fam.id, undefined, rows);
    expect(by(p, 'sql')!.ownerState).toBe('unknown');
    expect(by(p, 'sql')!.kind).toBe('verify_unknown');
    const rejected = rows.map((r) => ({ ...r, decision: 'rejected' as const }));
    expect(by(plan(t.s, t.fam.id, undefined, rejected), 'sql')!.confirmedLinks).toBe(0);
    const stale = rows.map((r) => ({ ...r, state: 'stale' as const }));
    expect(by(plan(t.s, t.fam.id, undefined, stale), 'sql')!.confirmedLinks).toBe(0);
  });
  it('every item says completion is not proficiency', () => {
    const t = five([{ quote: 'SQL Kenntnisse', status: 'gap' }]);
    for (const i of plan(t.s, t.fam.id).items) expect(i.note).toContain('역량이 확인된 것은 아닙니다');
  });
});

describe('time capacity and effort', () => {
  const lines: Line[] = [
    { quote: 'SQL Kenntnisse', status: 'gap' },
    { quote: 'Python Kenntnisse', status: 'gap' },
    { quote: 'Excel Kenntnisse', status: 'unknown' },
  ];
  const t = five(lines);
  it('never allocates more than the weekly budget and sums match', () => {
    const c: Constraints = { ...defaultConstraints(), hoursPerWeek: 4, horizonWeeks: 3 };
    const p = plan(t.s, t.fam.id, c);
    for (const w of p.weeks) expect(w.minutes).toBeLessThanOrEqual(240);
    const placed = p.items.filter((i) => i.scheduled).reduce((n, i) => n + i.effort.minutes, 0);
    expect(p.scheduledMinutes).toBe(placed);
    for (const i of p.items.filter((x) => x.scheduled))
      expect(i.allocation.reduce((n, a) => n + a.minutes, 0)).toBe(i.effort.minutes);
    expect(p.capacityMinutes).toBe(720);
  });
  it('an item that does not fit the horizon stays unscheduled, never invented', () => {
    const c: Constraints = { ...defaultConstraints(), hoursPerWeek: 1, horizonWeeks: 1 };
    const p = plan(t.s, t.fam.id, c);
    expect(p.unscheduled).toContain(by(p, 'sql')!.key);
    expect(by(p, 'sql')!.allocation).toEqual([]);
    expect(p.scheduledMinutes).toBeLessThanOrEqual(60);
  });
  it('owner effort overrides the estimate and is labelled', () => {
    const key = by(plan(t.s, t.fam.id), 'sql')!.key;
    const p = plan(t.s, t.fam.id, { ...defaultConstraints(), effortMinutes: { [key]: 90 } });
    expect(by(p, 'sql')!.effort).toEqual({ minutes: 90, basis: 'owner' });
    expect(by(p, 'python')!.effort.basis).toBe('estimate');
  });
});

describe('resources are only what the owner provides', () => {
  const t = five([{ quote: 'SQL Kenntnisse', status: 'gap' }]);
  it('has none by default', () => {
    for (const i of plan(t.s, t.fam.id).items) expect(i.resources).toEqual([]);
  });
  it('shows an owner link with its status; rejects unsafe or malformed ones', () => {
    const key = by(plan(t.s, t.fam.id), 'sql')!.key;
    const ok = parseConstraints({ resources: { [key]: [{ title: 'Mein Kurs', url: 'https://example.org/kurs', status: 'owner_provided' }] } });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(by(plan(t.s, t.fam.id, ok.value), 'sql')!.resources[0]!.status).toBe('owner_provided');
    for (const url of ['http://example.org/x', 'https://user:pw@example.org/x', 'javascript:alert(1)', ''])
      expect(parseConstraints({ resources: { [key]: [{ title: 't', url, status: 'owner_verified' }] } }).ok).toBe(false);
    expect(parseConstraints({ resources: { [key]: [{ title: 't', url: 'https://example.org', status: 'verified_by_claude' }] } }).ok).toBe(false);
    expect(parseConstraints({ hoursPerWeek: 0 }).ok).toBe(false);
    expect(parseConstraints({ horizonWeeks: 13 }).ok).toBe(false);
  });
});

describe('stale plan and ownership', () => {
  const t = five([{ quote: 'SQL Kenntnisse', status: 'gap' }]);
  const accepted = plan(t.s, t.fam.id);
  it('is fresh when nothing changed', () => {
    expect(planFreshness(accepted, plan(t.s, t.fam.id)).fresh).toBe(true);
  });
  it('flags a changed review, owner state or profile without rewriting the accepted plan', () => {
    const snapshot = JSON.stringify(accepted);
    const j0 = t.jobs[0]!;
    const changed = t.jobs.map((j) =>
      j === j0 ? { ...j, reviewRevision: REV + 1, reviews: j.reviews.map((r) => ({ ...r, status: 'partial' as const })) } : j,
    );
    const next = plan({ ...t.s, jobs: changed }, t.fam.id);
    const f = planFreshness(accepted, next);
    expect(f.fresh).toBe(false);
    expect(f.reasons.join(' ')).toContain('검토가 바뀌');
    expect(planFreshness(accepted, plan({ ...t.s, profileRevision: REV + 1 }, t.fam.id)).fresh).toBe(false);
    expect(planFreshness(accepted, undefined).fresh).toBe(false);
    expect(JSON.stringify(accepted)).toBe(snapshot);
  });
  it('a foreign job id in the sample never becomes a reference', () => {
    const foreign = uuid();
    const fam = { ...t.fam, sampleJobIds: [...t.fam.sampleJobIds, foreign] };
    const p = plan({ ...t.s, marketFamilies: [fam] }, fam.id);
    expect(p.items.flatMap((i) => i.refs).some((r) => r.jobId === foreign)).toBe(false);
    expect(p.basis.reviews.some((r) => r.jobId === foreign)).toBe(false);
  });
  it('an unknown family has no plan', () => {
    expect(buildGrowthPlan({ state: t.s, familyId: uuid() })).toBeUndefined();
  });
});

describe('apply while learning', () => {
  it('lists saved vacancies by their assessment band, independent of plan items', () => {
    const t = five([{ quote: 'SQL Kenntnisse', status: 'unknown' }]);
    const p = plan(t.s, t.fam.id);
    expect(p.applyWhileLearning.length).toBeGreaterThan(0);
    expect(p.applyWhileLearning.every((j) => j.band !== 'blocked')).toBe(true);
    const none = plan(t.s, t.fam.id, { ...defaultConstraints(), hoursPerWeek: 1, horizonWeeks: 1 });
    expect(none.applyWhileLearning).toEqual(p.applyWhileLearning);
    const blocked = five([{ quote: 'SQL Kenntnisse', status: 'gap' }]);
    expect(plan(blocked.s, blocked.fam.id).applyWhileLearning).toEqual([]);
  });
});
