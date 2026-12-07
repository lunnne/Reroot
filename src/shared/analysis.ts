import type { Fact, Insights, Job, Turn } from './journal';
import { requirement } from './journal';
import type { z } from 'zod';

const concepts = [
  ['coordination', 'koordination', '조율', '조정'],
  ['customer', 'kunden', '고객'],
  ['analysis', 'analyse', '분석'],
  ['design', 'gestaltung', '디자인'],
  ['leadership', 'führung', '리더십'],
  ['communication', 'kommunikation', '소통'],
  ['project', 'projekt', '프로젝트'],
  ['german', 'deutsch', '독일어'],
  ['english', 'englisch', '영어'],
];
export function suggestedEvidence(quote: string, facts: Fact[]) {
  const q = quote.toLowerCase();
  return facts.filter((f) => {
    const text = f.text.toLowerCase();
    return (
      f.mode === 'fact' &&
      ((text.length >= 2 && q.includes(text)) ||
        concepts.some(
          (group) =>
            group.some((w) => q.includes(w)) &&
            group.some((w) => text.includes(w)),
        ))
    );
  });
}

export function extractLines(text: string): z.infer<typeof requirement>[] {
  let section: z.infer<typeof requirement>['kind'] = 'unclear';
  const lines = new Map<string, z.infer<typeof requirement>>();
  for (const raw of text.split(/\r?\n/)) {
    const quote = raw.trim().replace(/^[-•*]\s+/, '');
    if (!quote) continue;
    if (
      /^(minimum requirements|mandatory requirements|muss-kriterien|필수 요건)[:\s]*$/i.test(
        quote,
      )
    ) {
      section = 'mandatory';
      continue;
    }
    if (
      /^(requirements|anforderungen|qualifikationen|qualifications)[:\s]*$/i.test(
        quote,
      )
    ) {
      section = 'unclear';
      continue;
    }
    if (
      /^(preferred qualifications|nice to have|wünschenswert|우대 사항)[:\s]*$/i.test(
        quote,
      )
    ) {
      section = 'preferred';
      continue;
    }
    if (
      /^(responsibilities|aufgaben|your tasks|담당 업무)[:\s]*$/i.test(quote)
    ) {
      section = 'responsibility';
      continue;
    }
    if (/^(benefits|wir bieten|about us|über uns)[:\s]*$/i.test(quote)) {
      section = 'unclear';
      continue;
    }
    const optional =
      /not (required|mandatory)|nicht (erforderlich|zwingend)|kein.{0,30} erforderlich|필수.{0,3}아님/i.test(
        quote,
      );
    const kind = optional
      ? 'unclear'
      : /preferred|nice.to.have|wünschenswert|von vorteil|우대/i.test(quote)
        ? 'preferred'
        : /\b(must|required|zwingend|erforderlich)\b|필수/i.test(quote)
          ? 'mandatory'
          : section;
    if (quote.length > 2000 || lines.size >= 120) return [];
    lines.set(quote, { quote, kind });
  }
  return [...lines.values()].slice(0, 120);
}

export function nextQuestion(facts: Fact[], turns: Turn[]) {
  const answered = new Set(turns.map((t) => t.question));
  const questions = [
    ...facts
      .filter((f) => ['employment', 'project', 'achievement'].includes(f.kind))
      .map(
        (f) =>
          '“' +
          f.text.slice(0, 90) +
          '”에서 직접 해결한 문제와 확인할 수 있는 결과는 무엇인가요?',
      ),
    ...(!facts.some((f) => f.kind === 'employment')
      ? ['가장 최근 맡은 역할에서 직접 책임졌던 일은 무엇인가요?']
      : []),
    '동료와 의견을 조율하거나 다른 사람의 일을 도운 사례가 있나요?',
    '실제 업무에서 어떤 언어로 누구와 소통했나요?',
    '다음 역할에서 꼭 지켜야 할 조건과 조정할 수 있는 조건은 무엇인가요?',
    '아직 적지 않은 개인 프로젝트나 다른 분야에도 활용할 수 있는 경험이 있나요?',
  ];
  return questions.find((q) => !answered.has(q));
}

