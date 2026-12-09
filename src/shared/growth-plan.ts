import { z } from 'zod';
import { assess, type Level } from './assessment';
import {
  backwardView,
  trustedConnections,
  type ConnectionState,
  type ForwardJob,
  type StoredConnection,
} from './connections';
import { sourceUrl } from './journal';

/**
 * GrowthPlan v2 (S4): a computed, editable preview. Nothing here is stored, scored or sent.
 *
 * - The state of a requirement (met / partial / gap / unknown) comes only from the owner's own
 *   job reviews. A connection, a rule hypothesis or a completed task never raises it.
 * - An unknown requirement gets a verification task first, never a training task.
 * - A credential or condition line is something to verify, not a skill to practise.
 * - Counts appear only when the saved sample reaches the market threshold; below it the plan
 *   shows exact examples and orders by label only.
 * - Effort figures are estimates the owner can override. Dates are never invented.
 * - Resources are only links the owner provided; this module creates none.
 */
export const GROWTH_PLAN_VERSION = 'growth-plan-v2' as const;
export const PLAN_RULES = 'growth-plan-rules-1';
export const MAX_REFS = 6;
export const MAX_RESOURCES = 3;

export const itemKinds = ['verify_unknown', 'develop_skill', 'language', 'credential', 'condition'] as const;
export type ItemKind = (typeof itemKinds)[number];

export const resourceSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  url: sourceUrl.refine((v) => v !== '', 'url required'),
  /** Who vouches for the link. Claude never marks a link verified. */
  status: z.enum(['owner_provided', 'owner_verified']),
});
export type Resource = z.infer<typeof resourceSchema>;

export const constraintsSchema = z.strictObject({
  hoursPerWeek: z.number().min(1).max(40).default(5),
  horizonWeeks: z.number().int().min(1).max(12).default(4),
  language: z.enum(['ko', 'de', 'en']).default('ko'),
  /** Informational. The plan never recommends a paid resource. */
  budgetEur: z.number().min(0).max(10000).nullable().default(null),
  obligations: z.string().trim().max(300).default(''),
  effortMinutes: z.record(z.string().max(200), z.number().int().min(5).max(2400)).default({}),
  resources: z.record(z.string().max(200), z.array(resourceSchema).max(MAX_RESOURCES)).default({}),
});
export type Constraints = z.infer<typeof constraintsSchema>;
export const defaultConstraints = (): Constraints => constraintsSchema.parse({});
/** A malformed edit never reaches the plan; the caller keeps its previous valid constraints. */
export function parseConstraints(raw: unknown): { ok: true; value: Constraints } | { ok: false } {
  const r = constraintsSchema.safeParse(raw);
  return r.success ? { ok: true, value: r.data } : { ok: false };
}

export type Ref = { jobId: string; quote: string; reviewRevision: number };
export type PlanItem = {
  key: string;
  kind: ItemKind;
  skillKey: string | null;
  label: string;
  /** From the owner's reviews only. */
  ownerState: Level;
  priority: {
    tier: 1 | 2 | 3 | 4;
    reason: string;
    inputs: { mandatoryExample: boolean; jobs: number | null; mandatoryJobs: number | null };
  };
  /** Exact stored requirement lines this item serves, with the review pin they were read at. */
  refs: Ref[];
  task: string;
  deliverable: string;
  completionEvidence: string;
  effort: { minutes: number; basis: 'estimate' | 'owner' };
  dependsOn: string[];
  resources: Resource[];
  /** Owner-confirmed, still-valid links for this skill. A hypothesis, not proof of proficiency. */
  confirmedLinks: number;
  allocation: Array<{ week: number; minutes: number }>;
  scheduled: boolean;
  /** Always states that finishing the task is not a competence claim. */
  note: string;
  provenance: 'rule';
};

