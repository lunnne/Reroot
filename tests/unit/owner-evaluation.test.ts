import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  evaluationEntry,
  evaluationFile,
  renderReport,
  type EvaluationEntry,
  type EvaluationFile,
} from '../../src/shared/evaluation';

// SYNTHETIC labels only: these test the arithmetic, not any real listing or result.
const blank = (id: string): EvaluationEntry => ({
  id,
  source: 'synthetic',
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
const file = (entries: EvaluationEntry[]): EvaluationFile => ({
  version: 1,
  reviewer: 'synthetic',
  selectionMethod: 'synthetic',
  entries,
});
const entry = (id: string, patch: Partial<EvaluationEntry>) => ({
  ...blank(id),
  ...patch,
});

describe('owner evaluation metrics', () => {
  it('handles an empty sample without dividing by zero or claiming safety', () => {
    const r = evaluate(file([]));
    expect(r.sampleSize).toBe(0);
    expect(r.shortlistUseful).toMatchObject({ denominator: 0, value: null });
    expect(r.coverage.value).toBeNull();
    expect(r.precisionAt5).toMatchObject({
      numerator: 0,
      denominator: 5,
      returned: 0,
    });
    expect(r.warnings).toContain('입력된 공고가 없습니다.');
    const text = renderReport(r);
    expect(text).toContain('측정한 데이터가 없어 판단할 수 없습니다.');
    expect(text).not.toMatch(/NaN|Infinity|%/);
  });

  it('treats unlabelled entries as missing, never as zero or correct', () => {
    const r = evaluate(file([blank('a'), blank('b'), blank('c')]));
    expect(r.evidenceTraceable).toMatchObject({
      denominator: 0,
      missing: 3,
      value: null,
    });
    expect(r.hardConstraintErrors).toMatchObject({
      total: 0,
      labelled: 0,
      missing: 3,
    });
    expect(r.statusAgreement).toMatchObject({ compared: 0, missing: 3 });
    expect(r.blockers).toEqual([]);
    expect(renderReport(r)).toContain('판단하지 않았고');
  });

  it('reports zero shortlisted results as unmeasurable and warns', () => {
    const r = evaluate(
      file([
        entry('a', { relevance: 2, shortlisted: false }),
        entry('b', { relevance: 0, shortlisted: false }),
      ]),
    );
    expect(r.shortlisted).toBe(0);
    expect(r.shortlistUseful.value).toBeNull();
    // A useful listing that was not shown is a miss, not a hidden success.
    expect(r.missedUseful).toMatchObject({
      numerator: 1,
      denominator: 1,
      value: 1,
    });
    expect(r.coverage).toMatchObject({
      numerator: 0,
      denominator: 1,
      value: 0,
    });
    expect(r.warnings.join(' ')).toContain('정밀도를 계산할 수 없습니다');
  });

  it('computes shortlist precision with denominators and the fewer-than-five warning', () => {
    const r = evaluate(
      file([
        entry('a', { shortlisted: true, rank: 2, relevance: 2 }),
        entry('b', {
          shortlisted: true,
          rank: 1,
          relevance: 0,
          falsePositive: true,
        }),
        entry('c', { shortlisted: true, rank: 3, relevance: null }),
        entry('d', { shortlisted: false, relevance: 2 }),
      ]),
    );
    expect(r.shortlisted).toBe(3);
    expect(r.shortlistUseful).toMatchObject({
      numerator: 1,
      denominator: 2,
      missingRelevance: 1,
    });
    expect(r.precisionAt5).toMatchObject({
      numerator: 1,
      denominator: 5,
      returned: 3,
      missingRelevance: 1,
    });
    expect(r.coverage).toMatchObject({ numerator: 1, denominator: 2 });
    expect(r.falsePositives).toMatchObject({
      numerator: 1,
      denominator: 1,
      missing: 2,
    });
    expect(r.warnings.join(' ')).toContain('5건 미만');
    expect(r.blockers.join(' ')).toContain('오탐 1건');
  });

  it('uses only the first five shown slots for precision at five', () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      entry(`s${i}`, {
        shortlisted: true,
        rank: i + 1,
        relevance: i === 5 ? 2 : 0,
      }),
    );
    const r = evaluate(file(six));
    expect(r.precisionAt5).toMatchObject({ numerator: 0, returned: 5 });
    expect(r.shortlistUseful).toMatchObject({ numerator: 1, denominator: 6 });
  });

  it('separates too optimistic from too cautious and maps stale or unreviewed to needs-check', () => {
    const r = evaluate(
      file([
        entry('a', { expectedStatus: 'blocked', appStatus: 'worth_reviewing' }),
        entry('b', {
          expectedStatus: 'worth_reviewing',
          appStatus: 'needs_check',
        }),
        entry('c', { expectedStatus: 'needs_check', appStatus: 'stale' }),
        entry('d', { expectedStatus: 'needs_check', appStatus: null }),
      ]),
    );
    expect(r.statusAgreement).toEqual({
      compared: 3,
      same: 1,
      tooOptimistic: 1,
      tooCautious: 1,
      missing: 1,
    });
  });

  it('flags hard errors, unsupported claims, untraceable evidence and missed stale reviews', () => {
    const r = evaluate(
      file([
        entry('a', {
          hardConstraintErrors: 1,
          unsupportedClaims: 2,
          evidenceTraceable: false,
          staleFlaggedCorrectly: false,
        }),
        entry('b', {
          hardConstraintErrors: 0,
          unsupportedClaims: 0,
          evidenceTraceable: true,
        }),
        entry('c', { sourcePermission: 'unknown' }),
      ]),
    );
    expect(r.hardConstraintErrors).toMatchObject({
      total: 1,
      labelled: 2,
      missing: 1,
    });
    expect(r.unsupportedClaims.total).toBe(2);
    expect(r.evidenceTraceable).toMatchObject({ numerator: 1, denominator: 2 });
    expect(r.blockers).toHaveLength(4);
    expect(r.warnings.join(' ')).toContain('보관 허가가 불확실');
    expect(r.warnings.join(' ')).toContain('표본 3건');
  });

  it('warns when the sample exceeds the preliminary range', () => {
    const r = evaluate(
      file(Array.from({ length: 11 }, (_, i) => blank(`e${i}`))),
    );
    expect(r.warnings.join(' ')).toContain('10건을 넘습니다');
  });

  it('rejects malformed or unexpected input instead of guessing', () => {
    expect(
      evaluationEntry.safeParse({ ...blank('a'), relevance: 3 }).success,
    ).toBe(false);
    expect(evaluationEntry.safeParse({ ...blank('a'), extra: 1 }).success).toBe(
      false,
    );
    expect(
      evaluationEntry.safeParse({ ...blank('a'), unsupportedClaims: -1 })
        .success,
    ).toBe(false);
    expect(
      evaluationFile.safeParse({
        version: 2,
        reviewer: '',
        selectionMethod: '',
        entries: [],
      }).success,
    ).toBe(false);
  });

  it('never presents a probability or a savings claim', () => {
    const text = renderReport(
      evaluate(
        file([entry('a', { shortlisted: true, rank: 1, relevance: 2 })]),
      ),
    );
    expect(text).toContain('채용 확률이나 일반적인 성능이 아닙니다');
    expect(text).not.toMatch(/절감|시간 단축|확률은/);
  });

  it('ships an empty template so no real or invented labels are committed', () => {
    const template = JSON.parse(
      readFileSync('docs/templates/owner-evaluation.template.json', 'utf8'),
    ) as unknown;
    expect(evaluationFile.parse(template).entries).toEqual([]);
  });

  it('keeps private evaluation inputs out of Git', () => {
    expect(readFileSync('.gitignore', 'utf8').split(/\r?\n/)).toContain(
      'private/',
    );
  });
});

