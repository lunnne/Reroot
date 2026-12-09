import { useMemo, useState } from 'react';
import { cvStateOf, placeholdersIn, type Lang } from '../shared/cv';
import {
  GOALS_HEADING,
  buildCase,
  buildProfile,
  caseSections,
  caseSubjects,
  checkProfile,
  profileExportable,
  profileLines,
  profilePlainText,
  profileReadiness,
  type PLine,
  type ProfileDoc,
  type ProfileKind,
} from '../shared/profiles';
import { LineRow, stateKo, reasonStaleKo } from './CvStudio';
import type { PanelProps } from './client';

/**
 * 프로필·포트폴리오: 일반 또는 목표 직군용 LinkedIn·Xing 프로필 초안과 근거가 있는 포트폴리오 사례.
 * 제목·소속·기간은 마스터 기록 그대로이고 문장은 내가 확정한 경력 기록 그대로이거나 내가 직접 쓴 문장입니다.
 * 목표(아직 경험이 아닌 것)는 따로 표시하며, 이 화면은 어떤 플랫폼에도 연결·업로드·게시하지 않습니다.
 */
const kindKo: Record<ProfileKind, string> = { linkedin_profile: 'LinkedIn 프로필', xing_profile: 'Xing 프로필', portfolio_case: '포트폴리오 사례' };
const caseKo: Record<(typeof caseSections)[number], string> = { situation: '상황', task: '과제', action: '내가 한 행동', result: '결과', tools: '사용한 도구' };
const extraKo: Record<string, string> = {
  FAMILY_CHANGED: '목표 직군 기록이 바뀌었습니다.', UNKNOWN_FAMILY: '목표 직군을 찾을 수 없습니다.', SECTION_INVALID: '마스터 기록과 맞지 않는 항목이 있습니다.',
  HEADER_CHANGED: '인적 사항이 바뀌었습니다.', TITLE_CHANGED: '프로젝트 제목이 바뀌었습니다.', SUBJECT_INVALID: '사례 대상이 바뀌었습니다.', EVIDENCE_INVALID: '근거 문장이 사례 대상과 맞지 않습니다.',
};
const reasonText = (r: string) => reasonStaleKo[r] ?? extraKo[r] ?? r;
const newId = () => 'own-' + crypto.randomUUID().slice(0, 8);
const blank = (): PLine => ({ id: newId(), text: '', origin: 'owner_edit', factIds: [], verified: false });

/** Applies `fn` to every list of lines in a document, so edits work the same in every section. */
function mapLists(d: ProfileDoc, fn: (ls: PLine[]) => PLine[]): ProfileDoc {
  if (d.type === 'portfolio_case')
    return { ...d, situation: fn(d.situation), task: fn(d.task), action: fn(d.action), result: fn(d.result), tools: fn(d.tools) };
  return {
    ...d,
    about: fn(d.about),
    aspirations: fn(d.aspirations),
    sections: d.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, lines: fn(i.lines) as typeof i.lines })) })),
  };
}
function mapSingles(d: ProfileDoc, fn: (l: PLine) => PLine): ProfileDoc {
  return d.type === 'portfolio_case' ? { ...d, deliverable: fn(d.deliverable) } : { ...d, headline: fn(d.headline) };
}
const rewrite = (id: string, t: string) => (l: PLine): PLine => (l.id === id ? { ...l, text: t, origin: 'owner_edit', verified: false, template: undefined } : l);

function CleanProfile({ d }: { d: ProfileDoc }) {
  if (d.type === 'portfolio_case') {
    const lab = d.language === 'de'
      ? { s: 'Ausgangslage', t: 'Aufgabe', a: 'Vorgehen', r: 'Ergebnis', w: 'Werkzeuge', d: 'Ergebnisdokument' }
      : { s: 'Situation', t: 'Task', a: 'Action', r: 'Result', w: 'Tools', d: 'Deliverable' };
    return (
      <article className="print-doc" lang={d.language}>
        <h1>{d.title}</h1>
        {([['s', d.situation], ['t', d.task], ['a', d.action], ['r', d.result], ['w', d.tools]] as const).map(([k, ls]) => (
          <section key={k}><h2>{lab[k]}</h2><p>{ls.map((l) => l.text).join(' ')}</p></section>
        ))}
        <section><h2>{lab.d}</h2><p>{d.deliverable.text}</p></section>
        {d.link ? <p>{d.link}</p> : null}
      </article>
    );
  }
  return (
    <article className="print-doc" lang={d.language}>
      {d.header ? <h1>{d.header.name}</h1> : null}
      {d.header?.location ? <p>{d.header.location}</p> : null}
      <p>{d.headline.text}</p>
      <section><h2>{d.language === 'de' ? 'Profil' : 'About'}</h2><p>{d.about.map((l) => l.text).join(' ')}</p></section>
      {d.sections.map((s) => (
        <section key={s.kind}>
          <h2>{s.heading}</h2>
          {s.items.map((i) => (
            <div key={i.id}>
              <h3>{[i.title, i.org].filter(Boolean).join(', ')}</h3>
              <p>{[i.period, i.detail].filter(Boolean).join(' · ')}</p>
              {i.lines.length ? <ul>{i.lines.map((l) => <li key={l.id}>{l.text}</li>)}</ul> : null}
            </div>
          ))}
        </section>
      ))}
      {d.aspirations.length ? <section><h2>{GOALS_HEADING[d.language]}</h2><ul>{d.aspirations.map((l) => <li key={l.id}>{l.text}</li>)}</ul></section> : null}
    </article>
  );
}

