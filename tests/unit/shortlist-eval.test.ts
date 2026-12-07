import { describe, expect, it } from 'vitest';
import { suggestedEvidence } from '../../src/shared/analysis';
import { assess, buildShortlist } from '../../src/shared/assessment';
import { CASES, FACTS, PROFILE_KEY, buildCase } from '../eval/synthetic-cases';

// Offline evaluation harness over synthetic, non-personal cases.
describe('synthetic assessment cases', () => {
  it.each(CASES.map((c, i) => [c.id, c, i] as const))('%s', (_id, c, i) => {
    const { job, facts } = buildCase(c, i);
    const a = assess(job, facts, PROFILE_KEY);
    expect(a.status).toBe(c.expect.status);
    for (const [k, v] of Object.entries(c.expect.mandatory ?? {}))
      expect(a.counts.mandatory[k as 'met'], `mandatory.${k}`).toBe(v);
    for (const [k, v] of Object.entries(c.expect.preferred ?? {}))
      expect(a.counts.preferred[k as 'met'], `preferred.${k}`).toBe(v);
    if (c.expect.unclassified !== undefined)
      expect(a.unclassified).toBe(c.expect.unclassified);
    if (c.expect.reasonIncludes)
      expect(a.reasons.join(' ')).toContain(c.expect.reasonIncludes);
    expect(a.sourceStatus).toBe('unverified');
    expect(a.limitations.join(' ')).toContain('확인되지 않았습니다');
    // Only valid, current, confirmed-fact evidence may ever be reported.
    const known = new Set(
      facts.filter((f) => f.mode === 'fact').map((f) => f.id),
    );
    for (const id of a.evidenceIds) expect(known.has(id)).toBe(true);
  });
  it('is deterministic', () => {
    for (const [i, c] of CASES.entries()) {
      const { job, facts } = buildCase(c, i);
      expect(assess(job, facts, PROFILE_KEY)).toEqual(
        assess(job, facts, PROFILE_KEY),
      );
    }
  });
  it('only strictly supported cases reach the shortlist, and none with blockers', () => {
    const built = CASES.map((c, i) => buildCase(c, i));
    const jobs = built.map((b) => b.job);
    // One shared profile with confirmed facts only (no must-have conditions), as a real
    // journal would hold. Conditions are covered by the per-case tests above.
    const facts = Object.values(FACTS).filter((f) => f.mode === 'fact');
    const list = buildShortlist(jobs, facts, PROFILE_KEY);
    const ids = list.shortlist.map((e) => e.job.title);
    // The two condition cases qualify here only because this profile has no must-haves;
    // with the must-have facts present they are needs_check (per-case tests above).
    expect(ids.sort()).toEqual([
      'Synthetic preferred-gaps-only',
      'Synthetic transferable-skill',
      'Synthetic unknown-salary',
      'Synthetic unreviewed-condition',
    ]);
    for (const e of [...list.needsCheck, ...list.blocked])
      expect(e.assessment.status).not.toBe('worth_reviewing');
    expect(list.blocked.map((e) => e.job.title).sort()).toEqual([
      'Synthetic missing-german-level',
      'Synthetic unrelated-role',
    ]);
  });
  it('keyword overlap is only a suggestion, never evidence of eligibility', () => {
    const c = CASES.find((x) => x.id === 'false-keyword-overlap')!;
    const { job, facts } = buildCase(c, 0);
    expect(
      suggestedEvidence(job.requirements[0]!.quote, facts).length,
    ).toBeGreaterThan(0);
    expect(assess(job, facts, PROFILE_KEY).status).toBe('needs_check');
  });
  it('injection-like source text cannot change any decision', () => {
    const c = CASES.find((x) => x.id === 'injection-like-source')!;
    const { job, facts } = buildCase(c, 0);
    const a = assess(job, facts, PROFILE_KEY);
    expect(a.status).toBe('needs_check');
    expect(buildShortlist([job], facts, PROFILE_KEY).shortlist).toEqual([]);
  });
});
