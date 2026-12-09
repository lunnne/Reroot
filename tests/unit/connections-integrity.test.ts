import { describe, expect, it } from 'vitest';
import {
  allProposals,
  buildConnections,
  buildFamilyConnections,
  checkConnection,
  isStale,
  lineTarget,
  type ConnectionState,
} from '../../src/shared/connections';
import type { Fact, Job } from '../../src/shared/journal';
import type { MarketFamilyRow } from '../../src/shared/memory';

// SYNTHETIC adversarial cases for connection-v2 (issue #41). Each one is a forged or drifted
// proposal that the first version of the validator accepted. Mechanical checks only.
const PK = 'pk';
const REV = 3;
const uuid = () => crypto.randomUUID();
const EXCEL_ID = uuid();
const fact = (text: string, over: Partial<Fact> = {}): Fact => ({ id: uuid(), kind: 'employment', mode: 'fact', text, quote: '', source: 'manual', ...over });
type L = [string, 'mandatory' | 'preferred' | 'responsibility', 'met' | 'partial' | 'unknown' | 'gap'];
function job(title: string, lines: L[], over: Partial<Job> = {}): Job {
  return {
    id: uuid(), title, company: 'Synthetic GmbH', url: `https://jobs.example.org/${encodeURIComponent(title)}`, description: 'x',
    collected: '2026-12-01T10:00:00.000Z', disposition: 'saved', feedback: '',
    requirements: lines.map(([quote, kind]) => ({ quote, kind })),
    // A review marked met without cited evidence does not count as met, so met lines cite the fact.
    reviews: lines.map(([quote, , status]) => ({ quote, status, evidenceIds: status === 'met' ? [EXCEL_ID] : [] })),
    profileKey: PK, reviewRevision: REV, constraints: [], ...over,
  };
}
const st = (facts: Fact[], jobs: Job[], extra: Partial<ConnectionState> = {}): ConnectionState => ({
  facts, jobs, identityReviews: [], marketFamilies: [], profileKey: PK, profileRevision: REV, ...extra,
});
const obs = (jb: Job, quote: string, over: object = {}) => ({
  jobId: jb.id, quote, kind: 'mandatory' as const, category: 'skill' as const, skillKey: 'excel', skillLabel: 'Excel',
  origin: 'owner' as const, confirmed: true, ignored: false, reviewRevision: REV, stale: false, ...over,
});
const fam = (jobs: Job[], observations: object[], over: Partial<MarketFamilyRow> = {}): MarketFamilyRow => ({
  id: uuid(), name: 'Excel family', relation: 'target', conceptKeys: ['excel'], terms: [], sampleJobIds: jobs.map((j) => j.id),
  observations: observations as MarketFamilyRow['observations'], createdRevision: 1, updatedRevision: 1, ...over,
});
const code = (c: unknown, s: ConnectionState) => {
  const v = checkConnection(c, s);
  return v.ok ? 'ok' : v.code;
};
const excel = fact('Built Excel sheets for rotas.', { kind: 'technical', id: EXCEL_ID });
const excel2 = fact('Maintained Excel budgets for a club.', { kind: 'project' });
const only = (s: ConnectionState, quote: string) => buildConnections(s).connections.find((c) => c.target.kind === 'job' && c.target.quote === quote)!;

describe('job targets must be actually reviewed and current', () => {
  const j = job('A', [['Excel is a plus', 'preferred', 'unknown']]);
  const s = st([excel], [j]);
  const c = only(s, 'Excel is a plus');
  it('rejects a job without stored reviews or a profile pin, which the old stale check let through', () => {
    expect(code(c, st([excel], [{ ...j, reviews: [], profileKey: undefined as unknown as string }]))).toBe('UNREVIEWED_TARGET');
    expect(code(c, st([excel], [{ ...j, reviews: [] }]))).toBe('UNREVIEWED_TARGET');
  });
  it('rejects a dismissed job and a job reviewed against an older profile', () => {
    expect(code(c, st([excel], [{ ...j, disposition: 'dismissed' }]))).toBe('STALE_TARGET');
    expect(code(c, st([excel], [{ ...j, reviewRevision: REV - 1 }]))).toBe('STALE_TARGET');
  });
  it('rejects a v1-shaped connection instead of upgrading it silently', () => {
    const { skillSource: _skillSource, ...rest } = c;
    void _skillSource;
    expect(code({ ...rest, version: 'connection-v1' }, s)).toBe('INVALID_SHAPE');
  });
});