export type GrowthPlan = {
  version: typeof GROWTH_PLAN_VERSION;
  rules: typeof PLAN_RULES;
  family: { id: string; name: string; revision: number };
  basis: {
    profileKey: string;
    profileRevision: number;
    familyRevision: number;
    reviews: Array<{ jobId: string; reviewRevision: number }>;
  };
  sample: { selected: number; denominator: number; threshold: number; frequency: boolean };
  constraints: Constraints;
  items: PlanItem[];
  weeks: Array<{ week: number; minutes: number; items: Array<{ key: string; minutes: number }> }>;
  capacityMinutes: number;
  scheduledMinutes: number;
  unscheduled: string[];
  /** Saved vacancies by their existing assessment band, independent of plan progress. */
  applyWhileLearning: ForwardJob[];
  limitations: string[];
};

const NOTE = '과제를 끝냈다고 해서 역량이 확인된 것은 아닙니다. 산출물을 보고 직접 확인한 뒤에만 경력 노트에 사실로 추가하세요.';

const ESTIMATE = {
  verify: 45,
  credential: 60,
  condition: 30,
  developGap: 240,
  developPartial: 120,
  languageGap: 360,
  languagePartial: 180,
};
const LANGUAGE = new Set(['german', 'english']);

type Template = { task: string; deliverable: string; evidence: string };
const TEMPLATES: Record<string, Template> = {
  sql: {
    task: '공개 연습 데이터나 민감하지 않은 내 데이터로, 요건 인용에 나온 조회·집계를 직접 작성합니다.',
    deliverable: '쿼리 파일과 결과를 설명한 한 쪽 메모',
    evidence: '다른 사람이 쿼리를 실행해 같은 결과를 재현할 수 있음',
  },
  excel: {
    task: '내 업무나 가상 사례의 데이터로, 요건 인용에 나온 표 정리·계산을 시트로 만듭니다.',
    deliverable: '입력·계산·결과가 구분된 시트 한 개와 사용한 기능 목록',
    evidence: '시트의 수식을 따라가며 결과를 검증할 수 있음',
  },
  python: {
    task: '작은 자동화 또는 데이터 정리 스크립트를 하나 만들어, 요건 인용의 작업 일부를 처리합니다.',
    deliverable: '실행 가능한 스크립트와 실행 방법 및 결과 예시',
    evidence: '새 환경에서 안내대로 실행해 같은 결과가 나옴',
  },
  german: {
    task: '업무 상황(전화·메일·회의 요약) 중 하나를 골라 독일어로 작성하거나 말해 보고 기록합니다.',
    deliverable: '독일어 업무 메일 또는 녹음 한 건과 스스로 고친 버전',
    evidence: '원어민 또는 자격을 가진 사람의 피드백, 또는 공인 시험 응시 기록',
  },
  english: {
    task: '업무 상황(보고·회의 요약) 중 하나를 골라 영어로 작성하거나 말해 보고 기록합니다.',
    deliverable: '영어 업무 문서 또는 녹음 한 건과 스스로 고친 버전',
    evidence: '피드백을 준 사람의 이름과 날짜, 또는 공인 시험 기록',
  },
};
const GENERIC: Template = {
  task: '요건 인용을 내 말로 풀어 쓰고, 내 경력 중 같은 종류의 일이 있었는지 찾아 사례 한 건으로 정리합니다. 없다면 작은 실습 과제를 하나 정해 산출물을 남깁니다.',
  deliverable: '사례 정리 또는 실습 산출물 한 건(날짜·맥락·내가 한 일·결과)',
  evidence: '제3자가 산출물만 보고 내가 한 일을 이해할 수 있음',
};

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

export type PlanInput = {
  state: ConnectionState;
  familyId: string;
  constraints?: Constraints;
  /** Stored connection reviews; only still-valid owner decisions are read, as hypotheses. */
  connections?: StoredConnection[];
};

type Draft = Omit<PlanItem, 'allocation' | 'scheduled' | 'effort' | 'resources' | 'priority'> & {
  baseMinutes: number;
  tierInputs: PlanItem['priority']['inputs'];
  tier: 1 | 2 | 3 | 4;
  reason: string;
};

function reasonText(tier: 1 | 2 | 3 | 4, frequency: boolean, jobs: number | null): string {
  const base: Record<1 | 2 | 3 | 4, string> = {
    1: '필수 요건이고 내가 차이로 표시했습니다.',
    2: '필수 요건인데 아직 내가 검토하지 않아 모릅니다. 먼저 확인합니다.',
    3: '필수 요건이고 일부만 충족으로 표시했습니다.',
    4: '필수로 표시된 인용이 없는 요건입니다.',
  };
  return `${base[tier]} ${frequency ? `저장 표본 ${jobs ?? 0}건에서 나왔습니다.` : '표본이 적어 빈도 없이 예시로만 정렬합니다.'}`;
}

