import { z } from 'zod';
import { assess, type Level } from './assessment';
import { trustedConnections } from './connections';
import { factText, languages, line, placeholdersIn, type CvState, type Lang } from './cv';
import { aspirationKinds, hasContact, hasInstructionLike, unsupportedClaims } from './identity';
import type { Job } from './journal';
import { conceptKeysIn, conceptLabel } from './market';
import { profileText, allProfileTemplates } from './profiles';
import { reviewProposedParagraphs } from './materials-proposal';

/**
 * S6.3: interview preparation for one saved application, and STAR practice answers. Deterministic
 * and offline: no model, no recording, no microphone, no third-party service, nothing sent.
 *
 * The question set is computed from the stored job requirements, the owner's current review and
 * the confirmed facts the owner linked, so it is never stored and never stale. Practice questions
 * are common interview practice, NOT a forecast of what an employer will ask; employer questions
 * are generic and contain no company facts. A gap and an unknown are different things and are never
 * merged. A connection the owner reviewed is a hypothesis, never proof. A STAR answer is the owner's
 * own narrative plus confirmed facts quoted verbatim; an outcome is "reported" or a "hypothesis" as
 * the owner chose, never invented. Feedback is a transparent checklist, not a readiness verdict,
 * a score or a hiring probability, and finishing practice establishes no competence.
 */
export const INTERVIEW_VERSION = 'interview-v1' as const;
export const MAX_QUESTIONS = 14;
export const MAX_INTERVIEW_VERSIONS = 50;
export const categories = ['motivation', 'behavioral', 'role', 'language', 'gap', 'employer'] as const;
export type Category = (typeof categories)[number];

// ---------------------------------------------------------------------------------------
// Fixed wording (recomputed by the validator, so a question or template line cannot drift)
// ---------------------------------------------------------------------------------------

type QKey = 'm_role' | 'm_transition' | 'behavioral' | 'role' | 'language' | 'gap' | 'e_onboarding' | 'e_team' | 'e_success';
const Q = {
  de: {
    m_role: (c: { role: string; company: string }) => `Warum interessieren Sie sich für die Stelle „${c.role}“ bei ${c.company}?`,
    m_transition: () => 'Was hat Sie zu dem Wechsel in diese Richtung bewogen, und was verbindet Ihre bisherige Erfahrung damit?',
    behavioral: (c: { quote: string }) => `In der Ausschreibung steht: „${c.quote}“. Schildern Sie ein konkretes Beispiel aus Ihrer Erfahrung dazu (Situation, Aufgabe, Handlung, Ergebnis).`,
    role: (c: { quote: string }) => `Die Ausschreibung nennt: „${c.quote}“. Wie gehen Sie dabei konkret vor, und welche Beispiele können Sie nennen?`,
    language: (c: { quote: string }) => `Die Ausschreibung nennt: „${c.quote}“. Wie belegen Sie Ihre Sprachkenntnisse in diesem Zusammenhang, ohne mehr zu behaupten, als Sie nachweisen können?`,
    gap: (c: { quote: string }) => `Die Ausschreibung nennt: „${c.quote}“. Dazu können Sie vielleicht noch keine Erfahrung nennen: Was wissen Sie bereits, was nicht, und wie würden Sie es lernen oder nachweisen?`,
    e_onboarding: () => 'Wie sieht die Einarbeitung in den ersten Wochen aus?',
    e_team: () => 'Wie ist das Team aufgebaut, mit dem ich zusammenarbeiten würde?',
    e_success: () => 'Woran würden Sie nach sechs Monaten erkennen, dass die Besetzung der Stelle gut gelaufen ist?',
  },
  en: {
    m_role: (c: { role: string; company: string }) => `Why are you interested in the position "${c.role}" at ${c.company}?`,
    m_transition: () => 'What led you to change direction, and what connects your previous experience with it?',
    behavioral: (c: { quote: string }) => `The posting says: "${c.quote}". Describe a concrete example from your experience (situation, task, action, result).`,
    role: (c: { quote: string }) => `The posting mentions: "${c.quote}". How do you approach this in practice, and what examples can you give?`,
    language: (c: { quote: string }) => `The posting mentions: "${c.quote}". How do you support your language skills here without claiming more than you can show?`,
    gap: (c: { quote: string }) => `The posting mentions: "${c.quote}". You may not have experience with this yet: what do you already know, what not, and how would you learn or demonstrate it?`,
    e_onboarding: () => 'What does onboarding look like in the first weeks?',
    e_team: () => 'How is the team I would work with set up?',
    e_success: () => 'After six months, how would you tell that hiring for this role went well?',
  },
} as const;
const OUTLINE: Record<Lang, Record<'S' | 'T' | 'A' | 'R' | 'G', string>> = {
  de: {
    S: 'Situation: Wann und wo war das? Nur Tatsachen, die Sie belegen können.',
    T: 'Aufgabe: Was war Ihre Verantwortung?',
    A: 'Handlung: Was haben Sie selbst getan (nicht das Team)? Nur tatsächlich genutzte Werkzeuge nennen.',
    R: 'Ergebnis: Was kam heraus? Nur Belegtes; sonst als Erwartung kennzeichnen. Keine Zahlen erfinden.',
    G: 'Lücke: Was wissen Sie noch nicht, und wie würden Sie es konkret lernen oder prüfen?',
  },
  en: {
    S: 'Situation: when and where was this? Only facts you can support.',
    T: 'Task: what was your responsibility?',
    A: 'Action: what did you do yourself (not the team)? Name only tools you really used.',
    R: 'Result: what came out of it? Only what is supported; otherwise mark it as an expectation. Do not invent numbers.',
    G: 'Gap: what do you not know yet, and how would you concretely learn or verify it?',
  },
};

