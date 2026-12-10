import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildCv,
  buildLetter,
  checkDocument,
  cvStateOf,
  entryKinds,
  exportable,
  explain,
  lines,
  placeholdersIn,
  proposeEntries,
  reviewReadiness,
  unknownsFor,
  type Doc,
  type EntryContent,
  type EntryKind,
  type Lang,
  type Line,
  type MasterEntry,
  type StoredVersion,
} from '../shared/cv';
import { derive } from '../shared/cv';
import type { PanelProps } from './client';

/**
 * 서류 작성: 마스터 기록(정확한 직함·소속·기간) → 지원별 CV·자기소개서 → 근거 확인 → 검토 완료 버전 → 인쇄.
 * 문장은 내가 확정한 경력 기록 그대로입니다. 번역하거나 다듬지 않으므로 독일어·영어 문서는 직접 손봐야 합니다.
 * 저장된 버전은 추가만 되고 고쳐 쓰지 않습니다. 경력이나 공고 검토가 바뀌면 오래됨으로 표시됩니다.
 */
const kindKo: Record<EntryKind, string> = {
  header: '인적 사항', employment: '경력', education: '학력', project: '프로젝트',
  language: '언어', qualification: '자격', skill: '기술',
};
type FieldDef = { key: string; label: string; hint?: string; select?: Array<[string, string]>; area?: boolean };
const FIELDS: Record<EntryKind, FieldDef[]> = {
  header: [
    { key: 'name', label: '이름' }, { key: 'location', label: '거주지(선택)' },
    { key: 'email', label: '이메일(선택)' }, { key: 'phone', label: '전화(선택)' },
    { key: 'links', label: '링크(줄마다 하나, 최대 4개)', area: true },
  ],
  employment: [
    { key: 'title', label: '직함(공고·증명서의 표기 그대로)' }, { key: 'employer', label: '회사·기관' }, { key: 'location', label: '근무지(선택)' },
    { key: 'start', label: '시작(YYYY 또는 YYYY-MM, 모르면 비움)' }, { key: 'end', label: '종료(YYYY, YYYY-MM, 또는 present)' },
  ],
  education: [
    { key: 'degree', label: '학위·과정' }, { key: 'institution', label: '학교·기관' },
    { key: 'status', label: '상태', select: [['completed', '수료·졸업'], ['ongoing', '진행 중'], ['unknown', '모름']] },
    { key: 'start', label: '시작' }, { key: 'end', label: '종료' },
  ],
  project: [
    { key: 'name', label: '프로젝트 이름' }, { key: 'role', label: '내 역할(선택)' },
    { key: 'start', label: '시작' }, { key: 'end', label: '종료' },
  ],
  language: [{ key: 'name', label: '언어' }, { key: 'level', label: '수준(내가 확인한 표기 그대로, 예: B2, Muttersprache)' }],
  qualification: [{ key: 'name', label: '자격 이름' }, { key: 'issuer', label: '발급 기관(선택)' }, { key: 'date', label: '취득일(YYYY 또는 YYYY-MM, 모르면 비움)' }],
  skill: [{ key: 'name', label: '기술·도구' }, { key: 'group', label: '묶음(선택)' }],
};

const pointText = (p: { year: number; month?: number | undefined } | 'present' | null | undefined) =>
  p === 'present' ? 'present' : p ? (p.month ? `${p.year}-${String(p.month).padStart(2, '0')}` : String(p.year)) : '';
