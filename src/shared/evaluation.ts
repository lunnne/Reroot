import { z } from 'zod';

/**
 * Owner-labelled evaluation metrics (docs/OWNER_EVALUATION.md). Everything here is
 * deterministic and offline. A metric is a count over a stated denominator; it is never
 * a probability of being hired, and unlabelled entries are reported as missing instead
 * of being treated as zero or as correct.
 */
const status = z.enum([
  'blocked',
  'needs_check',
  'worth_reviewing',
  'stale',
  'not_reviewed',
]);
const flag = z.boolean().nullable();
const count = z.int().min(0).max(1000).nullable();
export const evaluationEntry = z.strictObject({
  id: z.string().trim().min(1).max(40),
  /** Where the listing came from (a name, not a copy of the text). */
  source: z.string().trim().max(200),
  checkedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  /** Whether you may keep this snapshot. Unknown stays unknown. */
  sourcePermission: z.enum(['own_snapshot', 'permitted', 'unknown']),
  relevance: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullable(),
  expectedStatus: status.nullable(),
  appStatus: status.nullable(),
  shortlisted: flag,
  /** 1-based position in the shortlist as shown, when shortlisted. */
  rank: z.int().min(1).max(100).nullable(),
  falsePositive: flag,
  missedTransferableSkill: flag,
  unsupportedClaims: count,
  hardConstraintErrors: count,
  evidenceTraceable: flag,
  growthActionable: flag,
  draftAccurate: flag,
  staleFlaggedCorrectly: flag,
});
export type EvaluationEntry = z.infer<typeof evaluationEntry>;
export const evaluationFile = z.strictObject({
  version: z.literal(1),
  reviewer: z.string().trim().max(80),
  selectionMethod: z.string().trim().max(500),
  entries: z.array(evaluationEntry).max(100),
});
export type EvaluationFile = z.infer<typeof evaluationFile>;

export type Ratio = {
  numerator: number;
  denominator: number;
  /** null when the denominator is zero: there is nothing to measure. */
  value: number | null;
};
const ratio = (numerator: number, denominator: number): Ratio => ({
  numerator,
  denominator,
  value: denominator === 0 ? null : numerator / denominator,
});
const level = (s: z.infer<typeof status>) =>
  s === 'blocked' ? 0 : s === 'worth_reviewing' ? 2 : 1;

export function evaluate(file: EvaluationFile) {
  const entries = file.entries;
  const known = <T>(values: (T | null)[]) =>
    values.filter((v): v is T => v !== null);
  const flags = (pick: (e: EvaluationEntry) => boolean | null) => {
    const values = known(entries.map(pick));
    return {
      ...ratio(values.filter(Boolean).length, values.length),
      missing: entries.length - values.length,
    };
  };
  const sum = (pick: (e: EvaluationEntry) => number | null) => {
    const values = known(entries.map(pick));
    return {
      total: values.reduce((a, b) => a + b, 0),
      labelled: values.length,
      missing: entries.length - values.length,
    };
  };

  const shown = entries
    .filter((e) => e.shortlisted === true)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.rank ?? 1e6) - (b.e.rank ?? 1e6) || a.i - b.i)
    .map((x) => x.e);
  const shownLabelled = shown.filter((e) => e.relevance !== null);
  const isUseful = (e: EvaluationEntry) => e.relevance === 2;
  const top5 = shown.slice(0, 5);
  const top5Labelled = top5.filter((e) => e.relevance !== null);

  const pairs = entries.filter(
    (e) => e.expectedStatus !== null && e.appStatus !== null,
  );
  const agreement = {
    compared: pairs.length,
    same: pairs.filter((e) => level(e.expectedStatus!) === level(e.appStatus!))
      .length,
    tooOptimistic: pairs.filter(
      (e) => level(e.appStatus!) > level(e.expectedStatus!),
    ).length,
    tooCautious: pairs.filter(
      (e) => level(e.appStatus!) < level(e.expectedStatus!),
    ).length,
    missing: entries.length - pairs.length,
  };

  const usefulPool = entries.filter(isUseful);
  const usefulWithKnownShortlist = usefulPool.filter(
    (e) => e.shortlisted !== null,
  );
  const fpKnown = known(shown.map((e) => e.falsePositive));
  const falsePositives = {
    ...ratio(fpKnown.filter(Boolean).length, fpKnown.length),
    // Only shortlisted entries can be false positives, so only they can be unlabelled.
    missing: shown.length - fpKnown.length,
  };
  const hard = sum((e) => e.hardConstraintErrors);
  const claims = sum((e) => e.unsupportedClaims);
  const traceable = flags((e) => e.evidenceTraceable);
  const stale = flags((e) => e.staleFlaggedCorrectly);

  const blockers: string[] = [];
  if (hard.total > 0)
    blockers.push(`필수 조건 오류 ${hard.total}건: 후보 목록 확대 사용 보류`);
  if (claims.total > 0)
    blockers.push(`근거 없는 주장 ${claims.total}건: 배포 보류`);
  if (traceable.value !== null && traceable.value < 1)
    blockers.push(
      `근거 추적 불가 ${traceable.denominator - traceable.numerator}건`,
    );
  if (stale.value !== null && stale.value < 1)
    blockers.push('오래된 검토를 표시하지 못한 사례 있음');
  if (falsePositives.numerator > 0)
    blockers.push(
      `후보 목록 오탐 ${falsePositives.numerator}건: 원인을 확인하기 전까지 확대 보류`,
    );

  const warnings: string[] = [];
  if (entries.length === 0) warnings.push('입력된 공고가 없습니다.');
  else if (entries.length < 5)
    warnings.push(`표본 ${entries.length}건: 목표 5-10건보다 적습니다.`);
  else if (entries.length > 10)
    warnings.push('표본이 10건을 넘습니다: 예비 평가 범위를 벗어납니다.');
  if (entries.length > 0 && shown.length === 0)
    warnings.push(
      '후보 목록에 표시된 공고가 없어 정밀도를 계산할 수 없습니다.',
    );
  else if (shown.length > 0 && shown.length < 5)
    warnings.push(`후보 목록 ${shown.length}건만 표시됨: 5건 미만입니다.`);
  if (entries.some((e) => e.sourcePermission === 'unknown'))
    warnings.push('보관 허가가 불확실한 출처가 있습니다.');

  return {
    sampleSize: entries.length,
    shortlisted: shown.length,
    statusAgreement: agreement,
    shortlistUseful: {
      ...ratio(shownLabelled.filter(isUseful).length, shownLabelled.length),
      missingRelevance: shown.length - shownLabelled.length,
    },
    precisionAt5: {
      /** Useful slots over a fixed five slots; fewer than five shown counts as empty slots. */
      ...ratio(top5Labelled.filter(isUseful).length, 5),
      returned: top5.length,
      missingRelevance: top5.length - top5Labelled.length,
    },
    coverage: ratio(
      usefulWithKnownShortlist.filter((e) => e.shortlisted === true).length,
      usefulWithKnownShortlist.length,
    ),
    missedUseful: ratio(
      usefulWithKnownShortlist.filter((e) => e.shortlisted === false).length,
      usefulWithKnownShortlist.length,
    ),
    falsePositives,
    missedTransferableSkills: flags((e) => e.missedTransferableSkill),
    hardConstraintErrors: hard,
    unsupportedClaims: claims,
    evidenceTraceable: traceable,
    growthActionable: flags((e) => e.growthActionable),
    draftAccurate: flags((e) => e.draftAccurate),
    staleFlaggedCorrectly: stale,
    blockers,
    warnings,
  };
}
export type EvaluationResult = ReturnType<typeof evaluate>;