/** Goals, interests and a stated transition are the owner's aspirations, never proof of an achievement. */
export const isAchievementKind = (kind: string) => !(aspirationKinds as readonly string[]).includes(kind);

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

export type Question = {
  id: string;
  category: Category;
  /** 'requirement': built around a stored requirement line. 'common': generic practice, no company fact. */
  origin: 'common' | 'requirement';
  text: string;
  requirementRef: { quote: string; kind: 'mandatory' | 'preferred' } | null;
  /** The owner's current assessment of the requirement. gap and unknown stay apart. */
  state: Level | null;
  /** Confirmed facts the owner linked to this requirement in the job review. */
  factIds: string[];
  /** Owner-reviewed connections: hypotheses only, never evidence. */
  hypotheses: Array<{ skillKey: string; label: string; factIds: string[] }>;
  difficulty: 'easy' | 'medium' | 'hard';
  rationale: string;
  outline: string[];
  missing: string[];
};
export type InterviewPlan = {
  version: typeof INTERVIEW_VERSION;
  language: Lang;
  applicationId: string;
  jobId: string;
  questions: Question[];
  /** The owner's own job conditions (location, hours, ...). Not abilities; never turned into questions. */
  conditions: Array<{ id: string; text: string; status: 'met' | 'gap' | 'unknown' }>;
  limits: string[];
};

const textOf = (key: QKey, lang: Lang, c: { role?: string; company?: string; quote?: string }) =>
  (Q[lang][key] as (x: { role: string; company: string; quote: string }) => string)({ role: c.role ?? '', company: c.company ?? '', quote: c.quote ?? '' });
const LANGUAGE_KEYS = ['german', 'english'];
const rank: Record<Level, number> = { gap: 0, unknown: 1, partial: 2, met: 3 };