function parsePoint(text: string, allowPresent: boolean): { ok: true; value: { year: number; month?: number } | 'present' | null } | { ok: false } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  if (allowPresent && /^(present|heute|현재)$/i.test(t)) return { ok: true, value: 'present' };
  const m = /^(\d{4})(?:-(\d{1,2}))?$/.exec(t);
  if (!m) return { ok: false };
  return { ok: true, value: m[2] ? { year: Number(m[1]), month: Number(m[2]) } : { year: Number(m[1]) } };
}
function toContent(kind: EntryKind, f: Record<string, string>): EntryContent | undefined {
  const g = (k: string) => (f[k] ?? '').trim();
  const start = parsePoint(g('start'), false);
  const end = parsePoint(g('end'), true);
  const date = parsePoint(g('date'), false);
  if (!start.ok || !end.ok || !date.ok) return undefined;
  const s = start.value === 'present' ? null : start.value;
  switch (kind) {
    case 'header': return { kind, name: g('name'), location: g('location'), email: g('email'), phone: g('phone'), links: g('links').split('\n').map((x) => x.trim()).filter(Boolean) };
    case 'employment': return { kind, title: g('title'), employer: g('employer'), location: g('location'), start: s, end: end.value };
    case 'education': return { kind, degree: g('degree'), institution: g('institution'), status: (g('status') || 'unknown') as 'completed' | 'ongoing' | 'unknown', start: s, end: end.value };
    case 'project': return { kind, name: g('name'), role: g('role'), start: s, end: end.value };
    case 'language': return { kind, name: g('name'), level: g('level') };
    case 'qualification': return { kind, name: g('name'), issuer: g('issuer'), date: date.value === 'present' ? null : date.value };
    case 'skill': return { kind, name: g('name'), group: g('group') };
  }
}
function fromContent(c: EntryContent): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(c)) {
    if (k === 'kind') continue;
    o[k] = Array.isArray(v) ? v.join('\n') : typeof v === 'string' ? v : pointText(v as never);
  }
  return o;
}
const summary = (e: MasterEntry, lang: Lang) => {
  const d = derive(e, lang);
  return [d.title, d.org, d.period, d.detail].filter(Boolean).join(' · ');
};

export const originKo = { fact: '내 경력 기록 그대로', template: '고정 문구', owner_edit: '내가 직접 수정' } as const;
export const reasonKo = { requirement: '공고 요건과 겹침', connection: '내가 확인한 연결', order: '근거는 있으나 공고와 직접 연결 없음' } as const;
export const stateKo = { current: '현재 기록과 일치', stale: '오래됨', invalid: '확인할 수 없음' } as const;
export const reasonStaleKo: Record<string, string> = {
  PROFILE_CHANGED: '경력 기록이 바뀌었습니다.', MASTER_CHANGED: '마스터 기록이 바뀌었습니다.', JOB_REVIEW_CHANGED: '공고 검토가 바뀌었습니다.',
  UNKNOWN_ENTRY: '마스터 기록 항목이 삭제되었습니다.', FOREIGN_FACT: '근거 경력이 삭제되었습니다.', UNCONFIRMED_FACT: '근거 경력이 확정 상태가 아닙니다.',
  FACT_TEXT_CHANGED: '근거 경력 문장이 바뀌었습니다.', ENTRY_FIELD_CHANGED: '마스터 기록의 직함·소속·기간이 바뀌었습니다.', INCONSISTENT: '저장된 근거 연결이 맞지 않습니다.',
};

/** Rebuilds a document with each line passed through `fn`; null removes the line. */
function mapLines(d: Doc, fn: (l: Line) => Line | null): Doc {
  const one = (l: Line) => fn(l) ?? l;
  if (d.type === 'cv')
    return { ...d, sections: d.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, lines: i.lines.flatMap((l) => { const r = fn(l); return r ? [r] : []; }) })) })) };
  return {
    ...d,
    greeting: one(d.greeting),
    farewell: one(d.farewell),
    signature: one(d.signature),
    paragraphs: d.paragraphs
      .map((p) => ({ ...p, lines: p.lines.flatMap((l) => { const r = fn(l); return r ? [r] : []; }) }))
      .filter((p) => p.lines.length > 0),
  };
}
const newId = () => 'own-' + crypto.randomUUID().slice(0, 8);

export function LineRow({ l, onText, onVerify, onRemove, removable, why }: {
  l: { text: string; origin: Line['origin']; verified: boolean }; onText: (t: string) => void; onVerify: (v: boolean) => void; onRemove?: () => void; removable: boolean; why?: string;
}) {
  const unresolved = placeholdersIn(l.text).length > 0;
  return (
    <li className="cv-line" data-origin={l.origin} data-placeholder={unresolved || undefined}>
      <label>
        <span className="cv-origin">{originKo[l.origin]}{unresolved ? ' · 채워야 할 자리' : ''}</span>
        <textarea value={l.text} rows={2} lang={undefined} onChange={(e) => onText(e.target.value)} />
      </label>
      {l.origin === 'owner_edit' ? (
        <label>
          <input type="checkbox" checked={l.verified} onChange={(e) => onVerify(e.target.checked)} /> 내가 이 문장을 확인했습니다
        </label>
      ) : null}
      {why ? <small>{why}</small> : null}
      {removable && onRemove ? <button type="button" className="quiet" onClick={onRemove}>이 문장 빼기</button> : null}
    </li>
  );
}

