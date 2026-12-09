import { useMemo, useState } from 'react';
import {
  backwardView,
  basisKey,
  buildConnections,
  checkEdited,
  forwardView,
  reviewed,
  type Band,
  type Connection,
  type ConnectionState,
  type Decision,
  type Relation,
} from '../shared/connections';
import type { PanelProps } from './client';

/**
 * 연결 탐색: 확인한 경력 -> 역량 -> 공고 원문 인용 -> 직무 -> 활용 가능한 강점.
 * 모든 내용은 이미 저장된 기록에서 방문할 때마다 계산합니다. 연결 검토(확인/수정/거절)는
 * 이번 방문에서만 유지되며 어디에도 저장되지 않습니다.
 */
const relationKo: Record<Relation, string> = {
  direct: '직접 일치',
  transferable: '전이 가능(가설)',
  adjacent: '인접(약한 가설)',
  gap: '내가 표시한 차이',
  unknown: '아직 모름',
};
const strengthKo = { strong: '강함', moderate: '보통', weak: '약함' } as const;
const bandKo: Record<Band, string> = {
  review: '검토해 볼 만함',
  verify: '확인 후 판단 · 도전',
  blocked: '지금은 막힘 · 검토 필요',
};
const ownerKo = { met: '충족으로 확인', partial: '일부 충족', gap: '차이로 표시', unknown: '확인 전' } as const;
const chainKo = { verified: '검증된 확인 기록', unverified: '확인 기록 불완전·변경됨', none: '직접 입력한 확정 경력' } as const;
const sourceKo = { manual: '직접 입력', cv: '이력서', interview: '인터뷰' } as const;

function Chain({
  c, state, decision, onDecide, onClear,
}: {
  c: Connection;
  state: ConnectionState;
  decision?: Decision;
  onDecide: (d: Decision) => void;
  onClear: () => void;
}) {
  const view = reviewed(c, decision, state);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.rationale);
  const [error, setError] = useState('');
  const job = c.target.kind === 'job' ? state.jobs.find((j) => j.id === (c.target as { jobId: string }).jobId) : undefined;
  const quote = c.target.kind === 'job' ? c.target.quote : '';
  const facts = c.evidence.map((e) => ({ e, fact: state.facts.find((f) => f.id === e.factId) }));
  const decide = (status: 'confirmed' | 'rejected', edited?: Decision['edited']) =>
    onDecide({ status, basisKey: basisKey(c), ...(edited ? { edited } : {}) });
  const submit = () => {
    const edit = { rationale: text.trim() };
    const v = checkEdited(c, edit, state);
    if (!v.ok) return setError('수정한 문장이 근거에 없는 내용을 담고 있거나 안전 검사에 걸렸습니다. 근거에 있는 표현으로 다시 적어 주세요.');
    setError('');
    setEditing(false);
    decide('confirmed', edit);
  };
  const shown = view.connection;
  const stateLabel = view.state === 'confirmed' ? '이번 방문에서 확인함' : view.state === 'rejected' ? '이번 방문에서 거절함' : '제안(미검토)';
  return (
    <li className="record" data-relation={c.relation} data-state={view.state}>
      <h4>
        {c.skillLabel} · {relationKo[c.relation]}
        {c.strength ? ` · ${strengthKo[c.strength]}` : ''}
      </h4>
      <p>
        <strong>{stateLabel}</strong>
        {view.stale ? ' · 오래됨: 경력이나 공고 검토가 바뀌어 다시 확인이 필요합니다.' : ''}
        {' · '}출처: {shown.origin === 'rule' ? '규칙' : shown.origin === 'model' ? '모델 제안' : '내가 수정'}
      </p>
      <ol className="chain" aria-label="근거 연결">
        <li>
          <strong>내 경력</strong>
          {facts.length === 0 ? <span> 연결된 경력 근거 없음</span> : null}
          {facts.map(({ e, fact }) => (
            <blockquote key={e.factId}>
              {fact ? fact.text : '(찾을 수 없음)'}
              {fact?.quote ? <cite> 원문: “{fact.quote}”</cite> : null}
              <small> {sourceKo[e.source]} · {chainKo[e.chain]}</small>
            </blockquote>
          ))}
        </li>
        <li>
          <strong>공고 원문 인용</strong>
          <blockquote lang="de">{quote}<small>{job ? ` ${job.title} · ${job.company}` : ''}</small></blockquote>
        </li>
      </ol>
      <p>이유: {shown.rationale}</p>
      <p>한계: {c.limitation}</p>
      {c.contradiction ? <p>반대 근거: {c.contradiction}</p> : null}
      {shown.sellingPoint ? <p>활용 가능한 강점(가설): {shown.sellingPoint}</p> : null}
      <p>다음 확인: {c.verifyNext}</p>
      {editing ? (
        <div>
          <label>
            내 문장으로 수정
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={600} />
          </label>
          {error ? <p role="alert">{error}</p> : null}
          <button type="button" onClick={submit}>수정 후 확인</button>{' '}
          <button type="button" onClick={() => setEditing(false)}>취소</button>
        </div>
      ) : (
        <p>
          <button type="button" onClick={() => decide('confirmed')}>확인</button>{' '}
          <button type="button" onClick={() => setEditing(true)}>수정</button>{' '}
          <button type="button" onClick={() => decide('rejected')}>거절</button>
          {decision ? <> <button type="button" onClick={onClear}>검토 취소</button></> : null}
        </p>
      )}
    </li>
  );
}

