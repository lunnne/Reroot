import { describe, expect, it } from 'vitest';
import {
  analyzeGrowth,
  suggestLearning,
  suggestSkill,
} from '../../src/shared/growth';
import type { Fact, Job } from '../../src/shared/journal';

const evidence: Fact = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'project',
  mode: 'fact',
  source: 'manual',
  quote: '',
  text: 'Synthetic practice project.',
};
const job = (
  number: number,
  rows: Array<
    [
      string,
      Job['requirements'][number]['kind'],
      Job['reviews'][number]['status'],
    ]
  > = [['SQL required.', 'mandatory', 'gap']],
): Job => ({
  id: `00000000-0000-4000-8000-${(number + 100).toString().padStart(12, '0')}`,
  title: 'Identical synthetic role',
  company: 'Synthetic example',
  url: `https://example.org/jobs/${number}`,
  description: rows.map(([quote]) => quote).join('\n'),
  collected: `2026-11-${number.toString().padStart(2, '0')}T12:00:00.000Z`,
  disposition: 'open',
  feedback: '',
  profileKey: 'current-profile',
  reviewRevision: number + 5,
  constraints: [],
  requirements: rows.map(([quote, kind]) => ({ quote, kind })),
  reviews: rows.map(([quote, kind, status]) => ({
    quote,
    kind,
    status,
    evidenceIds: status === 'met' || status === 'partial' ? [evidence.id] : [],
  })),
});

function state(jobs: Job[]): Parameters<typeof analyzeGrowth>[0] {
  return {
    jobs,
    facts: [evidence],
    profileKey: 'current-profile',
    profileRevision: 5,
    growthScope: jobs.map(({ id }) => ({
      jobId: id,
      selected: true,
      labels: [],
    })),
  };
}

describe('growth navigation', () => {
  it('counts exact vacancy identities and skill occurrences once, preserving case, paths and source quotes', () => {
    const first = job(1, [
      ['SQL joins required', 'mandatory', 'gap'],
      ['PostgreSQL basics required', 'mandatory', 'gap'],
      ['SQL reporting preferred', 'preferred', 'partial'],
      ['MySQL preferred', 'preferred', 'met'],
      ['SQL batching preferred', 'preferred', 'unknown'],
    ]);
    const duplicate = {
      ...job(2),
      url: first.url + '?utm_source=x#details',
      reviewRevision: 5,
    };
    const separate = {
      ...job(3),
      url: 'https://example.org/jobs/1?ref=different',
    };
    const analysis = analyzeGrowth(state([first, duplicate, separate]));
    expect(analysis.denominator).toBe(2);
    expect(
      analysis.entries.find(({ job }) => job.id === duplicate.id)?.status,
    ).toBe('duplicate');
    expect(analysis.dates).toEqual({
      first: first.collected,
      last: separate.collected,
    });
    expect(analysis.skills[0]).toMatchObject({
      skill: 'sql',
      supporting: 2,
      mandatory: 2,
      preferred: 1,
      gap: 2,
      partial: 1,
      supported: 1,
      unknown: 1,
    });
    expect(analysis.skills[0]?.sources.map((r) => r.quote)).toContain(
      'PostgreSQL basics required',
    );
    expect(
      analysis.skills[0]?.sources.find((r) => r.review === 'partial')?.evidence,
    ).toEqual([evidence]);
  });

  it('uses frequency only from five reviewed distinct vacancies and uses interest for preliminary examples', () => {
    const german = job(1, [['Deutsch required', 'mandatory', 'gap']]);
    const jobs = [german, job(2), job(3), job(4), job(5)];
    const priorities = new Set(['german'] as const);
    const four = analyzeGrowth(state(jobs.slice(0, 4)));
    const five = analyzeGrowth(state(jobs));
    expect(four).toMatchObject({ denominator: 4, frequency: false });
    expect(five).toMatchObject({ denominator: 5, frequency: true });
    expect(suggestLearning(four, priorities, []).map((r) => r.skill)).toEqual([
      'german',
      'sql',
    ]);
    expect(suggestLearning(five, priorities, []).map((r) => r.skill)).toEqual([
      'sql',
      'german',
    ]);
  });

  it('excludes missing, stale, dismissed and unselected reviews, with URL-less records kept as examples', () => {
    const current = job(1);
    const stale = { ...job(2), reviewRevision: 4 };
    const missing = { ...job(3), profileKey: '', reviews: [] };
    const dismissed = { ...job(4), disposition: 'dismissed' as const };
    const unselected = job(5);
    const withoutUrl = { ...job(6), url: '' };
    const input = state([
      current,
      stale,
      missing,
      dismissed,
      unselected,
      withoutUrl,
    ]);
    input.growthScope.find((item) => item.jobId === unselected.id)!.selected =
      false;
    const analysis = analyzeGrowth(input);
    expect(analysis.denominator).toBe(1);
    expect(analysis.entries.map(({ status }) => status).sort()).toEqual([
      'dismissed',
      'example',
      'included',
      'missing',
      'stale',
    ]);
    expect(analysis.skills[0]).toMatchObject({ supporting: 1, gap: 1 });
    expect(
      analysis.skills[0]?.sources.some(
        (r) => r.jobId === withoutUrl.id && !r.quantitative,
      ),
    ).toBe(true);
  });

  it('requires an owner label for ambiguous phrases and keeps eligibility, unknowns and evidence-only matches out of suggestions', () => {
    const compound = 'Deutsch und English required.';
    const current = job(1, [
      [compound, 'mandatory', 'gap'],
      ['SQL certificate required.', 'mandatory', 'gap'],
      ['Visa and Python experience required.', 'mandatory', 'gap'],
      ['Excel preferred.', 'preferred', 'unknown'],
      ['PostgreSQL preferred.', 'preferred', 'met'],
      ['English shift work required.', 'mandatory', 'gap'],
      ['Python for internal tools.', 'unclear', 'unknown'],
    ]);
    const input = state([current]);
    expect(suggestSkill(compound)).toBe('ambiguous');
    expect(suggestSkill('English or French required.')).toBe('ambiguous');
    const before = analyzeGrowth(input);
    expect(before.verification).toHaveLength(5);
    expect(before.skills.find((row) => row.skill === 'excel')?.unknown).toBe(1);
    expect(suggestLearning(before, new Set(), [])).toEqual([]);
    input.growthScope[0]!.labels.push({ quote: compound, label: 'english' });
    const suggestions = suggestLearning(analyzeGrowth(input), new Set(), []);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      skill: 'english',
      source: { quote: compound, jobId: current.id },
      minutes: 25,
    });
    expect(suggestions[0]?.deliverable).toContain('영문 메모');
  });
});