export function initialInsights(facts: Fact[]): Insights {
  const evidence = facts.filter(
    (f) =>
      [
        'project',
        'achievement',
        'employment',
        'technical',
        'transferable',
        'language',
      ].includes(f.kind) && f.mode === 'fact',
  );
  const skills = evidence.filter((f) =>
    ['technical', 'transferable', 'language'].includes(f.kind),
  );
  const points = evidence
    .filter((f) => ['project', 'achievement', 'employment'].includes(f.kind))
    .slice(0, 12)
    .map((f) => {
      const linked = skills.filter((s) =>
        f.text.toLowerCase().includes(s.text.toLowerCase()),
      );
      return {
        title: f.text.slice(0, 80),
        description: f.text,
        ids: [f.id, ...linked.map((s) => s.id)],
        skill: linked.map((s) => s.text).join(', ') || '연결된 역량 확인 필요',
        value: '지원서에서 직접 수행한 일을 설명할 사례',
        limit:
          '본인 확인 기록이며 성과와 적용 범위는 면접에서 설명해야 합니다.',
        application: '유사한 책임을 요구하는 공고의 사례 답변',
      };
    });
  const directions: Insights['directions'] = facts
    .filter((f) => f.kind === 'transition' || f.kind === 'objective')
    .slice(0, 12)
    .map((f) => ({
      title: f.text,
      band: 'future' as const,
      ids: [f.id],
      reason: '사용자가 기록한 진로 목표',
      uncertainty: '역할의 실제 요건과 자격 충족 여부 확인 필요',
      development: '관심 공고의 필수 요건을 확인하고 경력 근거와 연결하세요.',
      de: '',
      en: '',
    }));
  const families = [
    {
      terms: ['customer support', 'kundenservice', '고객 지원'],
      title: '고객 지원',
      de: 'Kundenservice',
      en: 'customer support',
    },
    {
      terms: ['project coordination', 'projektkoordination', '프로젝트 조율'],
      title: '프로젝트 코디네이션',
      de: 'Projektkoordination',
      en: 'project coordinator',
    },
    {
      terms: ['data analysis', 'datenanalyse', '데이터 분석'],
      title: '데이터 분석',
      de: 'Datenanalyse',
      en: 'data analyst',
    },
    {
      terms: ['graphic design', 'grafikdesign', '그래픽 디자인'],
      title: '그래픽 디자인',
      de: 'Grafikdesign',
      en: 'graphic designer',
    },
  ];
  for (const family of families) {
    const sources = evidence.filter((f) =>
      family.terms.some((term) => f.text.toLowerCase().includes(term)),
    );
    if (!sources.length) continue;
    directions.unshift({
      title: family.title,
      ids: sources.map((f) => f.id),
      band: 'stretch',
      reason:
        '확인한 경력 기록에 이 분야의 표현이 있습니다. 실제 업무 범위와 숙련도를 비교하세요.',
      uncertainty:
        '채용 수요와 필수 자격은 개별 공고 확인 전까지 미확인입니다.',
      development:
        '실제 공고의 업무 하나를 선택해 수행 사례와 결과를 연결하세요.',
      de: family.de,
      en: family.en,
    });
  }
  return { points, directions: directions.slice(0, 12) };
}

export function recommendation(job: Job, stale: boolean) {
  if (stale) return '경력 변경 후 재검토 필요';
  if (job.constraints.some((c) => c.status === 'gap'))
    return '필수 근무 조건 불일치';
  if (
    job.requirements.some(
      (r) =>
        r.kind === 'mandatory' &&
        job.reviews.find((v) => v.quote === r.quote)?.status === 'gap',
    )
  )
    return '향후 준비 대상 · 필수 요건 차이';
  if (
    !job.reviews.length ||
    job.constraints.some((c) => c.status === 'unknown') ||
    job.requirements.some(
      (r) =>
        r.kind === 'unclear' ||
        (r.kind === 'mandatory' &&
          job.reviews.find((v) => v.quote === r.quote)?.status !== 'met'),
    )
  )
    return '확인 필요';
  if (!job.reviews.some((r) => r.status === 'met' && r.evidenceIds.length))
    return '확인 필요';
  if (job.reviews.some((r) => r.status === 'gap' || r.status === 'partial'))
    return '도전 기회 · 연결된 근거로 지원을 준비하고 차이를 보완하세요';
  return '현재 지원 검토 · 연결된 근거와 공고 유효성을 확인하세요';
}