describe('gap, adjacency and owner marks', () => {
  it('rejects an invented gap: a contradiction text is not an owner mark', () => {
    const j = job('C', [['Kenntnisse in Python', 'mandatory', 'unknown']]);
    const s = st([], [j]);
    const c = only(s, 'Kenntnisse in Python');
    expect(c.relation).toBe('unknown');
    expect(code({ ...c, relation: 'gap', contradiction: 'I decided this is a gap', strength: null }, s)).toBe('GAP_NOT_MARKED');
  });
  it('accepts a gap only where the owner marked every referenced line, and keeps it a gap', () => {
    const j = job('G', [['Excel required', 'mandatory', 'gap']]);
    const s = st([excel], [j]);
    expect(only(s, 'Excel required')).toMatchObject({ relation: 'gap', strength: null, evidence: [] });
    expect(code(only(s, 'Excel required'), s)).toBe('ok');
  });
  it('rejects a positive claim on an owner-marked gap unless the contradiction stays and strength is weak', () => {
    const j = job('H', [['Excel required', 'mandatory', 'gap']]);
    const s = st([excel], [j]);
    const g = only(s, 'Excel required');
    const ev = [{ factId: excel.id, source: 'manual' as const, chain: 'none' as const, reviewId: null, fingerprint: 'x' }];
    const real = buildConnections(st([excel], [job('H2', [['Excel is a plus', 'preferred', 'unknown']])])).connections[0]!.evidence;
    void ev;
    const forged = (over: object) => ({ ...g, evidence: real, relation: 'transferable', sellingPoint: null, ...over });
    expect(code(forged({ strength: 'weak', contradiction: null }), s)).toBe('OWNER_GAP');
    expect(code(forged({ strength: 'moderate', contradiction: 'kept' }), s)).toBe('OWNER_GAP');
    expect(code({ ...g, relation: 'unknown', contradiction: null }, s)).toBe('INVALID_RELATION');
  });
  it('rejects an unrelated adjacent link: adjacency must be one the catalog documents', () => {
    const py = fact('Wrote Python scripts for reports.', { kind: 'technical' });
    const j = job('D', [['Strong communication skills', 'preferred', 'unknown']]);
    const s = st([py], [j]);
    const base = only(s, 'Strong communication skills');
    expect(base.relation).toBe('unknown');
    const withEvidence = buildConnections(st([py], [job('D2', [['Python is a plus', 'preferred', 'unknown']])])).connections[0]!.evidence;
    expect(code({ ...base, relation: 'adjacent', strength: 'weak', evidence: withEvidence, sellingPoint: null }, s)).toBe('ADJACENCY_UNDOCUMENTED');
  });
  it('accepts an adjacent link only for a documented adjacency, in either direction', () => {
    const service = fact('Handled customer questions at the counter.');
    const s = st([service], [job('E', [['Strong communication skills', 'preferred', 'unknown']])]);
    expect(only(s, 'Strong communication skills')).toMatchObject({ relation: 'adjacent', strength: 'weak' });
  });
});

