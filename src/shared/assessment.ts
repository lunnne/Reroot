import type { Fact, Job } from './journal';

/**
 * Deterministic, versioned assessment of one user-owned job snapshot and its confirmed
 * review. It never reads the provider's text for decisions, only the owner's explicit
 * review decisions, and it never turns missing, stale or unsupported evidence into a
 * positive result. "worth_reviewing" is not eligibility, a probability or a vacancy check.
 */
export const ASSESSMENT_VERSION = 'assessment-v1';
export const SHORTLIST_LIMIT = 5;

export type Level = 'met' | 'partial' | 'gap' | 'unknown';
export type Status =
  'stale' | 'not_reviewed' | 'blocked' | 'needs_check' | 'worth_reviewing';
export type Item = {
  quote: string;
  state: Level;
  /** What the owner marked, before evidence validation. */
  marked: Level;
  evidence: Array<{ id: string; text: string }>;
  unsupported: boolean;
};
export type Counts = Record<Level, number> & { total: number };
export type Assessment = {
  version: typeof ASSESSMENT_VERSION;
  status: Status;
  mandatory: Item[];
  preferred: Item[];
  conditions: Array<{
    id: string;
    text: string;
    status: 'met' | 'gap' | 'unknown';
  }>;
  counts: { mandatory: Counts; preferred: Counts };
  unclassified: number;
  evidenceIds: string[];
  reasons: string[];
  limitations: string[];
  sourceStatus: 'unverified';
};

const tally = (items: Item[]): Counts => ({
  total: items.length,
  met: items.filter((i) => i.state === 'met').length,
  partial: items.filter((i) => i.state === 'partial').length,
  gap: items.filter((i) => i.state === 'gap').length,
  unknown: items.filter((i) => i.state === 'unknown').length,
});

export function isReviewStale(
  job: Job,
  profileKey: string,
  profileRevision: number,
) {
  return (
    !!job.profileKey &&
    (job.profileKey !== profileKey ||
      (job.reviewRevision ?? 0) < profileRevision)
  );
}

