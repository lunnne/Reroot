import { useMemo, useState } from 'react';
import { cvStateOf, placeholdersIn, type Lang } from '../shared/cv';
import {
  buildAnswer,
  checkAnswer,
  followUps,
  interviewExportable,
  isAchievementKind,
  planFor,
  rubric,
  starPlainText,
  starReadiness,
  type ILine,
  type Question,
  type StarDocument,
} from '../shared/interview';
import { LineRow, stateKo, reasonStaleKo } from './CvStudio';
import type { PanelProps } from './client';

/**
 * 면접 연습: 저장한 지원 건의 공고 요건, 내가 확정한 경력 기록, 내가 검토한 평가로 연습 질문을 만듭니다.
 * 질문은 일반적인 면접 연습용이며 실제로 나온다는 뜻이 아닙니다. 회사 정보를 추정하지 않습니다.
 * 답변은 내가 직접 쓰고, 확정한 경력 기록은 그대로 인용합니다. 점검표는 합격 가능성이나 준비 완료를 뜻하지 않습니다.
 * 마이크·녹음·외부 서비스는 없으며 아무것도 보내지 않습니다.
 */
const catKo: Record<string, string> = { motivation: '지원 동기', behavioral: '경험 사례', role: '직무 방식', language: '언어', gap: '차이·확인', employer: '내가 할 질문' };
const levelKo: Record<string, string> = { met: '충족', partial: '부분 충족', gap: '차이(내가 표시)', unknown: '아직 모름' };
const diffKo: Record<string, string> = { easy: '쉬움', medium: '보통', hard: '어려움' };
const missKo: Record<string, string> = {
  NO_CONFIRMED_EVIDENCE: '연결된 확정 경력 기록 없음', STAR_NARRATIVE: 'STAR 이야기는 내가 씀', RESULT: '결과는 내가 씀', OWNER_REASON: '내 이유는 내가 씀', GAP_NEXT_STEP: '다음 단계는 내가 씀',
};
const statusKo: Record<string, string> = { met: '충족', partly: '일부', open: '미흡', na: '해당 없음' };
const extraKo: Record<string, string> = { QUESTION_UNKNOWN: '이 질문은 현재 기록으로는 더 이상 만들어지지 않습니다.', REQUIREMENT_CHANGED: '요건이나 질문 종류가 바뀌었습니다.', INCONSISTENT: '저장된 근거 연결이 맞지 않습니다.' };
const reasonText = (r: string) => reasonStaleKo[r] ?? extraKo[r] ?? r;
const newId = () => 'own-' + crypto.randomUUID().slice(0, 8);
const blank = (): ILine => ({ id: newId(), text: '', origin: 'owner_edit', factIds: [], verified: false });
type Part = 'situation' | 'task' | 'action' | 'result' | 'reflection';
const partKo: Record<Part, string> = { situation: '상황(Situation)', task: '과제(Task)', action: '내가 한 행동(Action)', result: '결과(Result)', reflection: '메모·다음 단계' };
const rewrite = (id: string, t: string) => (l: ILine): ILine => (l.id === id ? { ...l, text: t, origin: 'owner_edit', verified: false, template: undefined } : l);

