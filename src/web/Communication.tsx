import { useMemo, useState } from 'react';
import { cvStateOf, placeholdersIn, type Lang } from '../shared/cv';
import {
  INTERVAL_MAX,
  INTERVAL_MIN,
  buildCommunication,
  checkCommunication,
  commExportable,
  commPlainText,
  commReadiness,
  communicationTypes,
  isAchievementKind,
  suggestFollowUp,
  type CLine,
  type CommDocument,
  type CommEvents,
  type CommType,
} from '../shared/communication';
import { LineRow, stateKo, reasonStaleKo } from './CvStudio';
import type { PanelProps } from './client';

/**
 * 후속·감사 메일: 저장한 지원 건에 대한 지원 후 후속 문의, 면접 후 감사 메일, 면접 후 진행 상황 문의 초안.
 * 지원 날짜는 지원 기록 또는 내가 입력한 값입니다. 면접 날짜·참석·답장 수신은 기록에 필드가 없어 내가 직접 알려 줄 때만 사용합니다
 * (“면접” 상태는 참석했다는 뜻이 아닙니다). 받는 사람의 이름·이메일은 내가 입력한 값입니다.
 * 이 화면은 메일을 보내거나 예약하거나 알림·캘린더를 만들지 않습니다.
 */
const typeKo: Record<CommType, string> = { application_follow_up: '지원 후 후속 문의', interview_thank_you: '면접 후 감사 메일', status_inquiry: '면접 후 진행 상황 문의' };
const unknownKo: Record<string, string> = {
  APPLIED_DATE: '지원 날짜를 모릅니다(본문에 [자리표시자]로 남음).', NOT_APPLIED: '이 지원 건은 아직 “지원함”으로 기록되지 않았습니다. 지원 날짜를 직접 입력하기 전에는 검토 완료로 저장할 수 없습니다.',
  INTERVIEW_ATTENDED: '면접에 참석했는지 모릅니다. 직접 “참석했습니다”를 선택하기 전에는 검토 완료로 저장할 수 없습니다.', INTERVIEW_DATE: '면접 날짜를 모릅니다(본문에 [자리표시자]로 남음).',
  SENDER_NAME: '보내는 사람 이름이 없습니다. 마스터 기록의 인적 사항에 이름을 추가하세요.', RECIPIENT: '받는 사람 이름·이메일이 없습니다. 일반 인사말을 쓰며 추정하지 않습니다.',
};
const blockerKo: Record<string, string> = { NOT_APPLIED: '아직 지원함으로 기록되지 않은 지원 건입니다.', NOT_ATTENDED: '면접 참석을 직접 확인하지 않았습니다.' };
const extraKo: Record<string, string> = {
  EVENT_CHANGED: '지원 기록의 날짜·상태가 바뀌었습니다.', EVENT_INVALID: '날짜가 올바르지 않거나 미래입니다.', TARGET_CHANGED: '공고의 회사·직무가 바뀌었습니다.', HEADER_CHANGED: '보내는 사람 정보가 바뀌었습니다.',
  APPLICATION_CHANGED: '지원 건의 상태나 날짜가 바뀌었습니다.', RECIPIENT_INVALID: '받는 사람 입력이 올바르지 않습니다.', STRUCTURE_CHANGED: '필수 구성이 바뀌었습니다.', HIGHLIGHT_INVALID: '대화 메모 형식이 올바르지 않습니다.', INCONSISTENT: '저장된 근거 연결이 맞지 않습니다.',
};
const reasonText = (r: string) => reasonStaleKo[r] ?? extraKo[r] ?? r;
const newId = () => 'own-' + crypto.randomUUID().slice(0, 8);
const rewrite = (id: string, t: string) => (l: CLine): CLine => (l.id === id ? { ...l, text: t, origin: 'owner_edit', verified: false, template: undefined } : l);
const blank = (): CLine => ({ id: newId(), text: '', origin: 'owner_edit', factIds: [], verified: false });