const pct = (r: Ratio) =>
  r.value === null ? '측정 불가 (분모 0)' : `${r.numerator}/${r.denominator}`;
/** Plain Korean report. Counts always carry their denominators. */
export function renderReport(r: EvaluationResult): string {
  const a = r.statusAgreement;
  const lines = [
    '# 소유자 평가 결과 (예비 기준선)',
    '',
    `표본 ${r.sampleSize}건 · 후보 목록 표시 ${r.shortlisted}건`,
    '이 숫자는 직접 라벨링한 작은 표본의 개수이며 채용 확률이나 일반적인 성능이 아닙니다.',
    '',
    `- 상태 일치 ${a.same}/${a.compared} · 지나치게 낙관 ${a.tooOptimistic} · 지나치게 보수적 ${a.tooCautious} · 라벨 없음 ${a.missing}`,
    `- 후보 목록 중 유용(관련도 2): ${pct(r.shortlistUseful)} · 관련도 미입력 ${r.shortlistUseful.missingRelevance}`,
    `- 상위 5칸 중 유용: ${r.precisionAt5.numerator}/5 · 실제 표시 ${r.precisionAt5.returned}건 · 관련도 미입력 ${r.precisionAt5.missingRelevance}`,
    `- 유용한 공고 중 후보에 포함: ${pct(r.coverage)} · 놓친 유용 공고 ${pct(r.missedUseful)}`,
    `- 후보 목록 오탐: ${pct(r.falsePositives)} · 라벨 없음 ${r.falsePositives.missing}`,
    `- 놓친 전이 역량: ${pct(r.missedTransferableSkills)} · 라벨 없음 ${r.missedTransferableSkills.missing}`,
    `- 필수 조건 오류 합계 ${r.hardConstraintErrors.total} (라벨 ${r.hardConstraintErrors.labelled}건, 없음 ${r.hardConstraintErrors.missing}건)`,
    `- 근거 없는 주장 합계 ${r.unsupportedClaims.total} (라벨 ${r.unsupportedClaims.labelled}건, 없음 ${r.unsupportedClaims.missing}건)`,
    `- 근거 추적 가능: ${pct(r.evidenceTraceable)} · 라벨 없음 ${r.evidenceTraceable.missing}`,
    `- 실행 가능한 성장 제안: ${pct(r.growthActionable)} · 라벨 없음 ${r.growthActionable.missing}`,
    `- 초안 정확: ${pct(r.draftAccurate)} · 라벨 없음 ${r.draftAccurate.missing}`,
    `- 오래된 검토를 올바르게 표시: ${pct(r.staleFlaggedCorrectly)} · 라벨 없음 ${r.staleFlaggedCorrectly.missing}`,
    '',
    '## 경고',
    ...(r.warnings.length ? r.warnings.map((w) => `- ${w}`) : ['- 없음']),
    '',
    '## 확대 사용 전 해결할 항목',
    ...(r.blockers.length
      ? r.blockers.map((b) => `- ${b}`)
      : r.sampleSize === 0
        ? ['- 측정한 데이터가 없어 판단할 수 없습니다.']
        : [
            '- 라벨이 있는 항목에서는 없음 · 라벨 없는 항목은 판단하지 않았고 표본이 작아 안전을 보장하지 않습니다.',
          ]),
  ];
  return lines.join('\n');
}