describe('owner-eval command', () => {
  const run = (arg: string) =>
    spawnSync(process.execPath, ['scripts/owner-eval.mjs', arg], {
      encoding: 'utf8',
    });
  it('refuses label files in tracked locations', () => {
    const outside = 'tests/unit/owner-eval-should-not-exist.json';
    writeFileSync(outside, JSON.stringify(file([])));
    try {
      const result = run(outside);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('private/');
    } finally {
      rmSync(outside, { force: true });
    }
  });
  it('reads a private file, reports paths only for invalid content and never echoes values', () => {
    mkdirSync('private/evaluation', { recursive: true });
    const good = 'private/evaluation/test-good.json';
    const bad = 'private/evaluation/test-bad.json';
    writeFileSync(
      good,
      JSON.stringify(
        file([entry('a', { shortlisted: true, rank: 1, relevance: 2 })]),
      ),
    );
    writeFileSync(
      bad,
      JSON.stringify(
        file([entry('PRIVATE-SECRET-VALUE', { relevance: 5 as never })]),
      ),
    );
    try {
      const ok = run(good);
      expect(ok.status).toBe(0);
      expect(ok.stdout).toContain('표본 1건');
      const invalid = run(bad);
      expect(invalid.status).toBe(2);
      expect(invalid.stderr).toContain('entries.0.relevance');
      expect(invalid.stderr + invalid.stdout).not.toContain(
        'PRIVATE-SECRET-VALUE',
      );
    } finally {
      rmSync(good, { force: true });
      rmSync(bad, { force: true });
    }
  });
  it('explains how to start when the label file is missing', () => {
    const result = run('private/evaluation/does-not-exist.json');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('owner-evaluation.template.json');
  });
});
