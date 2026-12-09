import { useMemo, useState } from 'react';
import { cvStateOf, placeholdersIn, unknownsFor, type Lang } from '../shared/cv';
import {
  attachmentLabel,
  attachmentStatus,
  buildApplicationEmail,
  buildMotivationLetter,
  checkMaterial,
  explainMaterial,
  materialExportable,
  materialLines,
  materialPlainText,
  materialReadiness,
  materialStateOf,
  materialText,
  type Attachment,
  type AttachmentStatus,
  type Material,
  type MaterialKind,
  type MLine,
  type StoredMaterial,
} from '../shared/materials';
import { LineRow, originKo, reasonKo, reasonStaleKo, stateKo } from './CvStudio';
import type { PanelProps } from './client';

/**
 * 지원 자료: 동기서와 지원 이메일(저장한 지원 기록 하나당). 모든 문장은 내가 확정한 경력 기록 그대로이거나 내가 직접 쓴 문장입니다.
 * 동기와 담당자 이름·받는 사람 이메일은 내가 직접 적는 내용이며 추측해서 채우지 않습니다(없으면 [대괄호]로 남습니다).
 * 이 화면은 이메일을 보내지 않고 파일을 첨부하지 않습니다. 첨부 목록은 직접 붙일 서류를 확인하는 체크리스트일 뿐입니다.
 */
const kindKo: Record<MaterialKind, string> = { motivation_letter: '동기서(선택 자료)', application_email: '지원 이메일' };
const attachKo: Record<AttachmentStatus, string> = {
  ready: '검토 완료 · 현재 기록과 일치',
  draft: '초안(검토 완료 아님)',
  stale: '오래됨(기록이 바뀜)',
  missing: '해당 버전을 찾을 수 없음',
  owner_file: '내가 직접 첨부할 파일',
};
const extraStaleKo: Record<string, string> = {
  RECIPIENT_CHANGED: '지원 기록의 회사·직무가 바뀌었습니다.', REQUIREMENT_CHANGED: '공고 요건 문장이 바뀌었습니다.',
  ENTRY_REF_INVALID: '마스터 기록 항목이 바뀌었습니다.', HEADER_CHANGED: '인적 사항이 바뀌었습니다.', UNKNOWN_JOB: '공고를 찾을 수 없습니다.',
  UNKNOWN_APPLICATION: '지원 기록을 찾을 수 없습니다.', TEMPLATE_CHANGED: '고정 문구가 바뀌었습니다.',
};
const reasonText = (r: string) => reasonStaleKo[r] ?? extraStaleKo[r] ?? r;
const newId = () => 'own-' + crypto.randomUUID().slice(0, 8);

function mapLines(d: Material, fn: (l: MLine) => MLine | null): Material {
  const one = (l: MLine) => fn(l) ?? l;
  const body = {
    greeting: one(d.greeting),
    farewell: one(d.farewell),
    signature: one(d.signature),
    paragraphs: d.paragraphs
      .map((p) => ({ ...p, lines: p.lines.flatMap((l) => { const r = fn(l); return r ? [r] : []; }) }))
      .filter((p) => p.lines.length > 0),
  };
  return d.type === 'application_email' ? { ...d, ...body, subject: one(d.subject) } : { ...d, ...body };
}

function CleanMaterial({ d }: { d: Material }) {
  return (
    <article className="print-doc" lang={d.language}>
      {d.type === 'application_email' ? (
        <>
          <p>{d.language === 'de' ? 'An' : 'To'}: {d.recipient.email || (d.language === 'de' ? '[E-Mail-Adresse des Empfängers: selbst ergänzen]' : '[recipient e-mail address: add yourself]')}</p>
          <p>{d.language === 'de' ? 'Betreff' : 'Subject'}: {d.subject.text}</p>
        </>
      ) : (
        <>
          {d.sender ? <p>{d.sender.name}<br />{d.sender.location}</p> : null}
          <p>{d.recipient.company}{d.recipient.contact ? <><br />{d.recipient.contact}</> : null}</p>
        </>
      )}
      <p>{d.greeting.text}</p>
      {d.paragraphs.map((p) => <p key={p.id}>{p.lines.map((l) => l.text).join(' ')}</p>)}
      <p>{d.farewell.text}</p>
      <p>{d.signature.text}</p>
    </article>
  );
}