describe('direct needs the owner, strength is capped by evidence', () => {
  it('direct strong needs two facts and the owner marked every line met', () => {
    const j = job('S', [['Excel is required', 'mandatory', 'met']]);
    const one = st([excel], [j]);
    const strong = { ...only(one, 'Excel is required'), strength: 'strong' };
    expect(code(strong, one)).toBe('STRENGTH_TOO_HIGH');
    const two = st([excel, excel2], [j]);
    expect(only(two, 'Excel is required')).toMatchObject({ relation: 'direct', strength: 'strong' });
    expect(code(only(two, 'Excel is required'), two)).toBe('ok');
  });
  it('direct strong is refused on a preferred line the owner did not mark met', () => {
    const j = job('S2', [['Excel is a plus', 'preferred', 'unknown']]);
    const two = st([excel, excel2], [j]);
    const c = only(two, 'Excel is a plus');
    expect(c).toMatchObject({ relation: 'direct', strength: 'moderate' });
    expect(code({ ...c, strength: 'strong' }, two)).toBe('STRENGTH_TOO_HIGH');
  });
  it('transferable moderate needs two sharing facts', () => {
    const training = fact('Trained new kitchen staff.');
    const s = st([training], [job('T', [['Onboarding of new hires', 'responsibility', 'unknown']])]);
    const c = only(s, 'Onboarding of new hires');
    expect(c.strength).toBe('weak');
    expect(code({ ...c, strength: 'moderate' }, s)).toBe('STRENGTH_TOO_HIGH');
  });
  it('partial and unknown mandatory lines never become direct', () => {
    for (const status of ['partial', 'unknown'] as const) {
      const s = st([excel], [job('M' + status, [['Excel is required', 'mandatory', status]])]);
      const c = only(s, 'Excel is required');
      expect(c.relation).toBe('transferable');
      expect(code({ ...c, relation: 'direct', strength: 'moderate' }, s)).toBe('MANDATORY_NOT_MET');
    }
  });
  it('treats the owner confirmed fact as the only thing that makes evidence: an unconfirmed fact is no evidence', () => {
    const idea = fact('Maybe I know Excel.', { kind: 'technical', mode: 'explore' });
    const s = st([idea], [job('O', [['Excel is required', 'mandatory', 'unknown']])]);
    expect(only(s, 'Excel is required').relation).toBe('unknown');
  });
});

describe('text fields', () => {
  const training = fact('Trained new kitchen staff.');
  const s = st([training], [job('X', [['Onboarding of new hires', 'responsibility', 'unknown']])]);
  const c = only(s, 'Onboarding of new hires');
  it('rejects an added number, title or credential in ANY authored field', () => {
    for (const field of ['limitation', 'contradiction', 'verifyNext'] as const)
      expect(code({ ...c, [field]: 'Hold a certified trainer license for 12 years', ...(field === 'contradiction' ? { relation: 'transferable' } : {}) }, s), field).toBe('UNSUPPORTED_CLAIM');
    expect(code({ ...c, skillLabel: 'Senior onboarding' }, s)).toBe('UNSUPPORTED_CLAIM');
  });
  it('still accepts the same field when the sources contain the words', () => {
    const rich = fact('Held a certified trainer license while I trained new kitchen staff for 12 years.');
    const s2 = st([rich], [job('X2', [['Onboarding of new hires', 'responsibility', 'unknown']])]);
    const c2 = only(s2, 'Onboarding of new hires');
    expect(code({ ...c2, verifyNext: 'Note the certified trainer license and 12 years.' }, s2)).toBe('ok');
  });
});