export function buildPlan(state: CvState, opts: { language: Lang; job: Job; applicationId: string }): InterviewPlan {
  const { language: lang, job } = opts;
  const a = assess(job, state.facts, state.profileKey, state.profileRevision);
  const trusted = state.connectionState && state.connections ? trustedConnections(state.connections, state.connectionState) : [];
  const ctx = { role: job.title, company: job.company };
  const out: Question[] = [];
  const q = (p: Omit<Question, 'text' | 'id'> & { key: QKey; seed: string }): Question => {
    const { key, seed, ...rest } = p;
    return { ...rest, id: `q-${hash(seed)}`, text: textOf(key, lang, { ...ctx, quote: rest.requirementRef?.quote }) };
  };
  out.push(q({
    key: 'm_role', seed: 'm_role', category: 'motivation', origin: 'common', requirementRef: null, state: null, factIds: [], hypotheses: [],
    difficulty: 'medium', rationale: '일반 연습 질문입니다. 지원 동기는 내가 직접 쓰며 추측으로 채우지 않습니다.', outline: [OUTLINE[lang].S, OUTLINE[lang].A], missing: ['OWNER_REASON'],
  }));
  out.push(q({
    key: 'm_transition', seed: 'm_transition', category: 'motivation', origin: 'common', requirementRef: null, state: null, factIds: [], hypotheses: [],
    difficulty: 'medium', rationale: '일반 연습 질문입니다. 전환 이유는 내 말로만 쓰며 민감한 특성을 추정하지 않습니다.', outline: [OUTLINE[lang].S, OUTLINE[lang].A, OUTLINE[lang].R], missing: ['OWNER_REASON'],
  }));
  const items = [
    ...a.mandatory.map((i) => ({ i, kind: 'mandatory' as const })),
    ...a.preferred.map((i) => ({ i, kind: 'preferred' as const })),
  ];
  const ordered = [...items.filter((x) => x.kind === 'mandatory'), ...items.filter((x) => x.kind === 'preferred').slice(0, 2)]
    .sort((x, y) => (x.kind === y.kind ? rank[x.i.state] - rank[y.i.state] : x.kind === 'mandatory' ? -1 : 1))
    .slice(0, 8);
  for (const { i, kind } of ordered) {
    const keys = conceptKeysIn(i.quote);
    const evidenceIds = i.evidence.map((e) => e.id);
    const withEvidence = (i.state === 'met' || i.state === 'partial') && evidenceIds.length > 0;
    const category: Category = withEvidence
      ? keys.some((k) => LANGUAGE_KEYS.includes(k)) ? 'language' : keys.length ? 'role' : 'behavioral'
      : keys.some((k) => LANGUAGE_KEYS.includes(k)) && i.state !== 'gap' && i.state !== 'unknown' ? 'language' : 'gap';
    const key: QKey = category === 'gap' ? 'gap' : category === 'language' ? 'language' : category === 'role' ? 'role' : 'behavioral';
    const hyp = trusted
      .filter((c) => c.target.kind === 'job' && c.target.jobId === job.id && c.target.quote === i.quote)
      .map((c) => ({ skillKey: c.skillKey, label: conceptLabel(c.skillKey) ?? c.skillKey, factIds: c.evidence.map((e) => e.factId).slice(0, 4) }))
      .filter((h) => h.factIds.length > 0);
    out.push(q({
      key, seed: `${kind}:${i.quote}`, category, origin: 'requirement', requirementRef: { quote: i.quote, kind }, state: i.state, factIds: evidenceIds.slice(0, 6), hypotheses: hyp,
      difficulty: i.state === 'met' ? 'easy' : i.state === 'partial' ? 'medium' : 'hard',
      rationale: `공고 요건(${kind === 'mandatory' ? '필수' : '우대'})에서 만든 질문입니다. 내 현재 평가는 ${{ met: '충족', partial: '부분 충족', gap: '차이(내가 표시)', unknown: '아직 모름' }[i.state]}입니다. ${i.state === 'unknown' ? '모름은 차이가 아니며 먼저 확인이 필요합니다.' : ''}`.trim(),
      outline: category === 'gap' ? [OUTLINE[lang].G, OUTLINE[lang].A] : [OUTLINE[lang].S, OUTLINE[lang].T, OUTLINE[lang].A, OUTLINE[lang].R],
      missing: category === 'gap' ? (evidenceIds.length ? [] : ['NO_CONFIRMED_EVIDENCE', 'GAP_NEXT_STEP']) : ['STAR_NARRATIVE', 'RESULT'],
    }));
  }
  for (const key of ['e_onboarding', 'e_team', 'e_success'] as const)
    out.push(q({
      key, seed: key, category: 'employer', origin: 'common', requirementRef: null, state: null, factIds: [], hypotheses: [], difficulty: 'easy',
      rationale: '면접관에게 물어볼 수 있는 일반 질문입니다. 회사에 대한 사실을 담고 있지 않습니다.', outline: [], missing: [],
    }));
  return {
    version: INTERVIEW_VERSION,
    language: lang,
    applicationId: opts.applicationId,
    jobId: job.id,
    questions: out.slice(0, MAX_QUESTIONS),
    conditions: a.conditions,
    limits: [
      '연습 질문은 일반적인 면접 연습용이며 실제로 나온다는 뜻이 아닙니다. 회사에 대한 정보를 추정하지 않습니다.',
      '난이도는 내 평가에 따른 휴리스틱일 뿐입니다. 연결 가설은 내가 검토한 가설이며 증거가 아닙니다.',
      '피드백은 점검표이며 합격 가능성이나 준비 완료를 뜻하지 않습니다. 연습을 마쳐도 역량이 확인된 것은 아닙니다.',
    ],
  };
}

