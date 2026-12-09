import { z } from 'zod';
import type { Journal, Job } from './journal';
import { evidenceMap, reviewStatus } from './preparation';
import { canonicalUrl } from './vacancy-url';

export const GROWTH_VERSION = 'growth-v1';
export const MIN_GROWTH_SAMPLE = 5;

export const skillSchema = z.enum([
  'german',
  'english',
  'sql',
  'python',
  'excel',
]);
export type Skill = z.infer<typeof skillSchema>;
export const skillNames: Record<Skill, string> = {
  german: '업무 독일어',
  english: '업무 영어',
  sql: 'SQL',
  python: 'Python',
  excel: 'Excel',
};
const quote = z.string().min(1).max(2000);
export const skillLabel = z.union([
  skillSchema,
  z.literal('ignore'),
  z.literal('verify'),
]);
export const labelList = z
  .array(z.strictObject({ quote, label: skillLabel }))
  .max(120);
export const growthScope = z.strictObject({
  jobId: z.uuid(),
  selected: z.boolean(),
  labels: labelList,
});
export const learningReference = { jobId: z.uuid(), quote, skill: skillSchema };
const boundedText = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine((value) => !value.includes('\0'));
export const learningDetails = {
  title: boundedText(160),
  purpose: boundedText(600),
  deliverable: boundedText(600),
  minutes: z.int().min(5).max(180),
};
export const learningFields = {
  ...learningDetails,
  completionNote: z
    .string()
    .trim()
    .max(800)
    .refine((value) => !value.includes('\0')),
};
export const taskStatus = z.enum(['accepted', 'rejected', 'completed']);
export const newTaskStatus = z.enum(['accepted', 'rejected']);
export const learningTask = z.strictObject({
  ...learningReference,
  ...learningFields,
  id: z.uuid(),
  status: taskStatus,
  version: z.string().max(40),
  profileKey: z.string().max(64),
  profileRevision: z.int().nonnegative(),
  reviewRevision: z.int().nonnegative(),
  updatedRevision: z.int().positive(),
});
export type LearningTask = z.infer<typeof learningTask>;
export type LearningFields = Pick<LearningTask, keyof typeof learningFields>;

const terms: Record<Skill, RegExp> = {
  german: /\b(deutsch(?:e|en|er|es|kenntnisse|sprachig)?|german)\b/i,
  english: /\b(englisch(?:e|en|er|es|kenntnisse|sprachig)?|english)\b/i,
  sql: /\b(sql|postgresql|mysql|sqlite)\b/i,
  python: /\bpython\b/i,
  excel: /\bexcel\b/i,
};
const eligibility =
  /\b(salar(?:y|ies)|compensation|gehalt|vergütung|mindestlohn|visa|visum|sponsorship|work (?:permit|authori[sz]ation)|right to work|arbeitserlaubnis|aufenthaltstitel|aufenthaltsgenehmigung|arbeitsgenehmigung|arbeitsberechtigung|work eligibility|certificat\w*|certified|credentials?|licen[cs]e|degree|diploma|bachelor|masterabschluss|zertifikat\w*|zertifizier\w*|abschluss|hochschulabschluss|anerkennung|approbation|führerschein|berufszulassung|entgelt)\b/iu;
const workConditions =
  /\b(remote|hybrid|on[ -]site|homeoffice|commut\w*|relocat\w*|reisebereitschaft|schicht\w*|shift\w*|overtime|wochenstunden|working hours|hours per week|vollzeit|teilzeit|full[ -]time|part[ -]time|arbeitszeit\w*|standort|arbeitsort)\b/iu;

export function suggestSkill(
  text: string,
): Skill | 'verification' | 'ambiguous' | 'unmapped' {
  if (eligibility.test(text) || workConditions.test(text))
    return 'verification';
  const matches = skillSchema.options.filter((skill) =>
    terms[skill].test(text),
  );
  if (
    matches.length > 1 ||
    (matches.length === 1 && /\b(and|or|und|oder)\b|[&/]/i.test(text))
  )
    return 'ambiguous';
  return matches[0] ?? 'unmapped';
}

type GrowthState = Pick<
  Journal,
  'jobs' | 'facts' | 'profileKey' | 'profileRevision' | 'growthScope'
>;
type ReviewState = 'gap' | 'partial' | 'supported' | 'unknown';
type SourceKind = Job['requirements'][number]['kind'];