export function Profiles({ state: journal, save, run }: PanelProps) {
  const cv = useMemo(() => cvStateOf(journal), [journal]);
  const [kind, setKind] = useState<ProfileKind>('linkedin_profile');
  const [lang, setLang] = useState<Lang>('de');
  const [family, setFamily] = useState('');
  const [subject, setSubject] = useState('');
  const [draft, setDraft] = useState<{ doc: ProfileDoc; baseSeq: number } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [copied, setCopied] = useState('');
  const [whyRows, setWhyRows] = useState<Array<{ subject: string; reason: string; labels: string[] }>>([]);
  const [limits, setLimits] = useState<string[]>([]);

  const subjects = useMemo(() => caseSubjects(cv), [cv]);
  const familyId = family || null;
  const scopeKey = (() => {
    if (kind !== 'portfolio_case') return familyId ?? 'general';
    const s = subjects.find((x) => x.key === subject);
    return s ? 'case:' + ('entryId' in s.subject ? s.subject.entryId : s.subject.factId) + ':' + (familyId ?? 'general') : '';
  })();
  const versions = journal.profileVersions.filter((v) => v.scope === scopeKey && v.language === lang && v.kind === kind).sort((a, b) => a.seq - b.seq);
  const latestSeq = versions.reduce((n, v) => Math.max(n, v.seq), 0);
  const reviewed = [...versions].reverse().find((v) => v.reviewStatus === 'reviewed');
  const check = draft ? checkProfile(draft.doc, cv) : null;
  const readiness = draft ? profileReadiness(draft.doc, cv) : null;
  const chosenSubject = subjects.find((x) => x.key === subject);

  const build = () => {
    if (kind === 'portfolio_case') {
      if (!chosenSubject) return;
      const b = buildCase(cv, { language: lang, subject: chosenSubject.subject, familyId });
      setDraft({ doc: b.document, baseSeq: latestSeq }); setWhyRows(b.why); setLimits(b.limits);
    } else {
      const b = buildProfile(cv, { language: lang, platform: kind, familyId });
      setDraft({ doc: b.document, baseSeq: latestSeq }); setWhyRows(b.why); setLimits(b.limits);
    }
    setAcknowledged(false);
  };
  const submit = (isReviewed: boolean) => {
    if (!draft) return;
    const d = draft.doc;
    run(async () => {
      await save({ action: 'profile_save', language: d.language, kind: d.type, document: d, reviewed: isReviewed, expectedSeq: draft.baseSeq });
      setDraft({ doc: d, baseSeq: draft.baseSeq + 1 });
    });
  };
  const edit = (fn: (ls: PLine[]) => PLine[]) => setDraft((x) => (x ? { ...x, doc: mapLists(x.doc, fn) } : x));
  const editLine = (id: string, patch: (l: PLine) => PLine) => edit((ls) => ls.map((l) => (l.id === id ? patch(l) : l)));
  const editSingle = (id: string, patch: (l: PLine) => PLine) => setDraft((x) => (x ? { ...x, doc: mapSingles(x.doc, (l) => (l.id === id ? patch(l) : l)) } : x));
  const addAfter = (id: string) => edit((ls) => ls.flatMap((l) => (l.id === id ? [l, blank()] : [l])));
  const remove = (id: string) => edit((ls) => (ls.some((l) => l.id === id) && ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));

  const row = (l: PLine, removable = true, single = false) => (
    <ul key={l.id}>
      <LineRow l={l} removable={removable}
        onText={(t) => (single ? editSingle(l.id, rewrite(l.id, t)) : editLine(l.id, rewrite(l.id, t)))}
        onVerify={(v) => (single ? editSingle(l.id, (x) => ({ ...x, verified: v })) : editLine(l.id, (x) => ({ ...x, verified: v })))}
        onRemove={() => remove(l.id)} />
      {!single ? <li className="cv-line"><button type="button" className="quiet" onClick={() => addAfter(l.id)}>이 아래에 내 문장 추가</button></li> : null}
    </ul>
  );

  const exportOk = reviewed ? profileExportable(reviewed) : null;
  const clean = reviewed ? profilePlainText(reviewed.document) : '';
  const leftover = reviewed ? placeholdersIn(clean) : [];
  const foreign = reviewed ? profileLines(reviewed.document).filter((l) => l.origin !== 'template' && /[가-힣]/u.test(l.text)).length : 0;
  const needsAck = leftover.length > 0 || foreign > 0;
  const copy = async () => {
    try { await navigator.clipboard.writeText(clean); setCopied('복사했습니다.'); } catch { setCopied('복사하지 못했습니다. 아래 텍스트를 직접 선택해 복사해 주세요.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([clean + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${reviewed!.kind}-${reviewed!.language}-v${reviewed!.seq}.txt`; a.click();
    URL.revokeObjectURL(url);
  };
  const print = () => {
    document.body.dataset.printTarget = 'profile';
    const done = () => { delete document.body.dataset.printTarget; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };

  const d = draft?.doc;
  return (
    <section className="cv-studio profiles" aria-labelledby="prof-heading">
      <div className="no-print">
        <h2 id="prof-heading">프로필·포트폴리오</h2>
        <p>
          <strong>LinkedIn·Xing 프로필 초안</strong>과 <strong>포트폴리오 사례</strong>를 만듭니다. 특정 공고용 지원 서류와는 다른, 일반 또는 목표 직군용 자료입니다.
          제목·소속·기간은 마스터 기록 그대로이고, 문장은 내가 확정한 경력 기록 그대로이거나 내가 직접 쓴 문장입니다. 헤드라인·소개·상황·과제·행동·결과·도구·산출물은 내가 쓰며 비어 있으면 [대괄호]로 남습니다.
          <strong>목표(아직 경험이 아닌 것)</strong>는 경험과 분리해 따로 표시하고, 연결 가설은 가설일 뿐 역량의 주장이 아닙니다. 번역하거나 다듬지 않습니다.
          <strong>이 화면은 LinkedIn·Xing에 연결하거나 로그인·수집·업로드·게시를 하지 않으며</strong>, 모델이나 외부 서비스를 호출하지 않습니다. 플랫폼별 글자 수 제한은 확인하지 않았으니 붙여 넣기 전에 직접 확인해 주세요.
        </p>
        <p>
          <label>자료{' '}
            <select value={kind} onChange={(e) => { setKind(e.target.value as ProfileKind); setDraft(null); }}>
              {(Object.keys(kindKo) as ProfileKind[]).map((k) => <option key={k} value={k}>{kindKo[k]}</option>)}
            </select>
          </label>{' '}
          <label>언어{' '}
            <select value={lang} onChange={(e) => { setLang(e.target.value as Lang); setDraft(null); }}>
              <option value="de">독일어</option><option value="en">영어</option>
            </select>
          </label>{' '}
          <label>대상 직군{' '}
            <select value={family} onChange={(e) => { setFamily(e.target.value); setDraft(null); }}>
              <option value="">일반(직군 지정 없음)</option>
              {journal.marketFamilies.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>{' '}
          {kind === 'portfolio_case' ? (
            <label>사례 대상{' '}
              <select value={subject} onChange={(e) => { setSubject(e.target.value); setDraft(null); }}>
                <option value="">선택하세요</option>
                {subjects.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
            </label>
          ) : null}{' '}
          <button type="button" disabled={kind === 'portfolio_case' && !chosenSubject} onClick={build}>규칙으로 새로 만들기</button>
        </p>
        {journal.masterEntries.length === 0 ? <p>마스터 기록이 비어 있으면 대부분이 자리표시자로 남습니다. 서류 작성 화면에서 항목을 추가해 주세요.</p> : null}
        {kind === 'portfolio_case' && subjects.length === 0 ? <p>사례로 쓸 프로젝트·경력이 없습니다. 마스터 기록에 프로젝트나 경력을 추가해 주세요.</p> : null}
        {scopeKey ? (
          versions.length ? (
            <ul aria-label="프로필 저장 버전">
              {versions.map((v) => (
                <li key={v.id} className="record" data-state={v.state}>
                  버전 {v.seq} · {v.reviewStatus === 'reviewed' ? '검토 완료' : '초안'} · {stateKo[v.state]}
                  {v.state !== 'current' ? ` (${v.reasons.map(reasonText).join(' ')})` : ''}{' '}
                  <button type="button" onClick={() => { setDraft({ doc: v.document, baseSeq: latestSeq }); setWhyRows([]); setLimits([]); setAcknowledged(false); }}>열기</button>
                </li>
              ))}
            </ul>
          ) : <p>저장된 버전이 없습니다.</p>
        ) : null}

        {d ? (
          <>
            {check && !check.ok ? <p role="alert">이 문서는 현재 기록과 맞지 않습니다({check.code}). 새로 만들어 주세요. 저장할 수 없습니다.</p> : null}
            <div className="split">
              <section aria-label="프로필 편집">
                <h4>{kindKo[d.type]} · {d.language === 'de' ? '독일어' : '영어'} · {d.target.familyId ? '목표 직군' : '일반'}</h4>
                {d.type === 'portfolio_case' ? (
                  <>
                    <p>사례: <strong>{d.title || '(제목 없음: 확정한 사실이 대상)'}</strong> <small>제목은 마스터 기록에서만 고칩니다.</small></p>
                    {caseSections.map((k) => (
                      <section key={k}><h5>{caseKo[k]}</h5>{d[k].map((l) => row(l, d[k].length > 1))}</section>
                    ))}
                    <section><h5>산출물</h5>{row(d.deliverable, false, true)}</section>
                    <p>
                      <label>내 https 링크(선택){' '}
                        <input value={d.link} maxLength={300} inputMode="url" onChange={(e) => setDraft((x) => (x && x.doc.type === 'portfolio_case' ? { ...x, doc: { ...x.doc, link: e.target.value.trim() } } : x))} />
                      </label>{' '}
                      <small>직접 입력한 주소만 담으며 접속하거나 공개 여부를 확인하지 않습니다.</small>
                    </p>
                    <section><h5>비공개 근거(내보내기에 들어가지 않음)</h5>
                      {d.evidence.length ? <ul>{d.evidence.map((l) => <li key={l.id}>{l.text}</li>)}</ul> : <p>확정한 근거 경력이 없습니다.</p>}
                    </section>
                  </>
                ) : (
                  <>
                    <p>{d.header ? <strong>{d.header.name}</strong> : '[인적 사항이 없습니다. 마스터 기록에 추가하세요]'} <small>인적 사항은 마스터 기록에서만 고칩니다.</small></p>
                    <section><h5>헤드라인</h5>{row(d.headline, false, true)}</section>
                    <section><h5>소개</h5>{d.about.map((l) => row(l, d.about.length > 1))}</section>
                    {d.sections.map((s) => (
                      <section key={s.kind}>
                        <h5>{s.heading}</h5>
                        {s.items.map((i) => (
                          <div key={i.id} className="record">
                            <p><strong>{i.title}</strong>{i.org ? `, ${i.org}` : ''} <small>{[i.period, i.detail].filter(Boolean).join(' · ')} · 마스터 기록에서만 수정</small></p>
                            <ul>
                              {i.lines.map((l) => (
                                <LineRow key={l.id} l={l} removable
                                  onText={(t) => editLine(l.id, rewrite(l.id, t))}
                                  onVerify={(v) => editLine(l.id, (x) => ({ ...x, verified: v }))}
                                  onRemove={() => edit((ls) => ls.filter((x) => x.id !== l.id))}
                                />
                              ))}
                            </ul>
                            {s.kind === 'experience' || s.kind === 'projects' ? (
                              <button type="button" className="quiet" onClick={() => edit((ls) => (ls === i.lines ? [...ls, blank()] : ls))}>직접 문장 추가</button>
                            ) : null}
                          </div>
                        ))}
                      </section>
                    ))}
                    <section>
                      <h5>{GOALS_HEADING[d.language]} <small>(경험이 아닌 목표: 따로 표시됩니다)</small></h5>
                      {d.aspirations.length ? d.aspirations.map((l) => row(l, true)) : <p>확정한 목표 기록이 없습니다.</p>}
                    </section>
                    {d.hypotheses.length ? (
                      <section>
                        <h5>연결 가설(내보내기에 들어가지 않음)</h5>
                        <ul>{d.hypotheses.map((h) => <li key={h.skillKey}>{h.label}: 내가 검토한 연결이며 가설일 뿐 역량의 주장이 아닙니다. 근거 경력 {h.factIds.length}건.</li>)}</ul>
                      </section>
                    ) : null}
                  </>
                )}
              </section>
              <section aria-label="근거와 한계">
                <h4>근거와 한계</h4>
                {readiness ? (
                  <ul>
                    <li>{readiness.unverified.length ? `확인하지 않은 직접 수정 문장 ${readiness.unverified.length}개` : '직접 수정한 문장은 모두 확인했습니다.'}</li>
                    <li>{readiness.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${readiness.unsupported.length}개 (${readiness.unsupported.map((u) => u.claims.join('/')).join(', ')})` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(기계 검사).'}</li>
                    <li>{readiness.placeholders.length ? `채워야 할 자리표시자 ${readiness.placeholders.length}개` : '자리표시자가 없습니다.'}</li>
                    <li>{readiness.foreignLanguage.length ? `한국어 원문이 그대로 들어간 문장 ${readiness.foreignLanguage.length}개: 직접 번역해 주세요.` : '다른 언어 문장이 없습니다.'}</li>
                    <li>{readiness.identifiers.length ? `연락처·주소 같은 개인 식별 정보가 있는 문장 ${readiness.identifiers.length}개: 공개해도 되는지 확인해 주세요.` : '직접 쓴 문장에서 연락처 형태는 발견되지 않았습니다.'}</li>
                  </ul>
                ) : null}
                {d.type === 'portfolio_case' ? <p><strong>고용주 기밀 정보와 개인 식별 정보</strong>가 들어가지 않았는지 직접 확인하세요. 이 화면은 아무것도 업로드하거나 게시하지 않습니다.</p> : null}
                {whyRows.length && d.target.familyId ? (
                  <>
                    <h5>선택한 직군과의 관련성(개념 겹침)</h5>
                    <ul>{whyRows.map((w) => <li key={w.subject}>{w.subject}: {w.reason === 'concept' ? `겹치는 개념 — ${w.labels.join(', ')}` : '겹치는 개념이 없습니다.'}</li>)}</ul>
                  </>
                ) : null}
                {limits.length ? <ul>{limits.map((l) => <li key={l}><small>{l}</small></li>)}</ul> : null}
                <p><small>관련성은 단어(개념) 겹침으로만 계산하며 자격이나 역량을 증명하지 않습니다.</small></p>
              </section>
            </div>
            <p>
              <button type="button" disabled={!check?.ok} onClick={() => submit(false)}>초안으로 저장(새 버전)</button>{' '}
              <button type="button" disabled={!check?.ok || !readiness?.ready} onClick={() => submit(true)}>검토 완료로 저장(새 버전)</button>
            </p>
            {readiness && !readiness.ready ? <p>검토 완료로 저장하려면 직접 수정한 문장을 확인하고, 근거에 없는 숫자·직함·자격을 빼 주세요.</p> : null}
          </>
        ) : null}

        {scopeKey ? <h3>깨끗한 텍스트</h3> : null}
        {scopeKey && !reviewed ? <p>선택한 자료에 검토 완료로 저장한 버전이 없습니다. 복사·내려받기·인쇄는 검토 완료 버전만 대상으로 합니다.</p> : null}
        {reviewed && exportOk && !exportOk.ok ? (
          <p role="alert">가장 최근 검토 완료 버전이 현재 기록과 맞지 않습니다({reviewed.reasons.map(reasonText).join(' ')}). 새 버전을 만들고 다시 검토해 주세요.</p>
        ) : null}
        {reviewed && exportOk?.ok ? (
          <>
            <p>버전 {reviewed.seq}(검토 완료). 복사한 텍스트에는 근거 표시, 연결 가설, 비공개 근거가 들어가지 않습니다.</p>
            {needsAck ? (
              <p><label>
                <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />{' '}
                {leftover.length ? `채워지지 않은 자리표시자 ${leftover.length}개` : ''}{leftover.length && foreign ? ', ' : ''}{foreign ? `한국어 원문 문장 ${foreign}개` : ''}가 남아 있는 것을 알고 그대로 사용합니다.
              </label></p>
            ) : null}
            <p>
              <button type="button" disabled={needsAck && !acknowledged} onClick={() => { void copy(); }}>텍스트 복사</button>{' '}
              <button type="button" disabled={needsAck && !acknowledged} onClick={download}>.txt로 내려받기</button>{' '}
              <button type="button" disabled={needsAck && !acknowledged} onClick={print}>인쇄 / PDF로 저장</button>{' '}
              <span role="status">{copied}</span>
            </p>
          </>
        ) : null}
      </div>
      {reviewed && exportOk?.ok && (!needsAck || acknowledged) ? (
        <section className="print-area" aria-label="프로필 인쇄용 문서"><CleanProfile d={reviewed.document} /></section>
      ) : null}
    </section>
  );
}