export function Communication({ state: journal, save, run }: PanelProps) {
  const cv = useMemo(() => cvStateOf(journal), [journal]);
  const cstate = useMemo(() => ({ ...cv, applications: journal.applications }), [cv, journal.applications]);
  const [appId, setAppId] = useState('');
  const [type, setType] = useState<CommType>('application_follow_up');
  const [lang, setLang] = useState<Lang>('de');
  const [draft, setDraft] = useState<{ doc: CommDocument; baseSeq: number } | null>(null);
  const [unknowns, setUnknowns] = useState<string[]>([]);
  const [limits, setLimits] = useState<string[]>([]);
  const [interval, setIntervalDays] = useState(7);
  const [copied, setCopied] = useState('');
  const [ack, setAck] = useState(false);
  // Owner statements used when (re)building. Session-only until saved with the draft.
  const [appliedOn, setAppliedOn] = useState('');
  const [interviewStatus, setInterviewStatus] = useState<'unknown' | 'planned' | 'attended'>('unknown');
  const [interviewDate, setInterviewDate] = useState('');
  const [replyOn, setReplyOn] = useState('');
  const [recipName, setRecipName] = useState('');
  const [recipEmail, setRecipEmail] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const app = journal.applications.find((a) => a.id === appId);
  const job = app && journal.jobs.find((j) => j.id === app.jobId);
  const versions = journal.communicationVersions.filter((v) => v.applicationId === appId && v.language === lang && v.kind === type).sort((a, b) => a.seq - b.seq);
  const latestSeq = versions.reduce((n, v) => Math.max(n, v.seq), 0);
  const reviewed = [...versions].reverse().find((v) => v.reviewStatus === 'reviewed');
  const check = draft ? checkCommunication(draft.doc, cstate) : null;
  const readiness = draft ? commReadiness(draft.doc, cstate) : null;
  const facts = journal.facts.filter((f) => f.mode === 'fact' && isAchievementKind(f.kind));

  const build = () => {
    if (!app) return;
    const events: Partial<CommEvents> = {
      appliedOn: appliedOn ? { date: appliedOn, source: 'owner' } : { date: null, source: 'unknown' },
      interview: { date: interviewDate || null, status: interviewStatus === 'unknown' ? 'unknown' : interviewStatus },
      replyReceivedOn: replyOn || null,
    };
    if (interviewStatus === 'unknown') events.interview = { date: null, status: 'unknown' };
    const b = buildCommunication(cstate, { type, language: lang, applicationId: app.id, events, recipient: { name: recipName.trim(), email: recipEmail.trim() }, factIds: picked });
    if (!b) return;
    setDraft({ doc: b.document, baseSeq: latestSeq });
    setUnknowns(b.unknowns.map((u) => u.code));
    setLimits(b.limits);
    setAck(false); setCopied('');
  };
  const submit = (isReviewed: boolean) => {
    if (!draft) return;
    const d = draft.doc;
    run(async () => {
      await save({ action: 'communication_save', applicationId: d.applicationId, language: d.language, kind: d.type, document: d, reviewed: isReviewed, expectedSeq: draft.baseSeq });
      setDraft({ doc: d, baseSeq: draft.baseSeq + 1 });
    });
  };
  const patch = (fn: (d: CommDocument) => CommDocument) => setDraft((x) => (x ? { ...x, doc: fn(x.doc) } : x));
  const verify = (id: string, v: boolean) => patch((d) => ({
    ...d,
    subject: d.subject.id === id ? { ...d.subject, verified: v } : d.subject,
    greeting: d.greeting.id === id ? { ...d.greeting, verified: v } : d.greeting,
    body: d.body.map((l) => (l.id === id ? { ...l, verified: v } : l)),
    highlights: d.highlights.map((l) => (l.id === id ? { ...l, verified: v } : l)),
    closing: d.closing.id === id ? { ...d.closing, verified: v } : d.closing,
  }));
  const edit = (id: string, t: string) => patch((d) => ({
    ...d,
    subject: rewrite(id, t)(d.subject),
    greeting: rewrite(id, t)(d.greeting),
    body: d.body.map(rewrite(id, t)),
    highlights: d.highlights.map(rewrite(id, t)),
    closing: rewrite(id, t)(d.closing),
  }));

  const exportOk = reviewed ? commExportable(reviewed) : null;
  const clean = reviewed ? commPlainText(reviewed.document) : '';
  const leftover = reviewed ? placeholdersIn(clean) : [];
  const copy = async () => {
    try { await navigator.clipboard.writeText(clean); setCopied('복사했습니다.'); } catch { setCopied('복사하지 못했습니다. 아래 텍스트를 직접 선택해 복사해 주세요.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([clean + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${reviewed!.kind}-${reviewed!.language}-v${reviewed!.seq}.txt`; a.click();
    URL.revokeObjectURL(url);
  };
  const baseDate = draft ? (draft.doc.type === 'application_follow_up' ? draft.doc.events.appliedOn.date : draft.doc.events.interview.date) : null;
  const suggestion = suggestFollowUp(baseDate, interval);
  const d = draft?.doc;
  return (
    <section className="cv-studio communication" aria-labelledby="comm-heading">
      <div className="no-print">
        <h2 id="comm-heading">후속·감사 메일</h2>
        <p>
          저장한 지원 건에 대한 <strong>지원 후 후속 문의, 면접 후 감사 메일, 면접 후 진행 상황 문의</strong> 초안을 만듭니다.
          지원 날짜는 지원 기록 또는 내가 입력한 값이고, <strong>면접 날짜·참석·답장 수신은 기록에 없어 내가 직접 알려 줄 때만</strong> 사용합니다(“면접” 상태는 참석했다는 뜻이 아닙니다).
          받는 사람의 이름·이메일, 면접에서 나눈 이야기, 내 이유는 내가 입력한 것만 쓰며 추정하거나 지어내지 않습니다. 고용주가 약속·결정·기한을 말했다고 쓰거나 재촉하는 문장, 첨부·발송했다는 문장은 검토 완료로 저장할 수 없습니다.
          <strong>이 화면은 메일을 보내거나 예약하지 않고, 캘린더·알림도 만들지 않습니다.</strong> 모델이나 외부 서비스를 호출하지 않으며 번역하지 않습니다.
        </p>
        <p>
          <label>지원 건{' '}
            <select value={appId} onChange={(e) => { setAppId(e.target.value); setDraft(null); }}>
              <option value="">선택하세요</option>
              {journal.applications.map((a) => { const j = journal.jobs.find((x) => x.id === a.jobId); return <option key={a.id} value={a.id}>{j ? `${j.title} · ${j.company}` : a.id}</option>; })}
            </select>
          </label>{' '}
          <label>종류{' '}
            <select value={type} onChange={(e) => { setType(e.target.value as CommType); setDraft(null); }}>
              {communicationTypes.map((t) => <option key={t} value={t}>{typeKo[t]}</option>)}
            </select>
          </label>{' '}
          <label>언어{' '}
            <select value={lang} onChange={(e) => { setLang(e.target.value as Lang); setDraft(null); }}>
              <option value="de">독일어</option><option value="en">영어</option>
            </select>
          </label>
        </p>
        {journal.applications.length === 0 ? <p>저장한 지원 건이 없습니다. 공고를 저장하고 지원 건을 만들면 사용할 수 있습니다.</p> : null}
        {app && job ? (
          <section aria-label="알려진 사실과 내가 알려 줄 것" className="record">
            <h3>{job.title} · {job.company}</h3>
            <p>
              지원 기록: {app.status === 'preparing' ? '준비 중(지원 날짜 없음)' : `지원함 계열 상태 · 지원 날짜 ${app.appliedOn ?? '기록 없음'}`}
              {app.status === 'preparing' || !app.appliedOn ? '' : ' (기록에서 가져옴)'}
            </p>
            <p>
              {type === 'application_follow_up' ? (
                <label>지원 날짜를 직접 입력(선택){' '}
                  <input type="date" value={appliedOn} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setAppliedOn(e.target.value)} />
                </label>
              ) : (
                <>
                  <label>면접{' '}
                    <select value={interviewStatus} onChange={(e) => setInterviewStatus(e.target.value as typeof interviewStatus)}>
                      <option value="unknown">모름</option>
                      <option value="planned">예정(아직 하지 않음)</option>
                      <option value="attended">참석했습니다</option>
                    </select>
                  </label>{' '}
                  <label>면접 날짜(선택){' '}
                    <input type="date" value={interviewDate} onChange={(e) => setInterviewDate(e.target.value)} />
                  </label>
                </>
              )}{' '}
              <label>답장을 받은 날짜(선택){' '}
                <input type="date" value={replyOn} onChange={(e) => setReplyOn(e.target.value)} />
              </label>
            </p>
            <p>
              <label>받는 사람 이름(선택){' '}
                <input value={recipName} maxLength={120} onChange={(e) => setRecipName(e.target.value)} />
              </label>{' '}
              <label>받는 사람 이메일(선택){' '}
                <input value={recipEmail} maxLength={200} inputMode="email" onChange={(e) => setRecipEmail(e.target.value)} />
              </label>
            </p>
            <fieldset>
              <legend>내 개인 주장의 근거로 고를 확정 경력 기록(선택, 최대 4개, 본문에 들어가지 않음)</legend>
              {facts.length === 0 ? <p>확정한 경력 기록이 없습니다.</p> : null}
              {facts.map((f) => (
                <label key={f.id} style={{ display: 'block' }}>
                  <input type="checkbox" checked={picked.includes(f.id)} disabled={!picked.includes(f.id) && picked.length >= 4}
                    onChange={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))} /> {f.text}
                </label>
              ))}
            </fieldset>
            <p><button type="button" onClick={build}>규칙으로 새로 만들기</button></p>
          </section>
        ) : null}
        {versions.length ? (
          <ul aria-label="후속 메일 저장 버전">
            {versions.map((v) => (
              <li key={v.id} className="record" data-state={v.state}>
                버전 {v.seq} · {v.reviewStatus === 'reviewed' ? '검토 완료' : '초안'} · {stateKo[v.state]}
                {v.state !== 'current' ? ` (${v.reasons.map(reasonText).join(' ')})` : ''}{' '}
                <button type="button" onClick={() => { setDraft({ doc: v.document, baseSeq: latestSeq }); setUnknowns([]); setLimits([]); setAck(false); }}>열기</button>
              </li>
            ))}
          </ul>
        ) : appId ? <p>저장된 버전이 없습니다.</p> : null}

        {d ? (
          <>
            {check && !check.ok ? <p role="alert">이 초안은 현재 기록과 맞지 않습니다({reasonText(check.code)}). 새로 만들어 주세요. 저장할 수 없습니다.</p> : null}
            <section aria-label="메일 초안 편집">
              <h4>{typeKo[d.type]} · {d.language === 'de' ? '독일어' : '영어'}</h4>
              {unknowns.length ? <ul aria-label="모르는 정보">{unknowns.map((u) => <li key={u}>{unknownKo[u] ?? u}</li>)}</ul> : null}
              <section><h5>제목</h5><ul><LineRow l={d.subject} removable={false} onText={(t) => edit(d.subject.id, t)} onVerify={(v) => verify(d.subject.id, v)} /></ul></section>
              <section><h5>인사말</h5><ul><LineRow l={d.greeting} removable={false} onText={(t) => edit(d.greeting.id, t)} onVerify={(v) => verify(d.greeting.id, v)} /></ul></section>
              <section>
                <h5>본문</h5>
                <ul>
                  {d.body.map((l, n) => (
                    <LineRow key={l.id} l={l} removable={n >= 1} onText={(t) => edit(l.id, t)} onVerify={(v) => verify(l.id, v)} onRemove={() => patch((x) => ({ ...x, body: x.body.filter((y) => y.id !== l.id) }))} />
                  ))}
                  <li className="cv-line"><button type="button" className="quiet" onClick={() => patch((x) => (x.body.length < 6 ? { ...x, body: [...x.body, blank()] } : x))}>내 문장 추가</button></li>
                </ul>
              </section>
              {d.type !== 'application_follow_up' ? (
                <section>
                  <h5>면접에서 나눈 이야기(내가 기억하는 것만, 고용주 쪽 맥락)</h5>
                  <ul>
                    {d.highlights.map((l) => (
                      <LineRow key={l.id} l={l} removable onText={(t) => edit(l.id, t)} onVerify={(v) => verify(l.id, v)} onRemove={() => patch((x) => ({ ...x, highlights: x.highlights.filter((y) => y.id !== l.id) }))} />
                    ))}
                    <li className="cv-line"><button type="button" className="quiet" onClick={() => patch((x) => (x.highlights.length < 4 ? { ...x, highlights: [...x.highlights, blank()] } : x))}>대화 메모 추가</button></li>
                  </ul>
                </section>
              ) : null}
              <section><h5>맺음말</h5><ul><LineRow l={d.closing} removable={false} onText={(t) => edit(d.closing.id, t)} onVerify={(v) => verify(d.closing.id, v)} /></ul></section>
              <p>{d.signoff.text} / {d.signature.text}</p>
              <section>
                <h5>비공개 근거(본문에 들어가지 않음)</h5>
                {d.evidence.length ? <ul>{d.evidence.map((l) => <li key={l.id}>{l.text}</li>)}</ul> : <p>고른 근거가 없습니다. 숫자·직함·자격 같은 개인 주장은 여기 고른 근거에만 기댈 수 있으며 공고 문구는 근거가 아닙니다.</p>}
              </section>
            </section>
            {readiness ? (
              <ul aria-label="저장 전 확인">
                {readiness.blockers.map((b) => <li key={b}>{blockerKo[b]}</li>)}
                <li>{readiness.unverified.length ? `확인하지 않은 직접 수정 문장 ${readiness.unverified.length}개` : '직접 수정한 문장은 모두 확인했습니다.'}</li>
                <li>{readiness.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${readiness.unsupported.length}개` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(기계 검사).'}</li>
                <li>{readiness.promises.length ? `고용주의 약속·결정을 말한 것처럼 보이는 문장 ${readiness.promises.length}개` : '지어낸 고용주 약속·결정은 발견되지 않았습니다(기계 검사).'}</li>
                <li>{readiness.pressure.length ? `재촉하거나 기한을 요구하는 문장 ${readiness.pressure.length}개` : '재촉·기한 요구는 발견되지 않았습니다.'}</li>
                {readiness.attachmentClaims.length ? <li>첨부·발송했다고 쓴 문장 {readiness.attachmentClaims.length}개: 이 화면은 아무것도 첨부하거나 보내지 않습니다.</li> : null}
                {readiness.notes.includes('REPLY_ALREADY_RECEIVED') ? <li>이미 답장을 받았다고 입력했습니다. 후속 문의가 필요한지 확인하세요.</li> : null}
                <li>{readiness.placeholders.length ? `채워야 할 자리표시자 ${readiness.placeholders.length}개` : '자리표시자가 없습니다.'}</li>
                {readiness.foreignLanguage.length ? <li>한국어 원문이 그대로 들어간 문장 {readiness.foreignLanguage.length}개: 직접 번역해 주세요.</li> : null}
              </ul>
            ) : null}
            {limits.length ? <ul>{limits.map((l) => <li key={l}><small>{l}</small></li>)}</ul> : null}
            <p>
              <label>후속 문의 간격(일){' '}
                <input type="number" min={INTERVAL_MIN} max={INTERVAL_MAX} value={interval} onChange={(e) => setIntervalDays(Number(e.target.value))} />
              </label>{' '}
              <span role="status">
                {suggestion ? `제안일 ${suggestion}: 알려진 날짜(${baseDate})에 내가 고른 간격을 더한 제안일 뿐이며 예약·발송·알림이 아닙니다.` : '알려진 날짜와 3~60일 간격이 있을 때만 제안일을 계산합니다.'}
              </span>
            </p>
            <p>
              <button type="button" disabled={!check?.ok} onClick={() => submit(false)}>초안으로 저장(새 버전)</button>{' '}
              <button type="button" disabled={!check?.ok || !readiness?.ready} onClick={() => submit(true)}>검토 완료로 저장(새 버전)</button>
            </p>
            {readiness && !readiness.ready ? <p>검토 완료로 저장하려면 위 항목을 해결해 주세요.</p> : null}
          </>
        ) : null}

        {appId ? <h3>깨끗한 텍스트</h3> : null}
        {appId && !reviewed ? <p>선택한 종류에 검토 완료로 저장한 버전이 없습니다. 복사·내려받기는 검토 완료 버전만 대상으로 합니다.</p> : null}
        {reviewed && exportOk && !exportOk.ok ? (
          <p role="alert">가장 최근 검토 완료 버전이 현재 기록과 맞지 않습니다({reviewed.reasons.map(reasonText).join(' ')}). 새 버전을 만들고 다시 검토해 주세요.</p>
        ) : null}
        {reviewed && exportOk?.ok ? (
          <>
            <p>버전 {reviewed.seq}(검토 완료). 복사한 텍스트에는 근거 목록과 출처 표시가 들어가지 않습니다. 이 화면은 메일을 보내지 않으니 직접 붙여 넣어 보내세요.</p>
            {leftover.length ? (
              <p><label><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> 채워지지 않은 자리표시자 {leftover.length}개가 남아 있는 것을 알고 그대로 사용합니다.</label></p>
            ) : null}
            <p>
              <button type="button" disabled={leftover.length > 0 && !ack} onClick={() => { void copy(); }}>텍스트 복사</button>{' '}
              <button type="button" disabled={leftover.length > 0 && !ack} onClick={download}>.txt로 내려받기</button>{' '}
              <span role="status">{copied}</span>
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