export function CleanDoc({ d, className = 'print-doc' }: { d: Doc; className?: string }) {
  if (d.type === 'letter')
    return (
      <article className={className} lang={d.language}>
        {d.sender ? <p>{d.sender.name}<br />{d.sender.location}</p> : null}
        <p>{d.recipient.company}</p>
        <p>{d.greeting.text}</p>
        {d.paragraphs.map((p) => <p key={p.id}>{p.lines.map((l) => l.text).join(' ')}</p>)}
        <p>{d.farewell.text}</p>
        <p>{d.signature.text}</p>
      </article>
    );
  const contact = d.header ? [d.header.location, d.header.email, d.header.phone, ...d.header.links].filter(Boolean).join(' · ') : '';
  return (
    <article className={className} lang={d.language}>
      {d.header ? <h1>{d.header.name}</h1> : null}
      {contact ? <p>{contact}</p> : null}
      {d.sections.map((s) => (
        <section key={s.kind}>
          <h2>{s.heading}</h2>
          {s.kind === 'summary' ? s.items.map((i) => i.lines.map((l) => <p key={l.id}>{l.text}</p>)) : null}
          {s.kind === 'skills' || s.kind === 'languages' ? (
            <ul>{s.items.map((i) => <li key={i.id}>{[i.title, i.detail].filter(Boolean).join(' – ')}</li>)}</ul>
          ) : s.kind === 'summary' ? null : (
            s.items.map((i) => (
              <div key={i.id}>
                <h3>{[i.title, i.org].filter(Boolean).join(', ')}</h3>
                <p>{[i.period, i.detail].filter(Boolean).join(' · ')}</p>
                {i.lines.length ? <ul>{i.lines.map((l) => <li key={l.id}>{l.text}</li>)}</ul> : null}
              </div>
            ))
          )}
        </section>
      ))}
    </article>
  );
}

