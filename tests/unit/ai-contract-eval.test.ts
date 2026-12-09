import { describe, expect, it } from 'vitest';
import { readOutput, validateResult, ServiceIssue } from '../../src/worker/ai';
import {
  evaluate,
  type EvaluationEntry,
  type EvaluationFile,
} from '../../src/shared/evaluation';
import {
  FIXTURES,
  cvText,
  state,
  syntheticJob,
  type Fixture,
} from '../eval/ai-contract';

// Reproducible SYNTHETIC contract evaluation with mocked transport. Run it with
// `npm run eval:ai-contract`. It reports contract outcomes with denominators. It is not a
// measure of live model quality, accuracy or cost.
function outcome(f: Fixture): string {
  try {
    const parsed = readOutput(f.response);
    const task = f.task === 'envelope' ? 'interview' : f.task;
    const request =
      task === 'cv'
        ? ({ task: 'cv', text: cvText } as const)
        : task === 'match'
          ? ({ task: 'match', id: syntheticJob.id } as const)
          : ({ task } as const);
    validateResult(request, parsed, state, syntheticJob);
    return 'accept';
  } catch (e) {
    if (e instanceof ServiceIssue) return e.code;
    throw e;
  }
}

describe('synthetic AI contract evaluation (mocked transport)', () => {
  const results = FIXTURES.map((f) => ({ f, got: outcome(f) }));

  it.each(results.map((r) => [r.f.id, r] as const))('%s', (_id, r) => {
    expect(r.got, r.f.note).toBe(r.f.expect);
  });

  it('accepts only checkable answers and never an unsupported one', () => {
    const accepted = results.filter((r) => r.got === 'accept');
    const shouldReject = results.filter((r) => r.f.expect !== 'accept');
    const wronglyAccepted = shouldReject.filter((r) => r.got === 'accept');
    const wronglyRejected = results.filter(
      (r) => r.f.expect === 'accept' && r.got !== 'accept',
    );
    const byTask = Object.fromEntries(
      ['cv', 'interview', 'insights', 'match', 'envelope'].map((task) => {
        const own = results.filter((r) => r.f.task === task);
        return [
          task,
          `${own.filter((r) => r.got === r.f.expect).length}/${own.length}`,
        ];
      }),
    );
    // Recorded in docs/TEST_REPORT.md.
    console.log(
      `AI contract (synthetic, mocked): ${results.filter((r) => r.got === r.f.expect).length}/${results.length} as expected; accepted ${accepted.length}; rejected ${results.length - accepted.length}; unsupported accepted ${wronglyAccepted.length}/${shouldReject.length}; valid rejected ${wronglyRejected.length}/${results.length - shouldReject.length}; by task ${JSON.stringify(byTask)}`,
    );
    expect(results).toHaveLength(24);
    expect(accepted).toHaveLength(6);
    expect(wronglyAccepted).toHaveLength(0);
    expect(wronglyRejected).toHaveLength(0);
    expect(Object.values(byTask)).toEqual(['6/6', '3/3', '6/6', '6/6', '3/3']);
  });

  it('feeds the owner-label metrics with explicit denominators', () => {
    const blank = (id: string): EvaluationEntry => ({
      id,
      source: 'synthetic contract fixture',
      checkedOn: null,
      sourcePermission: 'own_snapshot',
      relevance: null,
      expectedStatus: null,
      appStatus: null,
      shortlisted: null,
      rank: null,
      falsePositive: null,
      missedTransferableSkill: null,
      unsupportedClaims: null,
      hardConstraintErrors: null,
      evidenceTraceable: null,
      growthActionable: null,
      draftAccurate: null,
      staleFlaggedCorrectly: null,
    });
    const file: EvaluationFile = {
      version: 1,
      reviewer: 'synthetic',
      selectionMethod: 'synthetic contract fixtures',
      entries: results.map(({ f, got }) => ({
        ...blank(f.id),
        // An answer that should have been rejected but was accepted is an unsupported claim.
        unsupportedClaims: f.expect !== 'accept' && got === 'accept' ? 1 : 0,
        // Traceable only where an accepted answer cites evidence that exists in the profile.
        evidenceTraceable:
          got === 'accept' && f.cites
            ? f.cites.every((id) => state.facts.some((x) => x.id === id))
            : null,
      })),
    };
    const m = evaluate(file);
    expect(m.sampleSize).toBe(24);
    expect(m.unsupportedClaims).toMatchObject({
      total: 0,
      labelled: 24,
      missing: 0,
    });
    expect(m.evidenceTraceable).toMatchObject({
      numerator: 3,
      denominator: 3,
      missing: 21,
    });
    expect(m.blockers).toEqual([]);
  });
});