export function Materials({ state: journal, save, run }: PanelProps) {
  const cv = useMemo(() => cvStateOf(journal), [journal]);
  const ms = useMemo(() => materialStateOf(cv, journal), [cv, journal]);
  const apps = journal.applications.map((a) => ({ app: a, job: journal.jobs.find((j) => j.id === a.jobId) })).filter((x) => x.job);
  const [target, setTarget] = useState('');
  const [kind, setKind] = useState<MaterialKind>('application_email');
  const [lang, setLang] = useState<Lang>('de');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [draft, setDraft] = useState<{ doc: Material; baseSeq: number } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [copied, setCopied] = useState('');
  const [ownerFile, setOwnerFile] = useState('');

  const chosen = apps.find((x) => x.app.id === target);
  const versions = journal.materialVersions
    .filter((v) => v.applicationId === target && v.language === lang && v.kind === kind)
    .sort((a, b) => a.seq - b.seq);
  const latestSeq = versions.reduce((n, v) => Math.max(n, v.seq), 0);
  const reviewedVersion = [...versions].reverse().find((v) => v.reviewStatus === 'reviewed');
  const check = draft ? checkMaterial(draft.doc, ms) : null;
  const readiness = draft ? materialReadiness(draft.doc, ms) : null;
  const whyById = useMemo(() => new Map((draft ? explainMaterial(draft.doc, cv) : []).map((w) => [w.lineId, w])), [draft, cv]);
  const unknowns = useMemo(() => (chosen ? unknownsFor(cv, chosen.job) : []), [cv, chosen]);
  const hasHeader = journal.masterEntries.some((e) => e.content.kind === 'header');

  const build = () => {
    if (!chosen) return;
    const o = { language: lang, job: chosen.job!, applicationId: chosen.app.id, contact: contact.trim() };
    const built = kind === 'motivation_letter' ? buildMotivationLetter(cv, o) : buildApplicationEmail(cv, { ...o, email: email.trim() });
    setDraft({ doc: built.document, baseSeq: latestSeq });
    setAcknowledged(false);
  };
  const submit = (isReviewed: boolean) => {
    if (!draft) return;
    const d = draft.doc;
    run(async () => {
      await save({ action: 'material_save', applicationId: d.applicationId, language: d.language, kind: d.type, document: d, reviewed: isReviewed, expectedSeq: draft.baseSeq });
      setDraft({ doc: d, baseSeq: draft.baseSeq + 1 });
    });
  };
  const edit = (fn: (l: MLine) => MLine | null) => setDraft((x) => (x ? { ...x, doc: mapLines(x.doc, fn) } : x));
  const addLine = (afterId: string) =>
    setDraft((x) => {
      if (!x) return x;
      let done = false;
      const doc = mapLines(x.doc, (l) => l);
      doc.paragraphs.forEach((p) => {
        p.lines = p.lines.flatMap((l) => (l.id === afterId && !done ? ((done = true), [l, { id: newId(), text: '', origin: 'owner_edit' as const, factIds: [], verified: false }]) : [l]));
      });
      return { ...x, doc };
    });
  const setRecipient = (patch: { contact?: string; email?: string }) =>
    setDraft((x) => {
      if (!x) return x;
      const d = x.doc;
      const recipient = { ...d.recipient, ...patch } as typeof d.recipient;
      const c = 'contact' in patch ? (patch.contact ?? '').trim() : d.recipient.contact;
      // A template greeting follows the owner's contact name. An edited greeting is left as it is.
      const greeting = d.greeting.origin === 'template'
        ? { ...d.greeting, template: c ? ('greeting_named' as const) : ('greeting' as const), text: materialText(c ? 'greeting_named' : 'greeting', d.language, { contact: c }) }
        : d.greeting;
      return { ...x, doc: { ...d, recipient: { ...recipient, contact: c }, greeting } as Material };
    });
  const setAttachments = (fn: (a: Attachment[]) => Attachment[]) =>
    setDraft((x) => (x && x.doc.type === 'application_email' ? { ...x, doc: { ...x.doc, attachments: fn(x.doc.attachments) } } : x));

  // Documents the owner may choose to attach by hand: this application's, and the generic CV.
  const candidates: Array<Attachment & { state: string }> = chosen
    ? [
        ...journal.documentVersions
          .filter((v) => v.applicationId === chosen.app.id || (v.applicationId === null && v.documentType === 'cv'))
          .map((v) => ({ id: 'v-' + v.id.slice(0, 8), kind: v.documentType, source: 'existing' as const, versionId: v.id, label: attachmentLabel(v.documentType, v.language, v.seq), state: v.reviewStatus })),
        ...journal.materialVersions
          .filter((v) => v.applicationId === chosen.app.id && v.kind === 'motivation_letter')
          .map((v) => ({ id: 'm-' + v.id.slice(0, 8), kind: 'motivation_letter' as const, source: 'existing' as const, versionId: v.id, label: attachmentLabel('motivation_letter', v.language, v.seq), state: v.reviewStatus })),
      ]
    : [];

  const exportOk = reviewedVersion ? materialExportable(reviewedVersion) : null;
  const clean = reviewedVersion ? materialPlainText(reviewedVersion.document) : '';
  const leftover = reviewedVersion ? placeholdersIn(clean) : [];
  const foreign = reviewedVersion ? materialLines(reviewedVersion.document).filter((l) => l.origin !== 'template' && /[가-힣]/u.test(l.text)).length : 0;
  const needsAck = leftover.length > 0 || foreign > 0;
  const copy = async () => {
    try { await navigator.clipboard.writeText(clean); setCopied('복사했습니다.'); } catch { setCopied('복사하지 못했습니다. 아래 텍스트를 직접 선택해 복사해 주세요.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([clean + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${reviewedVersion!.kind}-${reviewedVersion!.language}-v${reviewedVersion!.seq}.txt`; a.click();
    URL.revokeObjectURL(url);
  };
  const print = () => {
    document.body.dataset.printTarget = 'material';
    const done = () => { delete document.body.dataset.printTarget; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };

  const orderedLines = (d: Material): MLine[] => materialLines(d);

  return (
    <section className="cv-studio materials" aria-labelledby="mat-heading">
      <div className="no-print">
        <h2 id="mat-heading">지원 자료: 동기서·지원 이메일</h2>
        <p>
          저장한 지원 기록마다 <strong>지원 이메일</strong>(제목·본문·첨부 체크리스트)과 선택 자료인 <strong>동기서</strong>를 만들 수 있습니다.
          동기서는 자기소개서와 다른 문서이며 자동으로 만들지 않습니다. 문장은 내가 확정한 경력 기록 그대로이거나 내가 직접 쓴 문장입니다.
          지원 동기, 담당자 이름, 받는 사람 이메일은 <strong>내가 직접 적는 내용</strong>이며 추측해서 채우지 않으므로 비어 있으면 [대괄호]로 남습니다.
          번역하거나 다듬지 않습니다. <strong>이 화면은 이메일을 보내지 않고 파일을 첨부하지도 않습니다.</strong> 첨부 목록은 직접 붙일 서류를 확인하는 체크리스트입니다.
          모델이나 외부 서비스를 호출하지 않으며 비용이 들지 않습니다.
        </p>
        {apps.length === 0 ? <p>지원 기록이 없습니다. 지원 준비 화면에서 공고로 지원 기록을 먼저 만들어 주세요.</p> : (
          <p>
            <label>지원 기록{' '}
              <select value={target} onChange={(e) => { setTarget(e.target.value); setDraft(null); }}>
                <option value="">선택하세요</option>
                {apps.map((x) => <option key={x.app.id} value={x.app.id}>{x.job!.title} · {x.job!.company}</option>)}
              </select>
            </label>{' '}
            <label>자료{' '}
              <select value={kind} onChange={(e) => { setKind(e.target.value as MaterialKind); setDraft(null); }}>
                {(Object.keys(kindKo) as MaterialKind[]).map((k) => <option key={k} value={k}>{kindKo[k]}</option>)}
              </select>
            </label>{' '}
            <label>언어{' '}
              <select value={lang} onChange={(e) => { setLang(e.target.value as Lang); setDraft(null); }}>
                <option value="de">독일어</option><option value="en">영어</option>
              </select>
            </label>
          </p>
        )}
        {chosen ? (
          <>
            {!hasHeader ? <p>마스터 기록에 인적 사항이 없습니다. 서명이 [이름] 자리표시자로 남습니다. 서류 작성 화면에서 인적 사항을 추가할 수 있습니다.</p> : null}
            <fieldset>
              <legend>직접 입력(선택)</legend>
              <p><label>담당자 이름 <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} /></label> <small>모르면 비워 두세요. 일반 인사말을 씁니다.</small></p>
              {kind === 'application_email' ? (
                <p><label>받는 사람 이메일 <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} /></label> <small>공고에 적힌 주소를 내가 직접 입력합니다. 비워 두면 자리표시자가 남습니다.</small></p>
              ) : null}
              <button type="button" onClick={build}>규칙으로 새로 만들기</button>
            </fieldset>
            {versions.length ? (
              <ul aria-label="저장된 버전">
                {versions.map((v: StoredMaterial) => (
                  <li key={v.id} className="record" data-state={v.state}>
                    버전 {v.seq} · {v.reviewStatus === 'reviewed' ? '검토 완료' : '초안'} · {stateKo[v.state]}
                    {v.state !== 'current' ? ` (${v.reasons.map(reasonText).join(' ')})` : ''}{' '}
                    <button type="button" onClick={() => { setDraft({ doc: v.document, baseSeq: latestSeq }); setAcknowledged(false); }}>열기</button>
                  </li>
                ))}
              </ul>
            ) : <p>저장된 버전이 없습니다.</p>}
          </>
        ) : null}

        {draft ? (
          <>
            {check && !check.ok ? <p role="alert">이 문서는 현재 기록과 맞지 않습니다({check.code}). 새로 만들어 주세요. 저장할 수 없습니다.</p> : null}
            <div className="split">
              <section aria-label="자료 편집">
                <h4>{kindKo[draft.doc.type]} · {draft.doc.language === 'de' ? '독일어' : '영어'}</h4>
                <p>지원 대상: <strong>{draft.doc.recipient.role}</strong> · {draft.doc.recipient.company} <small>지원 기록에서만 고칩니다.</small></p>
                <p>
                  <label>담당자 이름{' '}
                    <input value={draft.doc.recipient.contact} maxLength={120} onChange={(e) => setRecipient({ contact: e.target.value })} />
                  </label>
                  {draft.doc.type === 'application_email' ? (
                    <> <label>받는 사람 이메일{' '}
                      <input type="email" value={draft.doc.recipient.email} maxLength={254} onChange={(e) => setRecipient({ email: e.target.value.trim() })} />
                    </label></>
                  ) : null}
                </p>
                {orderedLines(draft.doc).map((l) => {
                  const w = whyById.get(l.id);
                  const isGreetOrTail = l.id === 'greeting' || l.id === 'farewell' || l.id === 'signature' || l.id === 'subject';
                  return (
                    <ul key={l.id}>
                      <LineRow l={l} removable={!isGreetOrTail}
                        onText={(t) => edit((x) => (x.id === l.id ? { ...x, text: t, origin: 'owner_edit', verified: false, ...(x.template ? { template: undefined } : {}) } : x))}
                        onVerify={(v) => edit((x) => (x.id === l.id ? { ...x, verified: v } : x))}
                        onRemove={() => edit((x) => (x.id === l.id ? null : x))}
                        {...(w ? { why: `${reasonKo[w.reason]}${w.quote ? ` — “${w.quote}”` : ''}` } : {})}
                      />
                      {!isGreetOrTail ? <li className="cv-line"><button type="button" className="quiet" onClick={() => addLine(l.id)}>이 아래에 내 문장 추가</button></li> : null}
                    </ul>
                  );
                })}
                {draft.doc.type === 'application_email' ? (
                  <fieldset>
                    <legend>첨부 체크리스트(직접 붙일 서류)</legend>
                    <p><small>선택해도 첨부되지 않습니다. 메일 프로그램에서 직접 붙이세요.</small></p>
                    {candidates.length === 0 ? <p>저장된 서류 버전이 없습니다.</p> : null}
                    {candidates.map((cnd) => {
                      const on = draft.doc.type === 'application_email' && draft.doc.attachments.some((a) => a.versionId === cnd.versionId);
                      return (
                        <label key={cnd.versionId} className="check">
                          <input type="checkbox" checked={on}
                            onChange={(e) => setAttachments((a) => (e.target.checked ? [...a, { id: cnd.id, kind: cnd.kind, source: 'existing' as const, versionId: cnd.versionId, label: cnd.label }].slice(0, 6) : a.filter((x) => x.versionId !== cnd.versionId)))} />{' '}
                          {cnd.label} · {cnd.state === 'reviewed' ? '검토 완료' : '초안'}
                        </label>
                      );
                    })}
                    <p>
                      <label>내가 직접 첨부할 파일 이름 <input value={ownerFile} maxLength={100} onChange={(e) => setOwnerFile(e.target.value)} /></label>{' '}
                      <button type="button" disabled={!ownerFile.trim()} onClick={() => { setAttachments((a) => [...a, { id: newId(), kind: 'other' as const, source: 'owner' as const, versionId: null, label: ownerFile.trim() }].slice(0, 6)); setOwnerFile(''); }}>목록에 추가</button>
                    </p>
                    <ul aria-label="첨부 체크리스트">
                      {draft.doc.attachments.map((a) => {
                        const st = attachmentStatus(a, draft.doc.applicationId, ms);
                        return (
                          <li key={a.id}>{a.label} · {attachKo[st]}{' '}
                            <button type="button" className="quiet" onClick={() => setAttachments((x) => x.filter((y) => y.id !== a.id))}>목록에서 빼기</button></li>
                        );
                      })}
                    </ul>
                  </fieldset>
                ) : null}
              </section>
              <section aria-label="근거와 한계">
                <h4>근거와 한계</h4>
                {readiness ? (
                  <ul>
                    <li>{readiness.unverified.length ? `확인하지 않은 직접 수정 문장 ${readiness.unverified.length}개` : '직접 수정한 문장은 모두 확인했습니다.'}</li>
                    <li>{readiness.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${readiness.unsupported.length}개 (${readiness.unsupported.map((u) => u.claims.join('/')).join(', ')})` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(기계 검사).'}</li>
                    <li>{readiness.placeholders.length ? `채워야 할 자리표시자 ${readiness.placeholders.length}개` : '자리표시자가 없습니다.'}</li>
                    <li>{readiness.foreignLanguage.length ? `한국어 원문이 그대로 들어간 문장 ${readiness.foreignLanguage.length}개: 직접 번역해 주세요.` : '다른 언어 문장이 없습니다.'}</li>
                    {draft.doc.type === 'application_email' ? <li>{readiness.attachmentIssues.length ? `검토 완료가 아니거나 오래된 첨부 서류 ${readiness.attachmentIssues.length}개` : '첨부 목록의 서류에 문제가 없습니다.'}</li> : null}
                  </ul>
                ) : null}
                <h5>이 자료가 인용하는 공고 요건</h5>
                {draft.doc.requirementRefs.length ? (
                  <ul>{draft.doc.requirementRefs.map((r) => <li key={r.quote}><span lang="de">{r.quote}</span> · 요건과 겹치는 근거 문장이 있다는 뜻일 뿐, 충족했다는 주장이 아닙니다.</li>)}</ul>
                ) : <p>연결된 요건이 없습니다. 이 자료는 근거 문장 없이 자리표시자로 남습니다.</p>}
                {unknowns.length ? (
                  <>
                    <h5>필수 요건 중 확인되지 않은 것</h5>
                    <ul>{unknowns.map((u) => <li key={u.quote}><span lang="de">{u.quote}</span> · {u.state === 'gap' ? '내가 차이로 표시' : '아직 모름'}. 이 자료는 이를 충족했다고 주장하지 않습니다.</li>)}</ul>
                  </>
                ) : null}
                <p><small>{originKo.fact} 문장만 근거 경력과 일치함을 기계가 확인합니다. 숫자·직함·자격 검사는 단어 표면만 비교하므로 직접 읽고 확인해 주세요.</small></p>
              </section>
            </div>
            <p>
              <button type="button" disabled={!check?.ok} onClick={() => submit(false)}>초안으로 저장(새 버전)</button>{' '}
              <button type="button" disabled={!check?.ok || !readiness?.ready} onClick={() => submit(true)}>검토 완료로 저장(새 버전)</button>
            </p>
            {readiness && !readiness.ready ? <p>검토 완료로 저장하려면 직접 수정한 문장을 확인하고, 근거에 없는 숫자·직함·자격을 빼 주세요.</p> : null}
          </>
        ) : null}

        {chosen ? <h3 id="mat-clean-heading">깨끗한 텍스트</h3> : null}
        {chosen && !reviewedVersion ? <p>선택한 자료에 검토 완료로 저장한 버전이 없습니다. 복사·내려받기·인쇄는 검토 완료 버전만 대상으로 합니다.</p> : null}
        {reviewedVersion && exportOk && !exportOk.ok ? (
          <p role="alert">가장 최근 검토 완료 버전이 현재 기록과 맞지 않습니다({reviewedVersion.reasons.map(reasonText).join(' ')}). 새 버전을 만들고 다시 검토해 주세요.</p>
        ) : null}
        {reviewedVersion && exportOk?.ok ? (
          <>
            <p>버전 {reviewedVersion.seq}(검토 완료). 복사한 텍스트에는 근거 표시와 첨부 목록이 들어가지 않습니다. 인쇄용 문서는 한 단 구성입니다.</p>
            {needsAck ? (
              <p>
                <label>
                  <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />{' '}
                  {leftover.length ? `채워지지 않은 자리표시자 ${leftover.length}개` : ''}{leftover.length && foreign ? ', ' : ''}{foreign ? `한국어 원문 문장 ${foreign}개` : ''}가 남아 있는 것을 알고 그대로 사용합니다.
                </label>
              </p>
            ) : null}
            <p>
              <button type="button" disabled={needsAck && !acknowledged} onClick={() => { void copy(); }}>텍스트 복사</button>{' '}
              <button type="button" disabled={needsAck && !acknowledged} onClick={download}>.txt로 내려받기</button>{' '}
              <button type="button" disabled={needsAck && !acknowledged} onClick={print}>인쇄 / PDF로 저장</button>{' '}
              <span role="status">{copied}</span>
            </p>
            {reviewedVersion.document.type === 'application_email' ? (
              <>
                <h4>첨부 체크리스트(내가 직접 붙일 서류)</h4>
                {reviewedVersion.document.attachments.length ? (
                  <ul>{reviewedVersion.document.attachments.map((a) => <li key={a.id}>{a.label} · {attachKo[attachmentStatus(a, reviewedVersion.applicationId, ms)]}</li>)}</ul>
                ) : <p>첨부할 서류를 고르지 않았습니다.</p>}
              </>
            ) : null}
          </>
        ) : null}
      </div>
      {reviewedVersion && exportOk?.ok && (!needsAck || acknowledged) ? (
        <section className="print-area material-print" aria-label="인쇄용 문서">
          <CleanMaterial d={reviewedVersion.document} />
        </section>
      ) : null}
    </section>
  );
}