function JobRow({ j }: { j: { title: string; company: string; unknownMandatory: string[]; reasons: string[] } }) {
  return (
    <li>
      <strong>{j.title}</strong> · {j.company}
      {j.unknownMandatory.length ? (
        <span> · 확인되지 않은 필수 요건: {j.unknownMandatory.map((q) => `“${q}”`).join(', ')}</span>
      ) : null}
    </li>
  );
}

export function Connections({ state: journal }: PanelProps) {
  const state: ConnectionState = useMemo(
    () => ({
      facts: journal.facts, jobs: journal.jobs, identityReviews: journal.identityReviews,
      marketFamilies: journal.marketFamilies, profileKey: journal.profileKey, profileRevision: journal.profileRevision,
    }),
    [journal],
  );
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [target, setTarget] = useState('');
  const baseline = useMemo(() => buildConnections(state), [state]);
  const forward = useMemo(() => forwardView(state), [state]);
  const familyId = state.marketFamilies.some((f) => f.id === target) ? target : (state.marketFamilies[0]?.id ?? '');
  const backward = useMemo(() => (familyId ? backwardView(state, familyId) : undefined), [state, familyId]);
  const hasJobs = baseline.jobs.some((j) => j.status === 'connected');
  const pending = baseline.jobs.filter((j) => j.status !== 'connected').length;
  const [filter, setFilter] = useState<Relation | 'all'>('all');
  const list = baseline.connections.filter((c) => filter === 'all' || c.relation === filter);
  return (
    <section aria-labelledby="connections-heading">
      <h2 id="connections-heading">연결 탐색</h2>
      <p>
        확인한 경력과 저장한 공고의 원문 요건을 이어 봅니다. 모든 연결은 가설이며 점수나 합격 가능성을 뜻하지 않습니다.
        기록이 없는 것은 “모름”이지 “부족”이 아닙니다. 검토(확인·수정·거절)는 <strong>이번 방문에서만</strong> 유지되고 저장되지 않습니다.
      </p>
      <div className="split">
        <section aria-labelledby="forward-heading">
          <h3 id="forward-heading">경력에서 직무로</h3>
          {forward.length === 0 ? <p>저장한 직무군이나 확인된 경력이 없어 보여 줄 가설이 없습니다.</p> : null}
          <ul>
            {forward.map((f) => (
              <li key={f.key} className="record">
                <h4>{f.label} <small>{f.origin === 'saved' ? '저장한 직무군' : '탐색 가설(카탈로그)'}</small></h4>
                <p>직무 가능성은 가설이며 지원 준비 완료를 뜻하지 않습니다.</p>
                {f.evidence.length ? (
                  <ul>{f.evidence.map((e) => <li key={e.factId}>내 경력: {e.text}</li>)}</ul>
                ) : <p>이 직무군과 겹치는 확인된 경력 기록이 없습니다(모름).</p>}
                {(['review', 'verify', 'blocked'] as Band[]).map((b) => {
                  const rows = f.jobs.filter((j) => j.band === b);
                  return rows.length ? (
                    <div key={b}>
                      <h5>{bandKo[b]}</h5>
                      <ul>{rows.map((j) => <JobRow key={j.jobId} j={j} />)}</ul>
                    </div>
                  ) : null;
                })}
                {f.jobs.length === 0 ? <p>이 직무군에 해당하는 저장된 공고가 없습니다. 공고를 만들어 내지 않습니다.</p> : null}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="backward-heading">
          <h3 id="backward-heading">목표 직무에서 경력으로</h3>
          {state.marketFamilies.length === 0 ? (
            <p>먼저 시장 탐색에서 직무군을 저장하면 요건별 상태를 볼 수 있습니다.</p>
          ) : (
            <>
              <label>
                목표 직무군
                <select value={familyId} onChange={(e) => setTarget(e.target.value)}>
                  {state.marketFamilies.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              {backward ? (
                <>
                  <p>
                    {backward.summary.frequency
                      ? `집계 표본 ${backward.summary.denominator}건`
                      : `식별 가능한 공고 ${backward.summary.denominator}건 · 5건 미만이라 개수 대신 사례만 보여 줍니다`}
                    {backward.summary.dates ? ` · 수집 기간 ${backward.summary.dates.first.slice(0, 10)} ~ ${backward.summary.dates.last.slice(0, 10)}` : ''}
                    . 시장 전체에 대한 주장이 아닙니다.
                  </p>
                  <ul>
                    {backward.skills.map((s) => (
                      <li key={s.key} className="record" data-owner-state={s.ownerState}>
                        <h4>{s.label} · {ownerKo[s.ownerState]}</h4>
                        {s.jobs !== null ? <p>공고 {s.jobs}건 · 필수 {s.mandatory}건 · 우대 {s.preferred}건</p> : null}
                        {s.hypothesis ? (
                          <p>규칙 가설: {relationKo[s.hypothesis.relation]}{s.hypothesis.strength ? ` · ${strengthKo[s.hypothesis.strength]}` : ''} (내 검토 상태를 바꾸지 않음)</p>
                        ) : null}
                        {s.examples.map((x) => <blockquote key={x.jobId + x.quote} lang="de">{x.quote}<small> {x.title}</small></blockquote>)}
                        <p>다음 확인: {s.next}</p>
                      </li>
                    ))}
                  </ul>
                  {backward.skills.length === 0 ? <p>신뢰할 수 있는 요건 관찰이 아직 없습니다.</p> : null}
                  <h4>배우면서 지원해 볼 수 있는 공고</h4>
                  {backward.applyWhileLearning.length ? (
                    <ul>{backward.applyWhileLearning.map((j) => <JobRow key={j.jobId} j={j} />)}</ul>
                  ) : <p>지금 막히지 않은 저장 공고가 없습니다. 학습 계획은 다음 단계에서 다룹니다.</p>}
                </>
              ) : null}
            </>
          )}
        </section>
      </div>
      <section aria-labelledby="chains-heading">
        <h3 id="chains-heading">근거 연결 카드</h3>
        {!hasJobs ? <p>검토가 최신인 저장 공고가 없어 연결을 만들지 않았습니다. 공고 연구에서 요건을 검토하세요.</p> : null}
        {pending ? <p>{pending}건의 공고는 검토 없음·오래됨·제외 상태라 연결에서 빠졌습니다.</p> : null}
        <label>
          관계 필터
          <select value={filter} onChange={(e) => setFilter(e.target.value as Relation | 'all')}>
            <option value="all">전체</option>
            {(Object.keys(relationKo) as Relation[]).map((r) => <option key={r} value={r}>{relationKo[r]}</option>)}
          </select>
        </label>
        {baseline.skipped.length ? <p>역량으로 읽지 않은 요건 {baseline.skipped.length}건(자격·조건·모호·부정 표현 등)은 연결하지 않았습니다.</p> : null}
        <ul>
          {list.map((c) => (
            <Chain
              key={c.id} c={c} state={state} decision={decisions[c.id]}
              onDecide={(d) => setDecisions((s) => ({ ...s, [c.id]: d }))}
              onClear={() => setDecisions((s) => { const n = { ...s }; delete n[c.id]; return n; })}
            />
          ))}
        </ul>
        {hasJobs && list.length === 0 ? <p>이 조건에 맞는 연결이 없습니다.</p> : null}
      </section>
    </section>
  );
}