export function assess(
  job: Job,
  facts: Fact[],
  profileKey: string,
  profileRevision = 0,
): Assessment {
  const stale = isReviewStale(job, profileKey, profileRevision);
  const evidenceFacts = new Map(
    facts.filter((f) => f.mode === 'fact').map((f) => [f.id, f]),
  );
  const reviewOf = (quote: string) =>
    stale ? undefined : job.reviews.find((v) => v.quote === quote);
  const itemFor = (quote: string): Item => {
    const v = reviewOf(quote);
    const marked: Level = v?.status ?? 'unknown';
    const evidence = (v?.evidenceIds ?? []).flatMap((id) => {
      const f = evidenceFacts.get(id);
      return f ? [{ id, text: f.text }] : [];
    });
    const needsEvidence = marked === 'met' || marked === 'partial';
    const unsupported = needsEvidence && evidence.length === 0;
    return {
      quote,
      marked,
      evidence,
      unsupported,
      state: unsupported ? 'unknown' : marked,
    };
  };
  // The owner's reclassification in the review overrides the extracted kind.
  const kindOf = (quote: string, kind: Job['requirements'][number]['kind']) =>
    reviewOf(quote)?.kind ?? kind;
  const mandatory = job.requirements
    .filter((r) => kindOf(r.quote, r.kind) === 'mandatory')
    .map((r) => itemFor(r.quote));
  const preferred = job.requirements
    .filter((r) => kindOf(r.quote, r.kind) === 'preferred')
    .map((r) => itemFor(r.quote));
  const unclassified = job.requirements.filter(
    (r) => kindOf(r.quote, r.kind) === 'unclear',
  ).length;
  const conditions = facts
    .filter((f) => f.mode === 'mandatory')
    .map((f) => ({
      id: f.id,
      text: f.text,
      status: stale
        ? ('unknown' as const)
        : (job.constraints.find((c) => c.id === f.id)?.status ?? 'unknown'),
    }));
  const counts = { mandatory: tally(mandatory), preferred: tally(preferred) };
  const evidenceIds = [
    ...new Set(
      [...mandatory, ...preferred]
        .filter((i) => i.state === 'met' || i.state === 'partial')
        .flatMap((i) => i.evidence.map((e) => e.id)),
    ),
  ];

  const reasons: string[] = [];
  const limitations = [
    '사용자가 직접 입력한 공고 원문이며 채용 중인지는 확인되지 않았습니다.',
    '근거 연결은 본인이 확인한 판단이며 합격이나 적합성 확률이 아닙니다.',
  ];
  if (job.reviews.length === 0 && !stale)
    limitations.push('아직 요건별 검토를 저장하지 않았습니다.');
  const unsupported = [...mandatory, ...preferred].filter((i) => i.unsupported);
  if (unsupported.length)
    limitations.push(
      `근거가 없거나 더 이상 없는 요건 ${unsupported.length}건은 충족으로 세지 않았습니다.`,
    );
  if (job.constraints.length === 0 && conditions.length && !stale)
    limitations.push('내 필수 조건을 아직 검토하지 않았습니다.');

  let status: Status;
  if (stale) {
    status = 'stale';
    reasons.push('경력 기록이 바뀌어 이전 검토를 사용할 수 없습니다.');
  } else if (job.reviews.length === 0 || job.requirements.length === 0) {
    status = 'not_reviewed';
    reasons.push('요건별 근거 검토가 필요합니다.');
  } else if (
    conditions.some((c) => c.status === 'gap') ||
    counts.mandatory.gap > 0
  ) {
    status = 'blocked';
    for (const c of conditions.filter((c) => c.status === 'gap'))
      reasons.push(`내 필수 조건과 맞지 않음: ${c.text}`);
    for (const m of mandatory.filter((i) => i.state === 'gap'))
      reasons.push(`필수 요건 차이: ${m.quote}`);
  } else if (
    counts.mandatory.total === 0 ||
    counts.mandatory.met < counts.mandatory.total ||
    conditions.some((c) => c.status === 'unknown') ||
    unclassified > 0
  ) {
    status = 'needs_check';
    if (counts.mandatory.total === 0)
      reasons.push('필수 요건으로 분류된 줄이 없어 판단할 수 없습니다.');
    const open = counts.mandatory.total - counts.mandatory.met;
    if (open > 0 && counts.mandatory.total > 0)
      reasons.push(`필수 요건 ${open}건은 근거로 확인되지 않았습니다.`);
    for (const c of conditions.filter((c) => c.status === 'unknown'))
      reasons.push(`내 필수 조건 확인 필요: ${c.text}`);
    if (unclassified > 0)
      reasons.push(`구분하지 않은 원문 줄 ${unclassified}건이 있습니다.`);
  } else {
    status = 'worth_reviewing';
    reasons.push(
      `필수 요건 ${counts.mandatory.met}건 모두에 확인한 경력 근거가 연결되어 있습니다.`,
    );
    if (counts.preferred.gap + counts.preferred.partial > 0)
      reasons.push(
        `우대 요건 ${counts.preferred.gap + counts.preferred.partial}건은 차이 또는 부분 충족입니다. 우대 요건만으로 제외하지 않았습니다.`,
      );
    if (counts.preferred.unknown > 0)
      reasons.push(`우대 요건 ${counts.preferred.unknown}건은 확인 전입니다.`);
  }
  return {
    version: ASSESSMENT_VERSION,
    status,
    mandatory,
    preferred,
    conditions,
    counts,
    unclassified,
    evidenceIds,
    reasons,
    limitations,
    sourceStatus: 'unverified',
  };
}

/** Korean label compatible with the earlier recommendation text. */
export function assessmentText(a: Assessment): string {
  switch (a.status) {
    case 'stale':
      return '경력 변경 후 재검토 필요';
    case 'not_reviewed':
      return '확인 필요';
    case 'blocked':
      return a.conditions.some((c) => c.status === 'gap')
        ? '필수 근무 조건 불일치'
        : '향후 준비 대상 · 필수 요건 차이';
    case 'needs_check':
      return '확인 필요';
    default:
      return a.counts.preferred.gap + a.counts.preferred.partial > 0
        ? '도전 기회 · 연결된 근거로 지원을 준비하고 차이를 보완하세요'
        : '출처 확인 후 지원 검토 · 연결된 근거와 공고 유효성을 확인하세요';
  }
}