export function InterviewPractice({ state: journal, save, run }: PanelProps) {
  const cv = useMemo(() => cvStateOf(journal), [journal]);
  const istate = useMemo(() => ({ ...cv, applications: journal.applications }), [cv, journal.applications]);
  const [appId, setAppId] = useState('');
  const [lang, setLang] = useState<Lang>('de');
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<{ doc: StarDocument; baseSeq: number } | null>(null);
  const [outline, setOutline] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [copied, setCopied] = useState('');

  const app = journal.applications.find((a) => a.id === appId);
  const plan = useMemo(() => (appId ? planFor(istate, appId, lang) : undefined), [istate, appId, lang]);
  const q: Question | undefined = plan?.questions[Math.min(index, (plan?.questions.length ?? 1) - 1)];
  const versions = journal.interviewVersions.filter((v) => v.applicationId === appId && v.language === lang && q && v.questionId === q.id).sort((a, b) => a.seq - b.seq);
  const latestSeq = versions.reduce((n, v) => Math.max(n, v.seq), 0);
  const reviewed = [...versions].reverse().find((v) => v.reviewStatus === 'reviewed');
  const check = draft ? checkAnswer(draft.doc, istate) : null;
  const readiness = draft ? starReadiness(draft.doc, cv) : null;
  const revisit = useMemo(() => {
    const latest = new Map<string, (typeof journal.interviewVersions)[number]>();
    for (const v of journal.interviewVersions) if (v.applicationId === appId && v.language === lang) { const p = latest.get(v.questionId); if (!p || p.seq < v.seq) latest.set(v.questionId, v); }
    return [...latest.values()].filter((v) => v.document.revisit);
  }, [journal.interviewVersions, appId, lang]);

  const go = (n: number) => { setIndex(n); setDraft(null); setOutline(false); setFeedback(false); setCopied(''); };
  const start = () => {
    if (!q || !app) return;
    setDraft({ doc: buildAnswer(cv, { language: lang, question: q, applicationId: app.id, jobId: app.jobId }), baseSeq: latestSeq });
    setOutline(false); setFeedback(false);
  };
  const submit = (isReviewed: boolean) => {
    if (!draft) return;
    const d = draft.doc;
    run(async () => {
      await save({ action: 'interview_save', applicationId: d.applicationId, language: d.language, kind: 'star_answer', document: d, reviewed: isReviewed, expectedSeq: draft.baseSeq });
      setDraft({ doc: d, baseSeq: draft.baseSeq + 1 });
    });
  };
  const mapPart = (p: Part, fn: (ls: ILine[]) => ILine[]) => setDraft((x) => (x ? { ...x, doc: { ...x.doc, [p]: fn(x.doc[p]) } } : x));
  const confirmedFacts = journal.facts.filter((f) => f.mode === 'fact' && isAchievementKind(f.kind));
  const toggleEvidence = (id: string) =>
    setDraft((x) => {
      if (!x) return x;
      const has = x.doc.evidence.some((l) => l.factIds[0] === id);
      const f = confirmedFacts.find((y) => y.id === id);
      const evidence = has ? x.doc.evidence.filter((l) => l.factIds[0] !== id) : f && x.doc.evidence.length < 6 ? [...x.doc.evidence, { id: 'ev-' + id.slice(0, 8), text: f.text, origin: 'fact' as const, factIds: [id], verified: true }] : x.doc.evidence;
      return { ...x, doc: { ...x.doc, evidence } };
    });

  const exportOk = reviewed ? interviewExportable(reviewed) : null;
  const clean = reviewed && q ? starPlainText(reviewed.document, q.text) : '';
  const leftover = reviewed ? placeholdersIn(clean) : [];
  const [ack, setAck] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(clean); setCopied('복사했습니다.'); } catch { setCopied('복사하지 못했습니다. 아래 텍스트를 직접 선택해 복사해 주세요.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([clean + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `interview-${reviewed!.language}-v${reviewed!.seq}.txt`; a.click();
    URL.revokeObjectURL(url);
  };

  const d = draft?.doc;
  const fb = d ? rubric(d, cv) : null;
  return (
    <section className="cv-studio interview" aria-labelledby="int-heading">
      <div className="no-print">
        <h2 id="int-heading">면접 연습</h2>
        <p>
          저장한 지원 건의 <strong>공고 요건과 내가 확정한 경력 기록, 내가 검토한 평가</strong>로 연습 질문을 만듭니다.
          질문은 일반적인 연습용이며 <strong>실제 면접에서 나온다는 보장이 없고</strong> 회사에 대한 정보를 추정하지 않습니다. 모르는 요건은 “차이”가 아니라 “아직 모름”으로 따로 둡니다.
          답변(STAR)은 내가 직접 쓰고, 확정한 경력 기록은 그대로 인용합니다. 결과나 숫자, 직함, 자격을 만들어 내지 않으며 기대하는 결과는 “가설”로 표시합니다.
          점검표는 <strong>합격 가능성이나 준비 완료, 언어 능력의 인증이 아니며</strong>, 연습을 마쳐도 역량이 확인된 것은 아닙니다.
          <strong>마이크·녹음·외부 서비스 없이</strong> 이 기기 안에서만 동작하며 아무것도 보내지 않습니다.
        </p>
        <p>
          <label>지원 건{' '}
            <select value={appId} onChange={(e) => { setAppId(e.target.value); go(0); }}>
              <option value="">선택하세요</option>
              {journal.applications.map((a) => { const j = journal.jobs.find((x) => x.id === a.jobId); return <option key={a.id} value={a.id}>{j ? `${j.title} · ${j.company}` : a.id}</option>; })}
            </select>
          </label>{' '}
          <label>언어{' '}
            <select value={lang} onChange={(e) => { setLang(e.target.value as Lang); go(0); }}>
              <option value="de">독일어</option><option value="en">영어</option>
            </select>
          </label>
        </p>
        {journal.applications.length === 0 ? <p>저장한 지원 건이 없습니다. 공고를 저장하고 지원 건을 만들면 연습할 수 있습니다.</p> : null}
        {plan && q ? (
          <>
            <p role="status">질문 {Math.min(index, plan.questions.length - 1) + 1} / {plan.questions.length}</p>
            <section aria-label="연습 질문" className="record">
              <h3>
                <span lang={lang}>{q.text}</span>
              </h3>
              <p>
                <small>
                  {catKo[q.category]} · {q.origin === 'common' ? '일반 연습 질문' : '공고 요건에서 만든 질문'} · 면접에서 나온다는 보장 없음
                  {q.state ? ` · 내 평가: ${levelKo[q.state]}` : ''} · 난이도 {diffKo[q.difficulty]}(내 평가에 따른 휴리스틱)
                </small>
              </p>
              <p>{q.rationale}</p>
              {q.factIds.length ? <p><small>이 요건에 연결한 확정 경력 기록 {q.factIds.length}건</small></p> : null}
              {q.hypotheses.length ? (
                <ul>{q.hypotheses.map((h) => <li key={h.skillKey}><small>{h.label}: 내가 검토한 연결 가설이며 증거가 아닙니다.</small></li>)}</ul>
              ) : null}
              {q.missing.length ? <p><small>채울 것: {q.missing.map((m) => missKo[m] ?? m).join(', ')}</small></p> : null}
            </section>
            <p>
              <button type="button" disabled={index <= 0} onClick={() => go(index - 1)}>이전 질문</button>{' '}
              <button type="button" disabled={index >= plan.questions.length - 1} onClick={() => go(index + 1)}>다음 질문</button>{' '}
              {q.category !== 'employer' ? <button type="button" onClick={start}>이 질문에 답변 쓰기(새로 시작)</button> : null}{' '}
              <button type="button" aria-pressed={outline} onClick={() => setOutline((v) => !v)}>예시 개요 {outline ? '숨기기' : '보기'}</button>
            </p>
            {outline ? (
              q.outline.length ? <ul aria-label="예시 개요" lang={lang}>{q.outline.map((o) => <li key={o}>{o}</li>)}</ul> : <p>이 질문은 내가 면접관에게 하는 질문이라 답변 개요가 없습니다.</p>
            ) : null}
            {plan.conditions.length ? (
              <details>
                <summary>내가 정한 근무 조건(능력이 아닌 조건으로 따로 둠)</summary>
                <ul>{plan.conditions.map((c) => <li key={c.id}>{c.text}: {c.status === 'met' ? '충족' : c.status === 'gap' ? '맞지 않음' : '아직 모름'}</li>)}</ul>
              </details>
            ) : null}
            <ul aria-label="연습 안내">{plan.limits.map((l) => <li key={l}><small>{l}</small></li>)}</ul>
            {revisit.length ? (
              <section aria-label="다시 볼 질문">
                <h4>다시 볼 질문</h4>
                <ul>
                  {revisit.map((v) => {
                    const n = plan.questions.findIndex((x) => x.id === v.questionId);
                    return <li key={v.questionId}>{n >= 0 ? plan.questions[n]!.text : '(현재 기록으로는 만들어지지 않는 질문)'} {n >= 0 ? <button type="button" onClick={() => go(n)}>이동</button> : null}</li>;
                  })}
                </ul>
              </section>
            ) : null}
            {versions.length ? (
              <ul aria-label="답변 저장 버전">
                {versions.map((v) => (
                  <li key={v.id} className="record" data-state={v.state}>
                    버전 {v.seq} · {v.reviewStatus === 'reviewed' ? '검토 완료' : '초안'} · {stateKo[v.state]}
                    {v.state !== 'current' ? ` (${v.reasons.map(reasonText).join(' ')})` : ''}{' '}
                    <button type="button" onClick={() => { setDraft({ doc: v.document, baseSeq: latestSeq }); setFeedback(false); }}>열기</button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}

        {d ? (
          <>
            {check && !check.ok ? <p role="alert">이 답변은 현재 기록과 맞지 않습니다({reasonText(check.code)}). 새로 시작해 주세요. 저장할 수 없습니다.</p> : null}
            <section aria-label="STAR 답변 편집">
              <h4>STAR 답변 · {d.language === 'de' ? '독일어' : '영어'}</h4>
              {(['situation', 'task', 'action', 'result'] as const).map((p) => (
                <section key={p}>
                  <h5>{partKo[p]}</h5>
                  <ul>
                    {d[p].map((l) => (
                      <LineRow key={l.id} l={l} removable={d[p].length > 1}
                        onText={(t) => mapPart(p, (ls) => ls.map(rewrite(l.id, t)))}
                        onVerify={(v) => mapPart(p, (ls) => ls.map((x) => (x.id === l.id ? { ...x, verified: v } : x)))}
                        onRemove={() => mapPart(p, (ls) => ls.filter((x) => x.id !== l.id))} />
                    ))}
                    <li className="cv-line"><button type="button" className="quiet" onClick={() => mapPart(p, (ls) => [...ls, blank()])}>내 문장 추가</button></li>
                  </ul>
                </section>
              ))}
              <p>
                <label>결과의 성격{' '}
                  <select value={d.outcomeKind} onChange={(e) => setDraft((x) => (x ? { ...x, doc: { ...x.doc, outcomeKind: e.target.value as StarDocument['outcomeKind'] } } : x))}>
                    <option value="none">적지 않음</option>
                    <option value="reported">실제로 일어난 일(내가 보고)</option>
                    <option value="hypothesis">기대하는 결과(가설, 아직 일어나지 않음)</option>
                  </select>
                </label>
              </p>
              <section>
                <h5>{partKo.reflection}</h5>
                <ul>
                  {d.reflection.map((l) => (
                    <LineRow key={l.id} l={l} removable={d.reflection.length > 1}
                      onText={(t) => mapPart('reflection', (ls) => ls.map(rewrite(l.id, t)))}
                      onVerify={(v) => mapPart('reflection', (ls) => ls.map((x) => (x.id === l.id ? { ...x, verified: v } : x)))}
                      onRemove={() => mapPart('reflection', (ls) => ls.filter((x) => x.id !== l.id))} />
                  ))}
                </ul>
              </section>
              <fieldset>
                <legend>인용할 확정 경력 기록(비공개 근거: 깨끗한 텍스트에 들어가지 않음). 숫자·직함·자격 같은 개인 주장은 여기서 고른 근거에만 기댈 수 있고 공고 문구는 근거가 아닙니다. 목표·관심은 근거로 쓸 수 없습니다.</legend>
                {confirmedFacts.length === 0 ? <p>확정한 경력 기록이 없습니다.</p> : null}
                {confirmedFacts.map((f) => (
                  <label key={f.id} style={{ display: 'block' }}>
                    <input type="checkbox" checked={d.evidence.some((l) => l.factIds[0] === f.id)} onChange={() => toggleEvidence(f.id)} /> {f.text}
                  </label>
                ))}
              </fieldset>
              <p>
                <label><input type="checkbox" checked={d.revisit} onChange={(e) => setDraft((x) => (x ? { ...x, doc: { ...x.doc, revisit: e.target.checked } } : x))} /> 다시 볼 질문으로 표시</label>
              </p>
            </section>
            {readiness ? (
              <ul aria-label="저장 전 확인">
                <li>{readiness.unverified.length ? `확인하지 않은 직접 수정 문장 ${readiness.unverified.length}개` : '직접 수정한 문장은 모두 확인했습니다.'}</li>
                <li>{readiness.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${readiness.unsupported.length}개 (${readiness.unsupported.map((u) => u.claims.join('/')).join(', ')})` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(기계 검사).'}</li>
                <li>{readiness.placeholders.length ? `채워야 할 자리표시자 ${readiness.placeholders.length}개` : '자리표시자가 없습니다.'}</li>
                <li>{readiness.foreignLanguage.length ? `한국어 원문이 그대로 들어간 문장 ${readiness.foreignLanguage.length}개: 직접 번역해 주세요.` : '다른 언어 문장이 없습니다.'}</li>
              </ul>
            ) : null}
            <p>
              <button type="button" disabled={!check?.ok} onClick={() => submit(false)}>초안으로 저장(새 버전)</button>{' '}
              <button type="button" disabled={!check?.ok || !readiness?.ready} onClick={() => submit(true)}>검토 완료로 저장(새 버전)</button>{' '}
              <button type="button" aria-pressed={feedback} onClick={() => setFeedback((v) => !v)}>점검표 {feedback ? '숨기기' : '보기'}</button>
            </p>
            {feedback && fb ? (
              <section aria-label="점검표">
                <h4>점검표(연습용)</h4>
                <ul>{fb.criteria.map((c) => <li key={c.key}><strong>{c.label}</strong>: {statusKo[c.status]} — {c.detail}</li>)}</ul>
                <p><small>{fb.summary}</small></p>
                {followUps(d).length ? (
                  <>
                    <h5>이어서 받을 수 있는 질문(연습용, 실제 질문이 아님)</h5>
                    <ul lang={d.language}>{followUps(d).map((f) => <li key={f}>{f}</li>)}</ul>
                  </>
                ) : null}
              </section>
            ) : null}
            {readiness && !readiness.ready ? <p>검토 완료로 저장하려면 직접 수정한 문장을 확인하고, 근거에 없는 숫자·직함·자격을 빼 주세요.</p> : null}
          </>
        ) : null}

        {appId ? <h3>깨끗한 노트</h3> : null}
        {appId && !reviewed ? <p>이 질문에 검토 완료로 저장한 답변이 없습니다. 복사·내려받기는 검토 완료 버전만 대상으로 합니다.</p> : null}
        {reviewed && exportOk && !exportOk.ok ? (
          <p role="alert">가장 최근 검토 완료 버전이 현재 기록과 맞지 않습니다({reviewed.reasons.map(reasonText).join(' ')}). 새 버전을 만들고 다시 검토해 주세요.</p>
        ) : null}
        {reviewed && exportOk?.ok ? (
          <>
            <p>버전 {reviewed.seq}(검토 완료). 복사한 노트에는 근거 목록, 점검표, 출처 표시가 들어가지 않습니다.</p>
            {leftover.length ? (
              <p><label><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> 채워지지 않은 자리표시자 {leftover.length}개가 남아 있는 것을 알고 그대로 사용합니다.</label></p>
            ) : null}
            <p>
              <button type="button" disabled={leftover.length > 0 && !ack} onClick={() => { void copy(); }}>노트 복사</button>{' '}
              <button type="button" disabled={leftover.length > 0 && !ack} onClick={download}>.txt로 내려받기</button>{' '}
              <span role="status">{copied}</span>
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