/** The whole preview: documented sort, bounded weekly allocation, apply-while-learning list. */
export function buildGrowthPlan(input: PlanInput): GrowthPlan | undefined {
  const { state, familyId } = input;
  const constraints = input.constraints ?? defaultConstraints();
  const row = state.marketFamilies.find((f) => f.id === familyId);
  const backward = backwardView(state, familyId);
  if (!row || !backward) return undefined;
  const summary = backward.summary;
  const jobById = new Map(state.jobs.map((j) => [j.id, j]));
  const pin = (jobId: string, quote: string): Ref => ({ jobId, quote, reviewRevision: jobById.get(jobId)?.reviewRevision ?? 0 });
  const trusted = trustedConnections(input.connections ?? [], state);
  const linksFor = (skillKey: string, refs: Ref[]) =>
    trusted.filter(
      (c) =>
        c.skillKey === skillKey &&
        c.target.kind === 'job' &&
        refs.some((r) => c.target.kind === 'job' && r.jobId === c.target.jobId && r.quote === c.target.quote),
    ).length;
  const drafts: Draft[] = [];

  for (const s of backward.skills) {
    if (s.ownerState === 'met') continue;
    const refs = s.examples.slice(0, MAX_REFS).map((e) => pin(e.jobId, e.quote));
    const mandatoryExample = summary.skills
      .find((x) => x.key === s.key)
      ?.examples.some((e) => e.kind === 'mandatory') ?? false;
    const tier: 1 | 2 | 3 | 4 = mandatoryExample
      ? s.ownerState === 'gap' ? 1 : s.ownerState === 'unknown' ? 2 : 3
      : 4;
    const unknown = s.ownerState === 'unknown';
    const language = LANGUAGE.has(s.key);
    const tpl = TEMPLATES[s.key] ?? GENERIC;
    const kind: ItemKind = unknown ? 'verify_unknown' : language ? 'language' : 'develop_skill';
    drafts.push({
      key: `${familyId}:${kind}:${s.key}`,
      kind,
      skillKey: s.key,
      label: s.label,
      ownerState: s.ownerState,
      refs,
      task: unknown
        ? '공고 연구에서 이 요건을 검토해 충족·일부·차이 중 하나로 표시하고, 근거가 있으면 경력 노트에 연결합니다. 모르는 상태에서는 학습 과제를 만들지 않습니다.'
        : tpl.task,
      deliverable: unknown ? '검토 표시 한 건 이상과 연결한 근거(또는 근거 없음 확인)' : tpl.deliverable,
      completionEvidence: unknown ? '요건 상태가 모름에서 내가 고른 값으로 바뀜' : tpl.evidence,
      baseMinutes: unknown
        ? ESTIMATE.verify
        : language
          ? s.ownerState === 'gap' ? ESTIMATE.languageGap : ESTIMATE.languagePartial
          : s.ownerState === 'gap' ? ESTIMATE.developGap : ESTIMATE.developPartial,
      dependsOn: [],
      confirmedLinks: linksFor(s.key, refs),
      note: NOTE,
      provenance: 'rule',
      tier,
      tierInputs: { mandatoryExample, jobs: s.jobs, mandatoryJobs: s.mandatory },
      reason: reasonText(tier, summary.frequency, s.jobs),
    });
  }

  // Credentials and conditions: verify first, never train, never infer eligibility.
  const verifyLines = (
    lines: Array<{ jobId: string; quote: string }>,
    kind: 'credential' | 'condition',
  ) => {
    const groups = new Map<string, Array<{ jobId: string; quote: string }>>();
    for (const l of lines) {
      const g = groups.get(normalize(l.quote)) ?? [];
      g.push(l);
      groups.set(normalize(l.quote), g);
    }
    for (const [norm, group] of groups) {
      const levels = group.map((l) => {
        const job = jobById.get(l.jobId);
        if (!job) return 'unknown';
        const a = assess(job, state.facts, state.profileKey, state.profileRevision);
        return [...a.mandatory, ...a.preferred].find((i) => i.quote === l.quote)?.state ?? 'unknown';
      });
      if (levels.every((l) => l === 'met')) continue;
      const mandatoryExample = group.some((l) =>
        jobById.get(l.jobId)?.requirements.some((r) => r.quote === l.quote && r.kind === 'mandatory'),
      );
      const tier: 1 | 2 | 3 | 4 = mandatoryExample ? 2 : 4;
      const jobs = new Set(group.map((g) => g.jobId)).size;
      drafts.push({
        key: `${familyId}:${kind}:${hashKey(norm)}`,
        kind,
        skillKey: null,
        label: group[0]!.quote.length > 80 ? `${group[0]!.quote.slice(0, 79)}…` : group[0]!.quote,
        ownerState: levels.includes('gap') ? 'gap' : 'unknown',
        refs: group.slice(0, MAX_REFS).map((l) => pin(l.jobId, l.quote)),
        task:
          kind === 'credential'
            ? '공고 원문과 발급·인정 기관의 공식 안내에서 이 자격이 필수인지, 동등한 자격이 인정되는지 확인합니다. 자격 보유 여부는 추측하지 않습니다.'
            : '이 근무 조건이 내 상황과 맞는지 판단해 공고 검토에 표시합니다.',
        deliverable: kind === 'credential' ? '확인한 공식 출처와 확인 날짜를 적은 메모' : '조건별 수용 여부와 이유 한 줄',
        completionEvidence: kind === 'credential' ? '출처 링크와 날짜가 남아 있음' : '공고 검토에 내 표시가 저장됨',
        baseMinutes: kind === 'credential' ? ESTIMATE.credential : ESTIMATE.condition,
        dependsOn: [],
        confirmedLinks: 0,
        note: NOTE,
        provenance: 'rule',
        tier,
        tierInputs: { mandatoryExample, jobs: summary.frequency ? jobs : null, mandatoryJobs: null },
        reason: reasonText(tier, summary.frequency, jobs),
      });
    }
  };
  verifyLines(summary.credentials, 'credential');
  verifyLines(summary.conditions, 'condition');

  // Documented, adjustable order: tier, then sample frequency (only when counted), then label.
  drafts.sort(
    (a, b) =>
      a.tier - b.tier ||
      (summary.frequency ? (b.tierInputs.jobs ?? 0) - (a.tierInputs.jobs ?? 0) : 0) ||
      a.label.localeCompare(b.label, 'ko') ||
      a.key.localeCompare(b.key),
  );

  const known = new Set(drafts.map((d) => d.key));
  const items: PlanItem[] = drafts.map((d) => {
    const owner = constraints.effortMinutes[d.key];
    const { baseMinutes, tierInputs, tier, reason, ...rest } = d;
    return {
      ...rest,
      dependsOn: rest.dependsOn.filter((k) => known.has(k)),
      priority: { tier, reason, inputs: tierInputs },
      effort: { minutes: owner ?? baseMinutes, basis: owner ? 'owner' : 'estimate' },
      resources: constraints.resources[d.key] ?? [],
      allocation: [],
      scheduled: false,
    };
  });

  // Bounded allocation: an item is placed only if all of it fits inside the horizon.
  const capacity = Math.round(constraints.hoursPerWeek * 60);
  const remaining = Array.from({ length: constraints.horizonWeeks }, () => capacity);
  const done = new Map<string, number>();
  for (const it of items) {
    const start = Math.max(0, ...it.dependsOn.map((k) => done.get(k) ?? Infinity));
    const trial = [...remaining];
    const alloc: Array<{ week: number; minutes: number }> = [];
    let left = it.effort.minutes;
    for (let w = start; w < trial.length && left > 0; w++) {
      const take = Math.min(trial[w]!, left);
      if (take > 0) {
        alloc.push({ week: w + 1, minutes: take });
        trial[w] = trial[w]! - take;
        left -= take;
      }
    }
    if (left === 0) {
      for (const a of alloc) remaining[a.week - 1] = remaining[a.week - 1]! - a.minutes;
      it.allocation = alloc;
      it.scheduled = true;
      done.set(it.key, alloc[alloc.length - 1]!.week - 1);
    }
  }
  const weeks = remaining.map((_, i) => {
    const placed = items.flatMap((it) =>
      it.allocation.filter((a) => a.week === i + 1).map((a) => ({ key: it.key, minutes: a.minutes })),
    );
    return { week: i + 1, minutes: placed.reduce((n, p) => n + p.minutes, 0), items: placed };
  });

  const refJobs = [...new Set(items.flatMap((i) => i.refs.map((r) => r.jobId)))].sort();
  return {
    version: GROWTH_PLAN_VERSION,
    rules: PLAN_RULES,
    family: { id: row.id, name: row.name, revision: row.updatedRevision },
    basis: {
      profileKey: state.profileKey,
      profileRevision: state.profileRevision,
      familyRevision: row.updatedRevision,
      reviews: refJobs.map((jobId) => ({ jobId, reviewRevision: jobById.get(jobId)?.reviewRevision ?? 0 })),
    },
    sample: {
      selected: summary.selected,
      denominator: summary.denominator,
      threshold: summary.threshold,
      frequency: summary.frequency,
    },
    constraints,
    items,
    weeks,
    capacityMinutes: capacity * constraints.horizonWeeks,
    scheduledMinutes: weeks.reduce((n, w) => n + w.minutes, 0),
    unscheduled: items.filter((i) => !i.scheduled).map((i) => i.key),
    applyWhileLearning: backward.applyWhileLearning,
    limitations: [
      '직접 고른 저장 공고 표본에서 나온 계획이며 독일 전체 시장이 아닙니다.',
      '요건의 상태는 내가 공고 검토에서 표시한 값만 반영합니다. 연결 제안과 규칙 가설은 상태를 바꾸지 않습니다.',
      '소요 시간은 추정치이며 내가 고칠 수 있습니다. 완료 날짜와 합격 가능성은 알 수 없습니다.',
      '학습 자료는 내가 직접 넣은 링크만 표시하며, 이 화면은 자료를 검색하거나 추천하지 않습니다.',
      ...summary.limitations.slice(0, 1),
    ],
  };
}

