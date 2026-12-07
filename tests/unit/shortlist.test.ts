import { describe, expect, it } from 'vitest';
import { recommendation } from '../../src/shared/analysis';
import { assess, buildShortlist } from '../../src/shared/assessment';
import type { Job } from '../../src/shared/journal';
import { CASES, FACTS, PROFILE_KEY, buildCase } from '../eval/synthetic-cases';

const facts = Object.values(FACTS).filter((f) => f.mode === 'fact');
const base = buildCase(
  CASES.find((c) => c.id === 'preferred-gaps-only')!,
  0,
).job;
const clone = (n: number, patch: Partial<Job> = {}): Job => ({
  ...base,
  id: `00000000-0000-4000-8000-${String(5000 + n).padStart(12, '0')}`,
  title: `Synthetic clone ${n}`,
  ...patch,
});

describe('shortlist', () => {
  it('shows at most five, does not pad, and reports overflow', () => {
    const jobs = Array.from({ length: 7 }, (_, i) => clone(i));
    const list = buildShortlist(jobs, facts, PROFILE_KEY);
    expect(list.shortlist).toHaveLength(5);
    expect(list.overflow).toBe(2);
    const two = buildShortlist(jobs.slice(0, 2), facts, PROFILE_KEY);
    expect(two.shortlist).toHaveLength(2);
    expect(buildShortlist([], facts, PROFILE_KEY).shortlist).toEqual([]);
  });
  it('excludes dismissed jobs entirely and counts them', () => {
    const jobs = [clone(1), clone(2, { disposition: 'dismissed' })];
    const list = buildShortlist(jobs, facts, PROFILE_KEY);
    expect(list.shortlist.map((e) => e.job.title)).toEqual([
      'Synthetic clone 1',
    ]);
    expect([...list.needsCheck, ...list.blocked]).toEqual([]);
    expect(list.dismissed).toBe(1);
  });
  it('orders deterministically with documented tie-breaks, independent of input order', () => {
    const fewer = clone(1, { collected: '2026-12-05T00:00:00.000Z' });
    const newer = clone(2, { collected: '2026-12-06T00:00:00.000Z' });
    const saved = clone(3, {
      disposition: 'saved',
      collected: '2026-12-01T00:00:00.000Z',
    });
    const moreMet = clone(4, {
      collected: '2026-12-01T00:00:00.000Z',
      reviews: base.reviews.map((r) =>
        r.quote.includes('SAP')
          ? { ...r, status: 'met' as const, evidenceIds: [FACTS.sql.id] }
          : r,
      ),
    });
    const input = [fewer, newer, saved, moreMet];
    const order = (jobs: Job[]) =>
      buildShortlist(jobs, facts, PROFILE_KEY).shortlist.map(
        (e) => e.job.title,
      );
    // more preferred met, then fewer preferred gaps, then saved, then newer
    expect(order(input)).toEqual([
      'Synthetic clone 4',
      'Synthetic clone 3',
      'Synthetic clone 2',
      'Synthetic clone 1',
    ]);
    expect(order([...input].reverse())).toEqual(order(input));
  });
  it('does not shortlist jobs after the profile changed or evidence was removed', () => {
    expect(
      buildShortlist([clone(1)], facts, 'another-profile').shortlist,
    ).toEqual([]);
    const without = facts.filter((f) => f.id !== FACTS.coord.id);
    const list = buildShortlist([clone(1)], without, PROFILE_KEY);
    expect(list.shortlist).toEqual([]);
    expect(list.needsCheck[0]?.assessment.mandatory[0]?.unsupported).toBe(true);
  });
  it('ignores facts that are not confirmed (mode other than fact) as evidence', () => {
    const asExplore = facts.map((f) =>
      f.id === FACTS.coord.id ? { ...f, mode: 'explore' as const } : f,
    );
    expect(
      buildShortlist([clone(1)], asExplore, PROFILE_KEY).shortlist,
    ).toEqual([]);
  });
  it('gives one concrete next action with source and evidence references', () => {
    const [entry] = buildShortlist(
      [clone(1, { url: 'https://example.org/job' })],
      facts,
      PROFILE_KEY,
    ).shortlist;
    expect(entry?.nextAction).toContain('원문 링크');
    expect(entry?.nextAction).toContain(FACTS.coord.text.slice(0, 20));
    expect(entry?.assessment.mandatory[0]?.evidence[0]?.id).toBe(
      FACTS.coord.id,
    );
    expect(entry?.assessment.sourceStatus).toBe('unverified');
  });
  it('keeps a mandatory condition that was never decided from being assumed met', () => {
    const withCondition = [...facts, FACTS.remote];
    const a = assess(clone(1), withCondition, PROFILE_KEY);
    expect(a.status).toBe('needs_check');
    expect(a.conditions[0]?.status).toBe('unknown');
  });
});

describe('recommendation text stays compatible', () => {
  const text = (id: string) => {
    const c = CASES.find((x) => x.id === id)!;
    const { job, facts: f } = buildCase(c, 0);
    return recommendation(job, f, PROFILE_KEY);
  };
  it('maps statuses to the earlier Korean wording', () => {
    expect(text('stale-profile')).toBe('경력 변경 후 재검토 필요');
    expect(text('schedule-condition-conflict')).toBe('필수 근무 조건 불일치');
    expect(text('missing-german-level')).toBe(
      '향후 준비 대상 · 필수 요건 차이',
    );
    expect(text('required-credential-unknown')).toBe('확인 필요');
    expect(text('transferable-skill')).toContain('도전 기회');
  });
  it('never says verified or ready for an unverified manual snapshot', () => {
    for (const c of CASES) {
      const { job, facts: f } = buildCase(c, 0);
      expect(recommendation(job, f, PROFILE_KEY)).not.toMatch(
        /Ready|확정|합격|확률/,
      );
    }
  });
});