const cut = (text: string, n: number) =>
  text.length > n ? text.slice(0, n - 1) + '…' : text;
/** One concrete next action, never an instruction taken from the vacancy text. */
export function nextAction(a: Assessment, job: Job): string {
  const url = job.url ? '원문 링크에서' : '공고 출처에서';
  switch (a.status) {
    case 'stale':
      return '경력 기록이 바뀌었습니다. 요건별 검토를 다시 열어 근거를 확인하세요.';
    case 'not_reviewed':
      return '요건을 필수·우대로 나누고 각 요건에 연결할 확인된 경력 근거를 선택하세요.';
    case 'blocked': {
      const c = a.conditions.find((c) => c.status === 'gap');
      if (c)
        return `내 필수 조건 “${cut(c.text, 60)}”이 맞지 않습니다. 조건을 다시 확인하고 지원 여부를 결정하세요.`;
      const m = a.mandatory.find((i) => i.state === 'gap');
      return `필수 요건 “${cut(m?.quote ?? '', 80)}”가 차이로 남아 있습니다. 실제 필수인지 원문에서 확인하거나 향후 준비 과제로 두세요.`;
    }
    case 'needs_check': {
      const c = a.conditions.find((c) => c.status === 'unknown');
      if (c)
        return `내 필수 조건 “${cut(c.text, 60)}”을 ${url} 확인해 판단을 저장하세요.`;
      const m = a.mandatory.find((i) => i.state !== 'met');
      if (m)
        return `필수 요건 “${cut(m.quote, 80)}”에 연결할 근거를 확인하거나 차이로 기록하세요.`;
      return '구분하지 않은 원문 줄을 필수·우대·업무로 나누세요.';
    }
    default: {
      const first = a.mandatory.find((i) => i.evidence.length);
      const fact = first?.evidence[0];
      return fact
        ? `${url} 공고가 아직 유효한지 확인하세요. 그다음 “${cut(first.quote, 60)}”에 연결한 경험 “${cut(fact.text, 60)}”을 지원서 첫 사례로 정리하세요.`
        : `${url} 공고가 아직 유효한지 확인하세요.`;
    }
  }
}

export type Entry = {
  job: Job;
  assessment: Assessment;
  nextAction: string;
};
export type Shortlist = {
  version: typeof ASSESSMENT_VERSION;
  shortlist: Entry[];
  needsCheck: Entry[];
  blocked: Entry[];
  dismissed: number;
  overflow: number;
};
/**
 * Order inside the shortlist (all entries already have every mandatory requirement and
 * condition supported): more preferred requirements met, fewer preferred gaps or partials,
 * more distinct confirmed evidence facts, owner-saved before open, newer snapshot, then id.
 */
export function compareEntries(a: Entry, b: Entry) {
  const key = (e: Entry) => {
    const p = e.assessment.counts.preferred;
    return [
      -p.met,
      p.gap + p.partial,
      -e.assessment.evidenceIds.length,
      e.job.disposition === 'saved' ? 0 : 1,
    ];
  };
  const ka = key(a),
    kb = key(b);
  for (let i = 0; i < ka.length; i++)
    if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
  return (
    b.job.collected.localeCompare(a.job.collected) ||
    a.job.id.localeCompare(b.job.id)
  );
}
export function buildShortlist(
  jobs: Job[],
  facts: Fact[],
  profileKey: string,
  limit = SHORTLIST_LIMIT,
  profileRevision = 0,
): Shortlist {
  const live = jobs.filter((j) => j.disposition !== 'dismissed');
  const entries = live.map((job) => {
    const assessment = assess(job, facts, profileKey, profileRevision);
    return { job, assessment, nextAction: nextAction(assessment, job) };
  });
  const worth = entries
    .filter((e) => e.assessment.status === 'worth_reviewing')
    .sort(compareEntries);
  return {
    version: ASSESSMENT_VERSION,
    shortlist: worth.slice(0, limit),
    overflow: Math.max(0, worth.length - limit),
    needsCheck: entries.filter((e) =>
      ['needs_check', 'not_reviewed', 'stale'].includes(e.assessment.status),
    ),
    blocked: entries.filter((e) => e.assessment.status === 'blocked'),
    dismissed: jobs.length - live.length,
  };
}