function hashKey(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export type Freshness = {
  fresh: boolean;
  reasons: string[];
  added: string[];
  removed: string[];
  changed: string[];
};

/**
 * Compares an accepted plan (kept by the owner) with a freshly computed one. It reports what
 * moved and never rewrites the accepted plan: the owner decides what to adopt.
 */
export function planFreshness(accepted: GrowthPlan, current: GrowthPlan | undefined): Freshness {
  if (!current || accepted.family.id !== current.family.id)
    return { fresh: false, reasons: ['선택한 직무군을 더는 찾을 수 없습니다.'], added: [], removed: [], changed: [] };
  const reasons: string[] = [];
  if (accepted.basis.profileKey !== current.basis.profileKey || accepted.basis.profileRevision !== current.basis.profileRevision)
    reasons.push('경력 근거가 바뀌었습니다.');
  if (accepted.basis.familyRevision !== current.basis.familyRevision) reasons.push('직무군 표본이나 라벨이 바뀌었습니다.');
  const now = new Map(current.basis.reviews.map((r) => [r.jobId, r.reviewRevision]));
  if (accepted.basis.reviews.some((r) => now.get(r.jobId) !== r.reviewRevision))
    reasons.push('근거로 쓴 공고의 검토가 바뀌었거나 공고가 없어졌습니다.');
  const a = new Map(accepted.items.map((i) => [i.key, i]));
  const c = new Map(current.items.map((i) => [i.key, i]));
  const added = [...c.keys()].filter((k) => !a.has(k));
  const removed = [...a.keys()].filter((k) => !c.has(k));
  const changed = [...a.keys()].filter((k) => c.has(k) && c.get(k)!.ownerState !== a.get(k)!.ownerState);
  if (added.length || removed.length || changed.length) reasons.push('요건 상태 또는 항목 구성이 달라졌습니다.');
  return { fresh: reasons.length === 0, reasons, added, removed, changed };
}