/** True from 1100 px: the editor and the preview fit side by side. */
function useWide() {
  const query = '(min-width: 1100px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}
const A4_W = 794;
const A4_H = 1123;
/**
 * A4 sheet at screen size. It renders the SAME CleanDoc the print area uses (one rendering truth), scaled with a
 * CSS transform. The sheet grows past one page rather than clipping; the real page break is decided when printing.
 */
function A4Preview({ doc }: { doc: Doc }) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(true);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(A4_H);
  useLayoutEffect(() => {
    const f = frame.current;
    const sh = sheet.current;
    if (!f || !sh) return;
    const measure = () => {
      setScale(fit ? Math.min(1, Math.max(0.2, (f.clientWidth - 24) / A4_W)) : 1);
      setHeight(Math.max(A4_H, sh.scrollHeight));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(f);
    ro.observe(sh);
    return () => ro.disconnect();
  }, [fit, doc]);
  return (
    <div className="a4-wrap">
      <div className="a4-tools no-print">
        <button type="button" className="quiet" aria-pressed={fit} onClick={() => setFit(true)}>
          화면에 맞추기
        </button>
        <button type="button" className="quiet" aria-pressed={!fit} onClick={() => setFit(false)}>
          100%
        </button>
        <small>{Math.round(scale * 100)}%</small>
      </div>
      <div className="a4-frame" ref={frame} data-fit={fit}>
        <div className="a4-spacer" style={{ width: A4_W * scale, height: height * scale }}>
          <div
            className="a4-sheet-box"
            ref={sheet}
            style={{ width: A4_W, minHeight: A4_H, transform: `scale(${scale})` }}
          >
            <CleanDoc d={doc} className="a4-sheet" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CvStudio({ state: journal, save, run }: PanelProps) {
  const cv = useMemo(() => cvStateOf(journal), [journal]);
  const [kind, setKind] = useState<EntryKind>('employment');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | undefined>();
  const [factIds, setFactIds] = useState<string[]>([]);
  const [formError, setFormError] = useState('');

  const [lang, setLang] = useState<Lang>('de');
  const [type, setType] = useState<'cv' | 'letter'>('cv');
  const [target, setTarget] = useState('generic');
  const [draft, setDraft] = useState<{ doc: Doc; baseSeq: number } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  // What the draft was when it was last built, opened or saved. null = a new draft that was never saved.
  const [baseline, setBaseline] = useState<string | null>(null);
  const [savedAs, setSavedAs] = useState<'draft' | 'reviewed' | null>(null);
  const [pane, setPane] = useState<'edit' | 'preview' | 'context'>('edit');
  const [pending, setPending] = useState<(() => void) | null>(null);
  const wide = useWide();
  const view = pane === 'edit' && wide ? 'preview' : pane; // wide screens always show the editor next to the preview
  const [masterOpen, setMasterOpen] = useState(journal.masterEntries.length === 0);

  const confirmedFacts = journal.facts.filter((f) => f.mode === 'fact');
  const proposals = useMemo(() => proposeEntries(journal.facts, journal.masterEntries), [journal.facts, journal.masterEntries]);
  const apps = journal.applications.map((a) => ({ app: a, job: journal.jobs.find((j) => j.id === a.jobId) })).filter((x) => x.job);
  const chosen = apps.find((x) => x.app.id === target);
  const variant = type === 'letter' || chosen ? 'tailored' : 'generic';
  const scopeApp = type === 'letter' || chosen ? (chosen?.app.id ?? null) : null;
  const versions = journal.documentVersions
    .filter((v) => v.applicationId === scopeApp && v.language === lang && v.documentType === type && v.variant === variant)
    .sort((a, b) => a.seq - b.seq);
  const latestSeq = versions.reduce((n, v) => Math.max(n, v.seq), 0);
  const reviewed = [...versions].reverse().find((v) => v.reviewStatus === 'reviewed');
  const readiness = draft ? reviewReadiness(draft.doc, cv) : null;
  const check = draft ? checkDocument(draft.doc, cv) : null;
  const dirty = !!draft && (baseline === null || JSON.stringify(draft.doc) !== baseline);
  // Switching what is being edited never drops an unsaved draft silently.
  const guard = (change: () => void) => {
    if (draft && dirty) setPending(() => change);
    else change();
  };
  const resetDraft = () => {
    setDraft(null);
    setBaseline(null);
    setSavedAs(null);
    setPending(null);
  };
  const whyById = useMemo(() => new Map((draft ? explain(draft.doc, cv) : []).map((w) => [w.lineId, w])), [draft, cv]);
  const unknowns = useMemo(() => unknownsFor(cv, chosen?.job), [cv, chosen]);

  const saveEntry = () => {
    const content = toContent(kind, fields);
    if (!content) return setFormError('날짜는 YYYY 또는 YYYY-MM 형식으로 적어 주세요. 모르면 비워 두면 자리표시자로 남습니다.');
    setFormError('');
    run(async () => {
      await save({ action: 'master_entry_save', ...(editing ? { id: editing } : {}), entry: { content, factIds } });
      setFields({}); setFactIds([]); setEditing(undefined);
    });
  };
  const build = () => {
    if (type === 'letter' && !chosen) return;
    const built = type === 'letter'
      ? buildLetter(cv, { language: lang, job: chosen!.job!, applicationId: chosen!.app.id })
      : buildCv(cv, { language: lang, ...(chosen ? { job: chosen.job!, applicationId: chosen.app.id } : {}) });
    setDraft({ doc: built.document, baseSeq: latestSeq });
    setBaseline(null);
    setSavedAs(null);
    setAcknowledged(false);
    setPane('edit');
  };
  const submit = (isReviewed: boolean) => {
    if (!draft) return;
    const d = draft.doc;
    run(async () => {
      await save({
        action: 'document_save', applicationId: d.applicationId, language: d.language, documentType: d.type, variant: d.variant,
        document: d, reviewed: isReviewed, expectedSeq: draft.baseSeq,
      });
      setDraft({ doc: d, baseSeq: draft.baseSeq + 1 });
      setBaseline(JSON.stringify(d));
      setSavedAs(isReviewed ? 'reviewed' : 'draft');
    });
  };
  const edit = (fn: (l: Line) => Line | null) => setDraft((x) => (x ? { ...x, doc: mapLines(x.doc, fn) } : x));
  const addLine = (afterId: string) =>
    setDraft((x) => {
      if (!x) return x;
      let done = false;
      const doc = mapLines(x.doc, (l) => l);
      const add = (ls: Line[]) => ls.flatMap((l) => (l.id === afterId && !done ? ((done = true), [l, { id: newId(), text: '', origin: 'owner_edit' as const, factIds: [], verified: false }]) : [l]));
      if (doc.type === 'cv') doc.sections.forEach((s) => s.items.forEach((i) => { i.lines = add(i.lines); }));
      else doc.paragraphs.forEach((p) => { p.lines = add(p.lines); });
      return { ...x, doc };
    });
  const exportOk = reviewed ? exportable(reviewed) : null;
  const printLines = reviewed ? lines(reviewed.document) : [];
  const leftover = reviewed
    ? printLines.flatMap((l) => placeholdersIn(l.text)).concat(
        reviewed.document.type === 'cv'
          ? reviewed.document.sections.flatMap((s) => s.items.flatMap((i) => [i.title, i.org, i.period, i.detail].flatMap((t) => placeholdersIn(t))))
          : [],
      )
    : [];
  const foreign = reviewed ? printLines.filter((l) => l.origin !== 'template' && /[가-힣]/u.test(l.text)).length : 0;
  const needsAck = leftover.length > 0 || foreign > 0;

  return (
    <section className="cv-studio" aria-labelledby="cv-heading">
      <div className="no-print">
        <h2 id="cv-heading">서류 작성</h2>
        <p>
          CV와 자기소개서는 <strong>내가 확정한 경력 기록</strong>만 근거로 만듭니다. 직함·소속·기간은 마스터 기록과 같아야 하고,
          없는 정보는 <strong>[대괄호]</strong> 자리표시자로 남습니다. 문장은 번역하거나 다듬지 않으므로 독일어·영어 문서는 직접 손봐야 합니다.
          저장하는 버전은 추가만 되며, 인쇄용 문서에는 근거 표시가 들어가지 않습니다. 이 화면은 어디에도 지원서를 보내지 않습니다.
        </p>

        <details className="master-fold" open={masterOpen} onToggle={(e) => setMasterOpen(e.currentTarget.open)}>
        <summary>마스터 기록 ({journal.masterEntries.length}개) · 인적 사항과 경력 항목</summary>
        <section aria-labelledby="master-heading">
          <h3 id="master-heading">마스터 기록</h3>
          {journal.masterEntries.length === 0 ? <p>아직 항목이 없습니다. 아래에서 직접 입력하거나 기존 경력 기록에서 제안을 골라 채워 보세요.</p> : null}
          <ul>
            {journal.masterEntries.map((e) => (
              <li key={e.id} className="record">
                <strong>{kindKo[e.content.kind]}</strong> {summary(e, lang)}{' '}
                <small>근거 경력 {e.factIds.length}건</small>{' '}
                <button type="button" onClick={() => { setKind(e.content.kind); setFields(fromContent(e.content)); setFactIds(e.factIds); setEditing(e.id); }}>수정</button>{' '}
                <button type="button" className="quiet" onClick={() => run(() => save({ action: 'master_entry_delete', id: e.id }))}>삭제</button>
              </li>
            ))}
          </ul>
          {proposals.length ? (
            <details>
              <summary>기존 경력 기록에서 항목 제안 {proposals.length}건</summary>
              <p>제목·소속·기간은 비워 둡니다. 원문에서 읽어 내지 않으니 직접 입력해 주세요.</p>
              <ul>
                {proposals.map((p) => (
                  <li key={p.factIds[0]}>
                    {kindKo[p.kind]}: {p.text}{' '}
                    <button type="button" onClick={() => { setKind(p.kind); setFields({}); setFactIds(p.factIds); setEditing(undefined); }}>이 항목 채우기</button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <fieldset>
            <legend>{editing ? '항목 수정' : '항목 추가'}</legend>
            <label>종류{' '}
              <select value={kind} disabled={!!editing} onChange={(e) => { setKind(e.target.value as EntryKind); setFields({}); setFactIds([]); }}>
                {entryKinds.map((k) => <option key={k} value={k}>{kindKo[k]}</option>)}
              </select>
            </label>
            {FIELDS[kind].map((f) => (
              <p key={f.key}>
                <label>{f.label}{' '}
                  {f.select ? (
                    <select value={fields[f.key] ?? f.select[0]![0]} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })}>
                      {f.select.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  ) : f.area ? (
                    <textarea rows={2} value={fields[f.key] ?? ''} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
                  ) : (
                    <input value={fields[f.key] ?? ''} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
                  )}
                </label>
              </p>
            ))}
            {kind !== 'header' ? (
              <fieldset>
                <legend>근거 경력(확정한 기록만, 최대 8개, 문서의 문장이 됩니다)</legend>
                {confirmedFacts.length === 0 ? <p>확정한 경력 기록이 없습니다.</p> : null}
                {confirmedFacts.map((f) => (
                  <label key={f.id} className="check">
                    <input
                      type="checkbox" checked={factIds.includes(f.id)}
                      disabled={!factIds.includes(f.id) && factIds.length >= 8}
                      onChange={(e) => setFactIds(e.target.checked ? [...factIds, f.id] : factIds.filter((x) => x !== f.id))}
                    />{' '}{f.text}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {formError ? <p role="alert">{formError}</p> : null}
            <button type="button" onClick={saveEntry}>{editing ? '수정 저장' : '항목 저장'}</button>{' '}
            {editing ? <button type="button" className="quiet" onClick={() => { setEditing(undefined); setFields({}); setFactIds([]); }}>취소</button> : null}
          </fieldset>
        </section>
        </details>

        <section aria-labelledby="doc-heading">
          <h3 id="doc-heading">문서 만들기</h3>
          <p>
            <label>종류{' '}
              <select value={type} onChange={(e) => { const v = e.target.value as 'cv' | 'letter'; guard(() => { setType(v); resetDraft(); }); }}>
                <option value="cv">CV</option><option value="letter">자기소개서</option>
              </select>
            </label>{' '}
            <label>언어{' '}
              <select value={lang} onChange={(e) => { const v = e.target.value as Lang; guard(() => { setLang(v); resetDraft(); }); }}>
                <option value="de">독일어</option><option value="en">영어</option>
              </select>
            </label>{' '}
            <label>대상{' '}
              <select value={target} onChange={(e) => { const v = e.target.value; guard(() => { setTarget(v); resetDraft(); }); }}>
                {type === 'cv' ? <option value="generic">일반 CV(지원 공고 없음)</option> : <option value="generic" disabled>지원 기록을 선택하세요</option>}
                {apps.map((x) => <option key={x.app.id} value={x.app.id}>{x.job!.title} · {x.job!.company}</option>)}
              </select>
            </label>{' '}
            <button type="button" disabled={type === 'letter' && !chosen} onClick={() => guard(build)}>규칙으로 새로 만들기</button>
          </p>
          {journal.masterEntries.length === 0 ? <p>마스터 기록이 비어 있으면 대부분이 자리표시자로 남습니다.</p> : null}
          {versions.length ? (
            <ul aria-label="저장된 버전">
              {versions.map((v: StoredVersion) => (
                <li key={v.id} className="record" data-state={v.state}>
                  버전 {v.seq} · {v.reviewStatus === 'reviewed' ? '검토 완료' : '초안'} · {stateKo[v.state]}
                  {v.state !== 'current' ? ` (${v.reasons.map((r) => reasonStaleKo[r] ?? r).join(' ')})` : ''}{' '}
                  <button type="button" onClick={() => guard(() => { setDraft({ doc: v.document, baseSeq: latestSeq }); setBaseline(JSON.stringify(v.document)); setSavedAs(v.reviewStatus === 'reviewed' ? 'reviewed' : 'draft'); setAcknowledged(false); setPending(null); })}>열기</button>
                </li>
              ))}
            </ul>
          ) : <p>저장된 버전이 없습니다.</p>}

          {draft ? (
            <>
              {check && !check.ok ? (
                <p role="alert">이 문서는 현재 기록과 맞지 않습니다({check.code}). 마스터 기록이나 경력이 바뀌었을 수 있으니 새로 만들어 주세요. 저장할 수 없습니다.</p>
              ) : null}
              <div className="studio-bar no-print">
                <p className="studio-status" role="status" data-dirty={dirty || undefined}>
                  <strong>
                    {check && !check.ok
                      ? '현재 기록과 맞지 않음'
                      : dirty
                        ? baseline === null
                          ? '저장하지 않은 새 초안'
                          : '저장하지 않은 변경'
                        : savedAs === 'reviewed'
                          ? '저장됨 · 검토 완료'
                          : '저장됨 · 초안'}
                  </strong>{' '}
                  <small>
                    {dirty
                      ? '미리보기는 지금 편집 중인 내용입니다. 저장하기 전에는 기록이 바뀌지 않습니다.'
                      : '미리보기는 저장된 내용과 같습니다.'}
                  </small>
                </p>
                <div className="studio-views" role="group" aria-label="문서 보기">
                  <button type="button" className="only-narrow" aria-pressed={view === 'edit'} onClick={() => setPane('edit')}>편집</button>
                  <button type="button" aria-pressed={view === 'preview'} onClick={() => setPane('preview')}>A4 미리보기</button>
                  <button type="button" aria-pressed={view === 'context'} onClick={() => setPane('context')}>근거와 한계</button>
                </div>
              </div>
              {pending ? (
                <div role="alert" className="confirm-switch" id="studio-confirm">
                  <p>저장하지 않은 문서 변경이 있습니다. 계속하면 지금 편집 중인 내용은 사라집니다.</p>
                  <button type="button" onClick={() => { const go = pending; setPending(null); go(); }}>변경을 버리고 계속</button>{' '}
                  <button type="button" onClick={() => setPending(null)}>계속 편집</button>
                </div>
              ) : null}
              <div className="studio-grid" data-pane={view}>
                <section aria-label="문서 편집" className="studio-edit">
                  <h4>{draft.doc.type === 'cv' ? 'CV' : '자기소개서'} · {draft.doc.language === 'de' ? '독일어' : '영어'} · {draft.doc.variant === 'tailored' ? '공고 맞춤' : '일반'}</h4>
                  {draft.doc.type === 'cv' ? (
                    draft.doc.header ? <p><strong>{draft.doc.header.name}</strong> <small>인적 사항은 마스터 기록에서만 고칩니다.</small></p> : <p>[인적 사항이 없습니다. 마스터 기록에 추가하세요]</p>
                  ) : (
                    <p>받는 곳: <strong>{draft.doc.recipient.company}</strong> · {draft.doc.recipient.role}</p>
                  )}
                  {draft.doc.type === 'cv' ? (
                    draft.doc.sections.map((s) => (
                      <section key={s.kind}>
                        <h5>{s.heading}</h5>
                        {s.items.map((i) => (
                          <div key={i.id} className="record">
                            {i.entryId ? <p><strong>{i.title}</strong>{i.org ? `, ${i.org}` : ''} <small>{[i.period, i.detail].filter(Boolean).join(' · ')} · 마스터 기록에서만 수정</small></p> : null}
                            <ul>
                              {i.lines.map((l) => (
                                <LineRow key={l.id} l={l} removable
                                  onText={(t) => edit((x) => (x.id === l.id ? { ...x, text: t, origin: 'owner_edit', verified: false, ...(x.template ? { template: undefined } : {}) } : x))}
                                  onVerify={(v) => edit((x) => (x.id === l.id ? { ...x, verified: v } : x))}
                                  onRemove={() => edit((x) => (x.id === l.id ? null : x))}
                                  {...(whyById.get(l.id) ? { why: `${reasonKo[whyById.get(l.id)!.reason]}${whyById.get(l.id)!.quote ? ` — “${whyById.get(l.id)!.quote}”` : ''}` } : {})}
                                />
                              ))}
                            </ul>
                            {i.entryId && s.kind === 'experience' && i.lines.length ? <button type="button" className="quiet" onClick={() => addLine(i.lines[i.lines.length - 1]!.id)}>직접 문장 추가</button> : null}
                          </div>
                        ))}
                      </section>
                    ))
                  ) : (
                    <>
                      {[draft.doc.greeting, ...draft.doc.paragraphs.flatMap((p) => p.lines), draft.doc.farewell, draft.doc.signature].map((l, idx, all) => (
                        <ul key={l.id}>
                          <LineRow l={l} removable={idx > 0 && idx < all.length - 2}
                            onText={(t) => edit((x) => (x.id === l.id ? { ...x, text: t, origin: 'owner_edit', verified: false, ...(x.template ? { template: undefined } : {}) } : x))}
                            onVerify={(v) => edit((x) => (x.id === l.id ? { ...x, verified: v } : x))}
                            onRemove={() => edit((x) => (x.id === l.id ? null : x))}
                            {...(whyById.get(l.id) ? { why: `${reasonKo[whyById.get(l.id)!.reason]}${whyById.get(l.id)!.quote ? ` — “${whyById.get(l.id)!.quote}”` : ''}` } : {})}
                          />
                        </ul>
                      ))}
                    </>
                  )}
                </section>
                <section aria-label="A4 미리보기" className="studio-preview">
                  <A4Preview doc={draft.doc} />
                  <p className="no-print"><small>인쇄용 문서와 같은 한 단 구성이며 근거 표시는 들어가지 않습니다. 한 장을 넘으면 아래로 이어지고, 실제 쪽 나눔은 인쇄할 때 정해집니다. 같은 내용을 왼쪽 편집 영역에서 글로 읽을 수 있습니다.</small></p>
                </section>
                <section aria-label="근거와 한계" className="studio-context">
                  <h4>근거와 한계</h4>
                  {readiness ? (
                    <ul>
                      <li>{readiness.unverified.length ? `확인하지 않은 직접 수정 문장 ${readiness.unverified.length}개` : '직접 수정한 문장은 모두 확인했습니다.'}</li>
                      <li>{readiness.unsupported.length ? `근거에 없는 숫자·직함·자격이 있는 문장 ${readiness.unsupported.length}개 (${readiness.unsupported.map((u) => u.claims.join('/')).join(', ')})` : '근거에 없는 숫자·직함·자격은 발견되지 않았습니다(기계 검사).'}</li>
                      <li>{readiness.placeholders.length ? `채워야 할 자리표시자 ${readiness.placeholders.length}개` : '자리표시자가 없습니다.'}</li>
                      <li>{readiness.foreignLanguage.length ? `한국어 원문이 그대로 들어간 문장 ${readiness.foreignLanguage.length}개: 직접 번역해 주세요.` : '다른 언어 문장이 없습니다.'}</li>
                    </ul>
                  ) : null}
                  {unknowns.length ? (
                    <>
                      <h5>이 공고의 필수 요건 중 확인되지 않은 것</h5>
                      <ul>{unknowns.map((u) => <li key={u.quote}><span lang="de">{u.quote}</span> · {u.state === 'gap' ? '내가 차이로 표시' : '아직 모름'}. 이 서류는 이를 충족했다고 주장하지 않습니다.</li>)}</ul>
                    </>
                  ) : null}
                  <p><small>요건과 단어가 겹쳐도 역량이 확인된 것은 아닙니다. 기계 검사는 단어 표면만 비교하므로 직접 읽고 확인해 주세요.</small></p>
                </section>
              </div>
              <p>
                <button type="button" disabled={!check?.ok} onClick={() => submit(false)}>초안으로 저장(새 버전)</button>{' '}
                <button type="button" disabled={!check?.ok || !readiness?.ready} onClick={() => submit(true)}>검토 완료로 저장(새 버전)</button>
              </p>
              {readiness && !readiness.ready ? <p>검토 완료로 저장하려면 직접 수정한 문장을 확인하고, 근거에 없는 숫자·직함·자격을 빼 주세요.</p> : null}
            </>
          ) : null}
        </section>
      </div>

      <section aria-labelledby="print-heading" className="print-area">
        <h3 id="print-heading" className="no-print">인쇄용 문서</h3>
        {!reviewed ? (
          <p className="no-print">선택한 문서에 검토 완료로 저장한 버전이 없습니다. 인쇄용 문서는 검토 완료 버전만 보여 줍니다.</p>
        ) : exportOk && !exportOk.ok ? (
          <p className="no-print" role="alert">가장 최근 검토 완료 버전이 현재 기록과 맞지 않습니다({reviewed.reasons.map((r) => reasonStaleKo[r] ?? r).join(' ')}). 새 버전을 만들고 다시 검토해 주세요.</p>
        ) : (
          <>
            <p className="no-print">버전 {reviewed.seq} (검토 완료). 인쇄용 문서는 한 단 구성이며 근거 표시가 없습니다. 브라우저의 인쇄 또는 PDF로 저장을 쓰세요. 외부 PDF 서비스는 쓰지 않습니다.</p>
            {needsAck ? (
              <p className="no-print">
                <label>
                  <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />{' '}
                  {leftover.length ? `채워지지 않은 자리표시자 ${leftover.length}개` : ''}{leftover.length && foreign ? ', ' : ''}{foreign ? `한국어 원문 문장 ${foreign}개` : ''}가 남아 있는 것을 알고 그대로 인쇄합니다.
                </label>
              </p>
            ) : null}
            <button type="button" className="no-print" disabled={needsAck && !acknowledged} onClick={() => window.print()}>인쇄 / PDF로 저장</button>
            <CleanDoc d={reviewed.document} />
          </>
        )}
      </section>
    </section>
  );
}