// ---------------------------------------------------------------------------------------
// STAR answer
// ---------------------------------------------------------------------------------------

export const interviewTemplateKeys = ['i_gap_next', 'i_reflection'] as const;
export const allInterviewTemplates = [...allProfileTemplates, ...interviewTemplateKeys] as const;
type InterviewTemplate = (typeof allInterviewTemplates)[number];
const I = {
  de: { gap: '[Nächster Schritt: Was wissen Sie noch nicht, und wie lernen oder prüfen Sie es konkret?]', reflection: '[Notiz: Was würden Sie beim nächsten Mal anders sagen?]' },
  en: { gap: '[Next step: what do you not know yet, and how will you learn or verify it concretely?]', reflection: '[Note: what would you say differently next time?]' },
} as const;
export const interviewText = (key: InterviewTemplate, lang: Lang): string =>
  key === 'i_gap_next' ? I[lang].gap : key === 'i_reflection' ? I[lang].reflection : profileText(key, lang);

export const iLine = line.extend({ template: z.enum(allInterviewTemplates).optional() });
export type ILine = z.infer<typeof iLine>;
const part = z.array(iLine).min(1).max(4);

export const starDocument = z.strictObject({
  version: z.literal(INTERVIEW_VERSION),
  type: z.literal('star_answer'),
  language: z.enum(languages),
  applicationId: z.uuid(),
  jobId: z.uuid(),
  questionId: z.string().min(1).max(60),
  category: z.enum(categories),
  requirementRef: z.strictObject({ quote: z.string().min(1).max(2000), kind: z.enum(['mandatory', 'preferred']) }).nullable(),
  situation: part,
  task: part,
  action: part,
  result: part,
  /** reported: the owner states this happened. hypothesis: an expectation, not an outcome. none: not stated. */
  outcomeKind: z.enum(['reported', 'hypothesis', 'none']),
  /** Confirmed facts the owner selected as evidence, verbatim. Private: kept out of the clean notes. */
  evidence: z.array(iLine).max(6),
  reflection: z.array(iLine).max(3),
  revisit: z.boolean(),
});
export type StarDocument = z.infer<typeof starDocument>;

const tpl = (id: string, key: InterviewTemplate, lang: Lang): ILine => ({ id, text: interviewText(key, lang), origin: 'template', template: key, factIds: [], verified: true });
export const starLines = (d: StarDocument): ILine[] => [...d.situation, ...d.task, ...d.action, ...d.result, ...d.evidence, ...d.reflection];