describe('labels: conflicts, stale and ignored labels', () => {
  const training = fact('Trained new kitchen staff.');
  const j = job('L', [['Wir erwarten Sorgfalt', 'responsibility', 'unknown']]);
  const label = (key: string, label: string, over: object = {}) => obs(j, 'Wir erwarten Sorgfalt', { skillKey: key, skillLabel: label, kind: 'responsibility', ...over });
  it('reports a conflict between two families instead of silently picking the first', () => {
    const a = fam([j], [label('onboarding-training', '온보딩·교육')], { name: 'A' });
    const b = fam([j], [label('process-improvement', '프로세스 개선')], { name: 'B' });
    const s = st([training], [j], { marketFamilies: [a, b] });
    expect(lineTarget(j, 'Wir erwarten Sorgfalt', s)).toEqual({ status: 'conflict' });
    const r = buildConnections(s);
    expect(r.skipped).toContainEqual({ jobId: j.id, quote: 'Wir erwarten Sorgfalt', reason: 'conflict' });
    expect(r.connections).toEqual([]);
    // Naming one family is explicit context and resolves it for that family only.
    expect(lineTarget(j, 'Wir erwarten Sorgfalt', s, a.id)).toMatchObject({ status: 'skill', key: 'onboarding-training', by: 'owner' });
    expect(lineTarget(j, 'Wir erwarten Sorgfalt', s, b.id)).toMatchObject({ status: 'skill', key: 'process-improvement' });
  });
  it('agrees when two families give the same reading', () => {
    const a = fam([j], [label('onboarding-training', '온보딩·교육')], { name: 'A' });
    const b = fam([j], [label('onboarding-training', '온보딩·교육')], { name: 'B' });
    expect(lineTarget(j, 'Wir erwarten Sorgfalt', st([training], [j], { marketFamilies: [a, b] }))).toMatchObject({ status: 'skill', by: 'owner' });
  });
  it('does not use a stale or ignored label, and never falls back to the rule reading', () => {
    const j2 = job('L2', [['Onboarding of new hires', 'responsibility', 'unknown']]);
    const stale = st([training], [j2], { marketFamilies: [fam([j2], [obs(j2, 'Onboarding of new hires', { stale: true, skillKey: 'communication', skillLabel: '소통' })])] });
    expect(lineTarget(j2, 'Onboarding of new hires', stale)).toEqual({ status: 'stale_label' });
    const ignored = st([training], [j2], { marketFamilies: [fam([j2], [obs(j2, 'Onboarding of new hires', { ignored: true, skillKey: null, skillLabel: null, category: 'unclear' })])] });
    expect(lineTarget(j2, 'Onboarding of new hires', ignored)).toEqual({ status: 'ignored' });
    // A rule hypothesis is labelled as such.
    const none = st([training], [j2]);
    expect(only(none, 'Onboarding of new hires').skillSource).toBe('rule');
  });
  it('turns a stored connection stale when its owner label changes underneath it', () => {
    const f = fam([j], [label('onboarding-training', '온보딩·교육')]);
    const s = st([training], [j], { marketFamilies: [f] });
    const c = only(s, 'Wir erwarten Sorgfalt');
    expect(c.skillSource).toBe('owner');
    expect(code(c, s)).toBe('ok');
    const relabelled = st([training], [j], { marketFamilies: [{ ...f, observations: [label('process-improvement', '프로세스 개선')] as never }] });
    expect(isStale(c, relabelled)).toBe(true);
    const dropped = st([training], [j], { marketFamilies: [{ ...f, observations: [] }] });
    expect(code(c, dropped)).toBe('UNLINKED_SKILL');
  });
});