export function growthRequirements(job: Job, state: GrowthState) {
  const scope = state.growthScope.find((item) => item.jobId === job.id);
  const labels = new Map(scope?.labels.map((item) => [item.quote, item.label]));
  const map = evidenceMap(
    job,
    state.facts,
    state.profileKey,
    state.profileRevision,
  );
  return map.requirements.map((requirement) => {
    const suggested = suggestSkill(requirement.quote);
    const confirmed = labels.get(requirement.quote);
    const inferred = skillSchema.safeParse(suggested).data;
    const skill =
      requirement.kind === 'unclear' ||
      suggested === 'verification' ||
      confirmed === 'ignore' ||
      confirmed === 'verify'
        ? undefined
        : (confirmed ?? inferred);
    const review: ReviewState = (
      {
        supported: 'supported',
        transferable: 'partial',
        mandatory_gap: 'gap',
        optional_gap: 'gap',
        unknown: 'unknown',
      } as const
    )[requirement.category];
    return {
      ...requirement,
      jobId: job.id,
      suggested,
      confirmed,
      skill,
      review,
    };
  });
}
type Requirement = ReturnType<typeof growthRequirements>[number];
type GrowthSource = Requirement & { job: Job; quantitative: boolean };

export function vacancyKey(raw: string) {
  if (!URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password) return;
  const key = canonicalUrl(raw) + (/^#(?:\/|!)/.test(url.hash) ? url.hash : '');
  if (key !== url.origin + '/') return key;
}

type SampleStatus =
  | 'included'
  | 'example'
  | 'duplicate'
  | 'dismissed'
  | Exclude<ReturnType<typeof reviewStatus>, 'current'>;

export const latestFirst = (a: Job, b: Job) =>
  (b.reviewRevision ?? 0) - (a.reviewRevision ?? 0) ||
  b.collected.localeCompare(a.collected) ||
  a.id.localeCompare(b.id);

export function analyzeGrowth(state: GrowthState) {
  const selectedIds = new Set(
    state.growthScope.filter((item) => item.selected).map((item) => item.jobId),
  );
  const selected = state.jobs
    .filter((job) => selectedIds.has(job.id))
    .sort(latestFirst);
  const identities = new Set<string>();
  const entries = selected.map((job): { job: Job; status: SampleStatus } => {
    if (job.disposition === 'dismissed')
      return { job, status: 'dismissed' } as const;
    const review = reviewStatus(job, state.profileKey, state.profileRevision);
    if (review !== 'current') return { job, status: review };
    const key = vacancyKey(job.url);
    if (!key) return { job, status: 'example' } as const;
    if (identities.has(key)) return { job, status: 'duplicate' } as const;
    identities.add(key);
    return { job, status: 'included' } as const;
  });
  const included = entries.filter((entry) => entry.status === 'included');
  const dates = included.map(({ job }) => job.collected).sort();
  const sources: GrowthSource[] = entries.flatMap(({ job, status }) =>
    status === 'included' || status === 'example'
      ? growthRequirements(job, state).map((r) => ({
          ...r,
          job,
          quantitative: status === 'included',
        }))
      : [],
  );
  const bySkill = new Map<Skill, GrowthSource[]>();
  for (const source of sources) {
    if (!source.skill) continue;
    const grouped = bySkill.get(source.skill) ?? [];
    grouped.push(source);
    bySkill.set(source.skill, grouped);
  }
  const skills = [...bySkill].map(([skill, list]) => {
    const count = (filter: (source: GrowthSource) => boolean) =>
      new Set(
        list
          .filter((source) => source.quantitative && filter(source))
          .map((source) => source.job.id),
      ).size;
    return {
      skill,
      sources: list,
      supporting: count(() => true),
      mandatory: count((r) => r.kind === 'mandatory'),
      preferred: count((r) => r.kind === 'preferred'),
      gap: count((r) => r.review === 'gap'),
      partial: count((r) => r.review === 'partial'),
      unknown: count((r) => r.review === 'unknown'),
      supported: count((r) => r.review === 'supported'),
    };
  });
  return {
    version: GROWTH_VERSION,
    entries,
    denominator: included.length,
    dates: dates.length
      ? { first: dates[0]!, last: dates[dates.length - 1]! }
      : undefined,
    frequency: included.length >= MIN_GROWTH_SAMPLE,
    skills,
    verification: sources.filter((r) => !r.skill && r.confirmed !== 'ignore'),
  };
}

const templates: Record<
  Skill,
  Pick<LearningFields, 'title' | 'purpose' | 'deliverable' | 'minutes'>
> = {
  german: {
    title: '독일어 업무 인수인계 연습',
    purpose: '독일어로 진행 상황, 장애물, 다음 단계를 전달하는 연습을 합니다.',
    deliverable:
      '가상 인수인계 문장 5개와 확인 질문 2개를 작성하고 1분 동안 읽어 보세요.',
    minutes: 25,
  },
  english: {
    title: '영어 업무 후속 메모 연습',
    purpose:
      '영어로 회의 후 합의 사항과 확인이 필요한 내용을 전달하는 연습을 합니다.',
    deliverable:
      '가상 회의의 결정 2개, 다음 행동 2개, 확인 질문 1개를 포함한 영문 메모를 작성하세요.',
    minutes: 25,
  },
  sql: {
    title: 'SQL로 업무량 집계하기',
    purpose: '가상 업무 기록에서 필요한 행을 고르고 그룹별 수치를 확인합니다.',
    deliverable:
      '연습용 데이터에 WHERE와 GROUP BY를 적용한 쿼리와 직접 검산한 결과를 저장하세요.',
    minutes: 35,
  },
  python: {
    title: 'Python으로 CSV 데이터 점검하기',
    purpose: '가상 업무 기록에서 누락값과 중복을 찾는 연습을 합니다.',
    deliverable:
      '연습용 CSV와 누락·중복을 집계하는 스크립트, 예상 결과를 확인하는 예시를 저장하세요.',
    minutes: 40,
  },
  excel: {
    title: 'Excel로 업무 기록 요약하기',
    purpose: '가상 업무 기록에서 조건에 맞는 행을 집계하고 결과를 검산합니다.',
    deliverable:
      'COUNTIF 또는 피벗 테이블로 상태별 건수를 요약한 시트와 직접 계산한 비교 값을 저장하세요.',
    minutes: 30,
  },
};

const urgency = (kind: SourceKind) => (kind === 'mandatory' ? 0 : 1);
const actionable = (source: Requirement) =>
  source.skill &&
  (source.review === 'gap' || source.review === 'partial') &&
  (source.kind === 'mandatory' || source.kind === 'preferred');

export function suggestLearning(
  analysis: ReturnType<typeof analyzeGrowth>,
  interest: ReadonlySet<Skill>,
  saved: readonly LearningTask[],
) {
  return analysis.skills
    .flatMap(({ skill, sources, supporting }) => {
      if (saved.some((task) => task.skill === skill)) return [];
      const source = sources
        .filter(actionable)
        .sort(
          (a, b) =>
            urgency(a.kind) - urgency(b.kind) ||
            Number(b.review === 'gap') - Number(a.review === 'gap') ||
            latestFirst(a.job, b.job),
        )[0];
      return source ? [{ skill, source, supporting, ...templates[skill] }] : [];
    })
    .sort(
      (a, b) =>
        (analysis.frequency ? b.supporting - a.supporting : 0) ||
        Number(interest.has(b.skill)) - Number(interest.has(a.skill)) ||
        urgency(a.source.kind) - urgency(b.source.kind) ||
        Number(b.source.review === 'gap') - Number(a.source.review === 'gap') ||
        a.minutes - b.minutes ||
        a.skill.localeCompare(b.skill),
    )
    .slice(0, 3);
}

export function eligibleLearningSource(
  state: GrowthState,
  job: Job,
  ref: Pick<LearningTask, 'jobId' | 'skill' | 'quote'>,
) {
  return (
    job.disposition !== 'dismissed' &&
    state.growthScope.some((item) => item.jobId === job.id && item.selected) &&
    reviewStatus(job, state.profileKey, state.profileRevision) === 'current' &&
    growthRequirements(job, state).some(
      (r) => r.quote === ref.quote && r.skill === ref.skill && actionable(r),
    )
  );
}

export function learningIsStale(
  state: GrowthState,
  job: Job,
  task: LearningTask,
) {
  return (
    task.version !== GROWTH_VERSION ||
    task.profileKey !== state.profileKey ||
    task.profileRevision !== state.profileRevision ||
    task.reviewRevision !== (job.reviewRevision ?? 0) ||
    !eligibleLearningSource(state, job, task)
  );
}