export function buildAnswer(state: CvState, opts: { language: Lang; question: Question; applicationId: string; jobId: string; factIds?: string[] }): StarDocument {
  const { language: lang, question } = opts;
  const ids = (opts.factIds ?? question.factIds).slice(0, 6);
  const evidence = ids.flatMap((id, n) => {
    const f = state.facts.find((x) => x.id === id && x.mode === 'fact' && isAchievementKind(x.kind));
    return f ? [{ id: `ev-${n + 1}`, text: f.text, origin: 'fact' as const, factIds: [f.id], verified: true }] : [];
  });
  return {
    version: INTERVIEW_VERSION,
    type: 'star_answer',
    language: lang,
    applicationId: opts.applicationId,
    jobId: opts.jobId,
    questionId: question.id,
    category: question.category,
    requirementRef: question.requirementRef,
    situation: [tpl('situation', 'c_situation', lang)],
    task: [tpl('task', 'c_task', lang)],
    action: [tpl('action', 'c_action', lang)],
    result: [tpl('result', 'c_result', lang)],
    outcomeKind: 'none',
    evidence,
    reflection: [tpl('reflection', question.category === 'gap' ? 'i_gap_next' : 'i_reflection', lang)],
    revisit: false,
  };
}

export type InterviewRejection =
  | 'INVALID_SHAPE' | 'UNKNOWN_APPLICATION' | 'UNKNOWN_JOB' | 'QUESTION_UNKNOWN' | 'REQUIREMENT_CHANGED' | 'FOREIGN_FACT'
  | 'UNCONFIRMED_FACT' | 'FACT_TEXT_CHANGED' | 'TEMPLATE_CHANGED' | 'INSTRUCTION_LIKE' | 'DUPLICATE_ID' | 'EVIDENCE_INVALID';

export type InterviewState = CvState & { applications: Array<{ id: string; jobId: string }> };

export function planFor(state: InterviewState, applicationId: string, language: Lang): InterviewPlan | undefined {
  const app = state.applications.find((a) => a.id === applicationId);
  const job = app && state.jobs.find((j) => j.id === app.jobId);
  return app && job ? buildPlan(state, { language, job, applicationId }) : undefined;
}

/** Hard validity against the owner's CURRENT records. Owner wording is checked by `starReadiness`. */
export function checkAnswer(raw: unknown, state: InterviewState): { ok: true; document: StarDocument } | { ok: false; code: InterviewRejection } {
  const parsed = starDocument.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  const d = parsed.data;
  const no = (code: InterviewRejection) => ({ ok: false as const, code });
  const app = state.applications.find((a) => a.id === d.applicationId);
  if (!app) return no('UNKNOWN_APPLICATION');
  if (app.jobId !== d.jobId || !state.jobs.some((j) => j.id === d.jobId)) return no('UNKNOWN_JOB');
  const plan = planFor(state, d.applicationId, d.language)!;
  const question = plan.questions.find((x) => x.id === d.questionId);
  if (!question) return no('QUESTION_UNKNOWN');
  if (JSON.stringify(question.requirementRef) !== JSON.stringify(d.requirementRef) || question.category !== d.category) return no('REQUIREMENT_CHANGED');
  const ls = starLines(d);
  if (new Set(ls.map((l) => l.id)).size !== ls.length) return no('DUPLICATE_ID');
  for (const l of ls) {
    if (hasInstructionLike(l.text)) return no('INSTRUCTION_LIKE');
    for (const id of l.factIds) {
      const f = state.facts.find((x) => x.id === id);
      if (!f) return no('FOREIGN_FACT');
      if (f.mode !== 'fact') return no('UNCONFIRMED_FACT');
      if (!isAchievementKind(f.kind)) return no('EVIDENCE_INVALID');
      if (l.origin === 'fact' && (l.factIds.length !== 1 || f.text !== l.text)) return no('FACT_TEXT_CHANGED');
    }
    if (l.origin === 'fact' && l.factIds.length !== 1) return no('FACT_TEXT_CHANGED');
    if (l.origin === 'template' && (!l.template || l.text !== interviewText(l.template, d.language))) return no('TEMPLATE_CHANGED');
  }
  if (d.evidence.some((l) => l.origin !== 'fact')) return no('EVIDENCE_INVALID');
  return { ok: true, document: d };
}