describe('family targets', () => {
  const jobs = [1, 2, 3, 4, 5].map((n) =>
    job('F' + n, [['Excel is required', 'mandatory', n === 1 ? 'unknown' : 'met']], { url: `https://jobs.example.org/f/${n}` }),
  );
  const family = fam(jobs, jobs.map((j) => obs(j, 'Excel is required')));
  const s = st([excel, excel2], jobs, { marketFamilies: [family] });
  const proposals = buildFamilyConnections(s);
  const c = proposals.find((x) => x.skillKey === 'excel')!;
  it('builds a family proposal from trusted observations and counts each distinct job once', () => {
    expect(c.target.kind).toBe('family');
    expect(c.target.kind === 'family' && c.target.observations).toHaveLength(5);
    expect(code(c, s)).toBe('ok');
  });
  it('does not turn direct while any mandatory line is not met: the unmet line decides', () => {
    expect(c.relation).toBe('transferable');
    const forged = { ...c, relation: 'direct', strength: 'moderate' };
    expect(code(forged, s)).toBe('MANDATORY_NOT_MET');
  });
  it('goes direct only when every mandatory line is marked met', () => {
    const allMet = jobs.map((j) => ({ ...j, reviews: j.reviews.map((r) => ({ ...r, status: 'met' as const, evidenceIds: [EXCEL_ID] })) }));
    const sm = st([excel, excel2], allMet, { marketFamilies: [fam(allMet, allMet.map((j) => obs(j, 'Excel is required')))] });
    const d = buildFamilyConnections(sm).find((x) => x.skillKey === 'excel')!;
    expect(d).toMatchObject({ relation: 'direct', strength: 'strong' });
    expect(code(d, sm)).toBe('ok');
  });
  it('conservatively treats a line the owner labelled mandatory as mandatory even if the job says preferred', () => {
    const soft = jobs.map((j) => ({ ...j, requirements: j.requirements.map((r) => ({ ...r, kind: 'preferred' as const })), reviews: j.reviews.map((r) => ({ ...r, status: 'unknown' as const })) }));
    const ss = st([excel, excel2], soft, { marketFamilies: [fam(soft, soft.map((j) => obs(j, 'Excel is required', { kind: 'mandatory' })))] });
    const t = buildFamilyConnections(ss).find((x) => x.skillKey === 'excel')!;
    expect(t.relation).toBe('transferable');
    expect(code({ ...t, relation: 'direct', strength: 'moderate' }, ss)).toBe('MANDATORY_NOT_MET');
  });
  it('rejects duplicate target refs, altered quotes and a role family that disagrees with the target', () => {
    const t = c.target.kind === 'family' ? c.target : undefined;
    expect(code({ ...c, target: { ...t!, observations: [...t!.observations, t!.observations[0]!] } }, s)).toBe('DUPLICATE_TARGET');
    expect(code({ ...c, target: { ...t!, observations: [{ ...t!.observations[0]!, quote: 'Excel is NOT required' }, ...t!.observations.slice(1)] } }, s)).toBe('QUOTE_NOT_STORED');
    expect(code({ ...c, roleFamilyId: uuid() }, s)).toBe('FAMILY_MISMATCH');
    expect(code({ ...c, roleFamilyId: null }, s)).toBe('FAMILY_MISMATCH');
  });
  it('rejects a one-job family target: a pattern needs at least two distinct jobs', () => {
    const t = c.target.kind === 'family' ? c.target : undefined;
    expect(code({ ...c, target: { ...t!, observations: [t!.observations[0]!] } }, s)).toBe('SAMPLE_TOO_SMALL');
  });
  it('turns stale when a SECONDARY job, a label, the family membership or a fact changes', () => {
    const secondary = jobs.map((j, i) => (i === 3 ? { ...j, reviewRevision: REV + 1, profileKey: PK } : j));
    expect(isStale(c, st([excel, excel2], secondary, { marketFamilies: [family] }))).toBe(true);
    const members = { ...family, sampleJobIds: jobs.slice(0, 4).map((j) => j.id) };
    expect(isStale(c, st([excel, excel2], jobs, { marketFamilies: [members] }))).toBe(true);
    const relabel = { ...family, observations: family.observations.map((o, i) => (i === 2 ? { ...o, kind: 'preferred' as const } : o)) };
    expect(code(c, st([excel, excel2], jobs, { marketFamilies: [relabel] }))).toBe('STALE_BASIS');
    expect(code(c, st([excel], jobs, { marketFamilies: [family] }))).toBe('FOREIGN_FACT');
    expect(code(c, st([{ ...excel, text: 'Built Excel sheets for rotas and more.' }, excel2], jobs, { marketFamilies: [family] }))).toBe('INVALID_CHAIN');
  });
  it('lists family proposals next to job proposals and never builds one below five identifiable jobs', () => {
    expect(allProposals(s).filter((x) => x.target.kind === 'family').length).toBeGreaterThan(0);
    const small = fam(jobs.slice(0, 4), jobs.slice(0, 4).map((j) => obs(j, 'Excel is required')));
    expect(buildFamilyConnections(st([excel, excel2], jobs, { marketFamilies: [small] }))).toEqual([]);
  });
});