export type StarReadiness = {
  ready: boolean;
  unverified: string[];
  unsupported: Array<{ lineId: string; claims: string[] }>;
  placeholders: string[];
  foreignLanguage: string[];
  identifiers: string[];
};
const HANGUL = /[가-힣]/u;
export function starReadiness(d: StarDocument, state: CvState): StarReadiness {
  // Personal claims may only rest on the evidence the owner selected for this answer (shown in the
  // editor). The vacancy's requirement wording, title and company are employer context and are never
  // a source for a personal number, title or credential, and facts cited elsewhere do not count.
  const sources = d.evidence.flatMap((l) => l.factIds.map((id) => state.facts.find((x) => x.id === id)).flatMap((f) => (f && f.mode === 'fact' && isAchievementKind(f.kind) ? [factText(f)] : []))).join('\n');
  const job = state.jobs.find((j) => j.id === d.jobId);
  // Only a motivation answer may name the target company and role (as the target, not as a past title).
  const context = d.category === 'motivation' ? [job?.company ?? '', job?.title ?? ''].filter(Boolean) : [];
  const out: StarReadiness = { ready: true, unverified: [], unsupported: [], placeholders: [], foreignLanguage: [], identifiers: [] };
  for (const l of starLines(d)) {
    out.placeholders.push(...placeholdersIn(l.text));
    if (l.origin === 'owner_edit') {
      if (!l.verified) out.unverified.push(l.id);
      const claims = unsupportedClaims(context.reduce((t, c) => t.split(c).join(' '), l.text), sources);
      if (claims.length) out.unsupported.push({ lineId: l.id, claims });
      if (hasContact(l.text)) out.identifiers.push(l.id);
    }
    if (l.origin !== 'template' && HANGUL.test(l.text)) out.foreignLanguage.push(l.id);
  }
  out.ready = out.unverified.length === 0 && out.unsupported.length === 0;
  return out;
}

// ---------------------------------------------------------------------------------------
// Rubric: transparent deterministic criteria. A checklist, not a score or a verdict.
// ---------------------------------------------------------------------------------------

export type Criterion = { key: 'evidence' | 'star' | 'result' | 'relevance' | 'claims' | 'gap'; label: string; status: 'met' | 'partly' | 'open' | 'na'; detail: string };
const written = (ls: ILine[]) => ls.some((l) => l.origin !== 'template' && l.text.trim() !== '' && placeholdersIn(l.text).length === 0);

export function rubric(d: StarDocument, state: CvState): { criteria: Criterion[]; summary: string } {
  const r = starReadiness(d, state);
  const c: Criterion[] = [];
  c.push({
    key: 'evidence', label: '근거의 구체성',
    status: d.evidence.length ? 'met' : 'open',
    detail: d.evidence.length ? `확정한 경력 기록 ${d.evidence.length}건을 그대로 인용했습니다.` : '인용한 확정 경력 기록이 없습니다. 이야기가 구체적인지 스스로 확인해 보세요.',
  });
  if (d.category === 'gap') {
    const next = written(d.reflection);
    c.push({ key: 'gap', label: '솔직한 차이와 다음 단계', status: next ? 'met' : 'open', detail: next ? '아직 모르는 것과 배우거나 확인할 방법을 적었습니다.' : '아직 모르는 것과 구체적인 배우기·확인 방법을 적어 보세요.' });
  } else {
    const parts = [d.situation, d.task, d.action, d.result];
    const done = parts.filter(written).length;
    c.push({ key: 'star', label: 'STAR 구성', status: done === 4 ? 'met' : done > 0 ? 'partly' : 'open', detail: `상황·과제·행동·결과 중 내가 직접 쓴 항목 ${done}/4` });
    c.push({
      key: 'result', label: '결과',
      status: d.outcomeKind === 'reported' && written(d.result) ? 'met' : d.outcomeKind === 'hypothesis' ? 'partly' : 'open',
      detail: d.outcomeKind === 'reported' ? '내가 보고한 결과입니다(근거가 있는 것만 적었는지 확인하세요).' : d.outcomeKind === 'hypothesis' ? '기대하는 결과이며 실제로 일어난 결과가 아닙니다.' : '결과를 적지 않았습니다. 없으면 없다고 말하는 편이 안전합니다.',
    });
  }
  if (d.requirementRef) {
    const want = conceptKeysIn(d.requirementRef.quote);
    const own = [...d.situation, ...d.task, ...d.action, ...d.result].filter((l) => l.origin !== 'template').map((l) => l.text);
    const have = new Set(conceptKeysIn([...own, ...d.evidence.map((l) => l.text)].join('\n')));
    const hit = want.filter((k) => have.has(k));
    c.push({
      key: 'relevance', label: '요건과의 관련성(단어 겹침)',
      status: want.length === 0 ? 'na' : hit.length ? 'met' : 'open',
      detail: want.length === 0 ? '이 요건에는 비교할 개념이 없어 판단하지 않았습니다.' : hit.length ? `겹치는 개념: ${hit.map((k) => conceptLabel(k) ?? k).join(', ')}` : '답변에 요건과 겹치는 개념이 없습니다. 관련성을 직접 확인해 보세요.',
    });
  }
  c.push({ key: 'claims', label: '근거 없는 주장', status: r.unsupported.length ? 'open' : 'met', detail: r.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${r.unsupported.length}개` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(단어 표면 검사).' });
  const m = c.filter((x) => x.status === 'met').length;
  const n = c.filter((x) => x.status !== 'na').length;
  return { criteria: c, summary: `점검 항목 ${n}개 중 ${m}개 충족. 연습용 점검표이며 합격 가능성이나 준비 완료, 언어 능력의 인증이 아닙니다.` };
}

// ---------------------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------------------

export type InterviewBasis = { profileKey: string; profileRevision: number; job: { id: string; reviewRevision: number }; questionId: string };
export function interviewBasisOf(d: StarDocument, state: CvState): InterviewBasis {
  const job = state.jobs.find((j) => j.id === d.jobId);
  return { profileKey: state.profileKey, profileRevision: state.profileRevision, job: { id: d.jobId, reviewRevision: job?.reviewRevision ?? 0 }, questionId: d.questionId };
}
export type InterviewVersionState = { state: 'current' } | { state: 'stale' | 'invalid'; reasons: string[] };
export function interviewVersionState(d: StarDocument, pinned: InterviewBasis, state: InterviewState): InterviewVersionState {
  const now = interviewBasisOf(d, state);
  const changed: string[] = [];
  if (now.profileKey !== pinned.profileKey || now.profileRevision !== pinned.profileRevision) changed.push('PROFILE_CHANGED');
  if (JSON.stringify(now.job) !== JSON.stringify(pinned.job)) changed.push('JOB_REVIEW_CHANGED');
  const check = checkAnswer(d, state);
  if (changed.length) return { state: 'stale', reasons: check.ok ? changed : [...changed, check.code] };
  if (!check.ok) return { state: 'invalid', reasons: [check.code] };
  return { state: 'current' };
}
export const storedInterview = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid(),
  language: z.enum(languages),
  questionId: z.string(),
  seq: z.int().positive(),
  reviewStatus: z.enum(['draft', 'reviewed']),
  document: starDocument,
  basis: z.unknown(),
  createdRevision: z.int().positive(),
  createdAt: z.string(),
  state: z.enum(['current', 'stale', 'invalid']),
  reasons: z.array(z.string()),
});
export type StoredInterview = z.infer<typeof storedInterview>;
export function interviewExportable(v: StoredInterview): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  if (v.reviewStatus !== 'reviewed') reasons.push('NOT_REVIEWED');
  if (v.state !== 'current') reasons.push('NOT_CURRENT');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

/** Clean notes: the question and the owner's answer parts. No evidence list, provenance or feedback. */
export function starPlainText(d: StarDocument, question: string): string {
  const lab = d.language === 'de'
    ? { s: 'Situation', t: 'Aufgabe', a: 'Handlung', r: d.outcomeKind === 'hypothesis' ? 'Erwartetes Ergebnis (Annahme, noch nicht eingetreten)' : d.outcomeKind === 'none' ? 'Ergebnis (nicht angegeben)' : 'Ergebnis', n: 'Notiz' }
    : { s: 'Situation', t: 'Task', a: 'Action', r: d.outcomeKind === 'hypothesis' ? 'Expected result (assumption, has not happened)' : d.outcomeKind === 'none' ? 'Result (not stated)' : 'Result', n: 'Note' };
  const join = (ls: ILine[]) => ls.map((l) => l.text).join(' ');
  return [question, `${lab.s}\n${join(d.situation)}`, `${lab.t}\n${join(d.task)}`, `${lab.a}\n${join(d.action)}`, `${lab.r}\n${join(d.result)}`, d.reflection.length ? `${lab.n}\n${join(d.reflection)}` : '']
    .filter(Boolean)
    .join('\n\n');
}

/** Disabled semantic drafting contract: no route, key, fetch or budget call. Proposals become unverified edits only. */
export const INTERVIEW_LIVE_ENABLED = false as boolean;
export const interviewProposal = z.strictObject({
  language: z.enum(languages),
  questionId: z.string().min(1).max(60),
  paragraphs: z
    .array(z.strictObject({ lines: z.array(z.strictObject({ text: z.string().min(1).max(1200), factIds: z.array(z.uuid()).min(1).max(4) })).min(1).max(4) }))
    .min(1)
    .max(5),
});
export function reviewInterviewProposal(raw: unknown, facts: import('./journal').Fact[]) {
  const parsed = interviewProposal.safeParse(raw);
  if (!parsed.success) return { ok: false as const, code: 'INVALID_SHAPE' as const };
  return reviewProposedParagraphs(parsed.data.paragraphs, facts);
}
export function requestInterviewProposal(): { ok: false; code: 'DISABLED' } {
  return { ok: false, code: 'DISABLED' };
}

/** Fixed follow-up questions an interviewer might plausibly ask, chosen only from what the answer leaves open. Practice, not a forecast. */
const FOLLOW: Record<Lang, Record<'evidence' | 'result' | 'own' | 'gap', string>> = {
  de: {
    evidence: 'Woran könnten Sie das konkret belegen (Beispiel, Dokument, Referenz)?',
    result: 'Was war das Ergebnis, und woran haben Sie es gemerkt?',
    own: 'Was genau war Ihr eigener Beitrag?',
    gap: 'Wie würden Sie in den ersten Wochen damit anfangen, diese Lücke zu schließen?',
  },
  en: {
    evidence: 'What could you point to as concrete proof (an example, a document, a reference)?',
    result: 'What was the result, and how did you notice it?',
    own: 'What exactly was your own contribution?',
    gap: 'How would you start closing this gap in the first weeks?',
  },
};
export function followUps(d: StarDocument): string[] {
  const t = FOLLOW[d.language];
  const out: string[] = [];
  if (d.category === 'gap') out.push(t.gap);
  if (d.evidence.length === 0) out.push(t.evidence);
  if (d.category !== 'gap' && !written(d.result)) out.push(t.result);
  if (d.category !== 'gap' && !written(d.action)) out.push(t.own);
  return out.slice(0, 3);
}