describe('family targets and the deduplicated sample (issue #43 handoff audit)', () => {
  // One vacancy posted twice: the newest review wins, so only one copy may count and be cited.
  const mk = (n: number, over: Partial<Job> = {}) =>
    job('D' + n, [['Excel is required', 'mandatory', 'unknown']], { url: `https://jobs.example.org/d/${n}`, ...over });
  const base = [1, 2, 3, 4, 5].map((n) => mk(n, { collected: '2026-12-02T10:00:00.000Z' }));
  const twin = mk(6, { url: base[4]!.url, collected: '2026-12-01T10:00:00.000Z' });
  const jobs = [...base, twin];
  const family = fam(jobs, jobs.map((j) => obs(j, 'Excel is required')));
  const s = st([excel, excel2], jobs, { marketFamilies: [family] });
  const c = buildFamilyConnections(s).find((x) => x.skillKey === 'excel')!;
  it('cites only the winning copy of a repeated vacancy', () => {
    const cited = c.target.kind === 'family' ? c.target.observations.map((o) => o.jobId) : [];
    expect(cited).toHaveLength(5);
    expect(cited).toContain(base[4]!.id);
    expect(cited).not.toContain(twin.id);
    expect(code(c, s)).toBe('ok');
  });
  it('becomes stale when a newer copy takes over, instead of citing a duplicate as a distinct job', () => {
    const newer = jobs.map((j) => (j.id === twin.id ? { ...j, collected: '2026-12-03T10:00:00.000Z' } : j));
    const next = st([excel, excel2], newer, { marketFamilies: [family] });
    expect(code(c, next)).toBe('FAMILY_MISMATCH');
    expect(isStale(c, next)).toBe(true);
  });
  it('rejects a forged target that names the losing copy', () => {
    const t = c.target.kind === 'family' ? c.target : undefined;
    const forged = {
      ...c,
      target: { ...t!, observations: t!.observations.map((o) => (o.jobId === base[4]!.id ? { ...o, jobId: twin.id } : o)) },
    };
    expect(code(forged, s)).not.toBe('ok');
  });
});

describe('basis pins and evidence', () => {
  const j = job('P', [['Excel is a plus', 'preferred', 'unknown']]);
  const s = st([excel], [j]);
  const c = only(s, 'Excel is a plus');
  it('goes stale when the rule version, a fact fingerprint or the profile changes', () => {
    expect(code({ ...c, basis: { ...c.basis, ruleVersion: 'connection-rules-1' } }, s)).toBe('STALE_BASIS');
    expect(code({ ...c, evidence: [{ ...c.evidence[0]!, fingerprint: 'old' }] }, s)).toBe('INVALID_CHAIN');
    expect(code(c, { ...s, profileKey: 'other' })).toBe('STALE_BASIS');
  });
  it('rejects a removed fact and an owner confirmed fact that was demoted', () => {
    expect(code(c, st([], [j]))).toBe('FOREIGN_FACT');
    expect(code(c, st([{ ...excel, mode: 'explore' }], [j]))).toBe('UNCONFIRMED_FACT');
  });
  it('rejects altered quotes and a foreign job', () => {
    expect(code({ ...c, target: { kind: 'job', jobId: j.id, quote: 'Excel is optional' } }, s)).toBe('QUOTE_NOT_STORED');
    expect(code({ ...c, target: { kind: 'job', jobId: uuid(), quote: 'Excel is a plus' } }, s)).toBe('UNKNOWN_TARGET');
  });
});
