import { useMemo, useState } from 'react';
import {
  applyEdit,
  backwardView,
  buildConnections,
  buildFamilyConnections,
  checkConnection,
  forwardView,
  type Band,
  type Connection,
  type ConnectionState,
  type Relation,
  type StoredConnection,
} from '../shared/connections';
import type { PanelProps } from './client';

/**
 * 연결 탐색: 확인한 경력 -> 역량 -> 공고 원문 인용 -> 직무 -> 활용 가능한 강점.
 * 제안은 저장된 기록에서 방문할 때마다 새로 계산합니다. 내가 확인·수정·거절한 결정만 저장되고,
 * 경력이나 공고 검토가 바뀌면 오래됨으로 표시됩니다. 저장하기 전의 수정은 저장되지 않습니다.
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
const decisionKo = { confirmed: '확인함', corrected: '내 문장으로 수정함', rejected: '거절함' } as const;
const staleKo: Record<string, string> = {
  STALE_BASIS: '경력, 공고 검토 또는 분류가 바뀌었습니다.',
  STALE_TARGET: '공고가 바뀌었거나 제외되었습니다.',
  UNREVIEWED_TARGET: '공고에 저장된 검토가 없습니다.',
  UNTRUSTED_OBSERVATION: '시장 라벨이 더 이상 유효하지 않습니다.',
  INVALID_CHAIN: '근거 경력 또는 확인 기록이 바뀌었습니다.',
  FOREIGN_FACT: '근거 경력을 찾을 수 없습니다.',
  UNCONFIRMED_FACT: '근거 경력이 더는 확정 상태가 아닙니다.',
  UNLINKED_SKILL: '요건의 역량 분류가 바뀌었습니다.',
  INCONSISTENT: '저장된 연결 기록이 서로 맞지 않습니다.',
};
const skipKo: Record<string, string> = {
  conflict: '직무군마다 분류가 달라 연결하지 않음',
  stale_label: '내 라벨이 오래되어 다시 확인 필요',
};

function Chain({
  c, state, stored, onSave, onClear,
}: {
  c: Connection;
  state: ConnectionState;
  stored?: StoredConnection;
  onSave: (decision: 'confirmed' | 'corrected' | 'rejected', edit?: { rationale: string }) => void;
  onClear: (id: string) => void;
}) {
  const current = stored && stored.state === 'current' ? stored : undefined;
  const shown = current ? current.connection : c;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(shown.rationale);
  const [error, setError] = useState('');
  const refs = c.target.kind === 'job' ? [{ jobId: c.target.jobId, quote: c.target.quote }] : c.target.observations;
  const facts = c.evidence.map((e) => ({ e, fact: state.facts.find((f) => f.id === e.factId) }));
  const submit = () => {
    const edit = { rationale: text.trim() };
    if (!edit.rationale || !checkConnection(applyEdit(c, edit), state).ok)
      return setError('수정한 문장이 근거에 없는 내용을 담고 있거나 안전 검사에 걸렸습니다. 근거에 있는 표현으로 다시 적어 주세요.');
    setError('');
    setEditing(false);
    onSave('corrected', edit);
  };
  const label = current
    ? `저장됨 · ${decisionKo[current.decision]}`
    : '제안 · 아직 저장되지 않음';
  return (
    <li className="record" data-relation={c.relation} data-state={current ? current.decision : 'proposed'} data-target={c.target.kind}>
      <h4>
        {c.skillLabel} · {relationKo[c.relation]}
        {c.strength ? ` · ${strengthKo[c.strength]}` : ''}
      </h4>
      <p>
        <strong>{label}</strong>
        {stored && !current ? ` · 이전에 저장한 결정은 오래되었습니다(${staleKo[stored.code ?? ''] ?? '기록이 바뀌었습니다.'}). 다시 검토하면 새 기록으로 바뀝니다.` : ''}
        {' · '}출처: {shown.origin === 'rule' ? '규칙' : shown.origin === 'model' ? '모델 제안' : '내가 수정'}
        {' · '}역량 분류: {c.skillSource === 'owner' ? '내가 확인한 라벨' : '규칙이 읽은 가설'}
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
          <strong>공고 원문 인용{c.target.kind === 'family' ? ` (서로 다른 공고 ${refs.length}건의 요건)` : ''}</strong>
          {refs.map((r) => {
            const job = state.jobs.find((j) => j.id === r.jobId);
            return (
              <blockquote key={r.jobId + r.quote} lang="de">
                {r.quote}
                <small>{job ? ` ${job.title} · ${job.company}` : ''}</small>
              </blockquote>
            );
          })}
        </li>
      </ol>
      <p>이유: {shown.rationale}</p>
      <p>한계: {c.limitation}</p>
      {c.contradiction ? <p>반대 근거: {c.contradiction}</p> : null}
      {shown.sellingPoint ? <p>활용 가능한 강점(가설): {shown.sellingPoint}</p> : null}
      <p>다음 확인: {c.verifyNext}</p>
      {editing ? (
        <div>
          <p><strong>저장 전</strong> · 아래 문장은 저장 버튼을 누르기 전에는 저장되지 않습니다.</p>
          <label>
            내 문장으로 수정
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={600} />
          </label>
          {error ? <p role="alert">{error}</p> : null}
          <button type="button" onClick={submit}>수정해서 저장</button>{' '}
          <button type="button" onClick={() => { setEditing(false); setError(''); }}>취소</button>
        </div>
      ) : (
        <p>
          <button type="button" onClick={() => onSave('confirmed')}>확인하고 저장</button>{' '}
          <button type="button" onClick={() => { setText(shown.rationale); setEditing(true); }}>수정</button>{' '}
          <button type="button" onClick={() => onSave('rejected')}>거절하고 저장</button>
          {stored ? <> <button type="button" onClick={() => onClear(stored.id)}>저장한 결정 삭제</button></> : null}
        </p>
      )}
    </li>
  );
}

function JobRow({ j }: { j: { title: string; company: string; unknownMandatory: string[] } }) {
  return (
    <li>
      <strong>{j.title}</strong> · {j.company}
      {j.unknownMandatory.length ? (
        <span> · 확인되지 않은 필수 요건: {j.unknownMandatory.map((q) => `“${q}”`).join(', ')}</span>
      ) : null}
    </li>
  );
}

export function Connections({ state: journal, save, run }: PanelProps) {
  const state: ConnectionState = useMemo(
    () => ({
      facts: journal.facts, jobs: journal.jobs, identityReviews: journal.identityReviews,
      marketFamilies: journal.marketFamilies, profileKey: journal.profileKey, profileRevision: journal.profileRevision,
    }),
    [journal],
  );
  const [target, setTarget] = useState('');
  const baseline = useMemo(() => buildConnections(state), [state]);
  const familyProposals = useMemo(() => buildFamilyConnections(state), [state]);
  const forward = useMemo(() => forwardView(state), [state]);
  const familyId = state.marketFamilies.some((f) => f.id === target) ? target : (state.marketFamilies[0]?.id ?? '');
  const backward = useMemo(() => (familyId ? backwardView(state, familyId) : undefined), [state, familyId]);
  const hasJobs = baseline.jobs.some((j) => j.status === 'connected');
  const pending = baseline.jobs.filter((j) => j.status !== 'connected').length;
  const [filter, setFilter] = useState<Relation | 'all'>('all');
  const byKey = new Map(journal.connectionReviews.map((r) => [r.key, r]));
  const proposalKeys = new Set([...baseline.connections, ...familyProposals].map((c) => c.id));
  const history = journal.connectionReviews.filter((r) => r.state !== 'current' && !proposalKeys.has(r.key));
  const list = baseline.connections.filter((c) => filter === 'all' || c.relation === filter);
  const decide = (c: Connection) => (decision: 'confirmed' | 'corrected' | 'rejected', edit?: { rationale: string }) =>
    run(() => save({ action: 'connection_review', key: c.id, decision, ...(edit ? { edit } : {}) }));
  const clear = (id: string) => run(() => save({ action: 'connection_review_clear', id }));
  const card = (c: Connection) => (
    <Chain key={c.id} c={c} state={state} stored={byKey.get(c.id)} onSave={decide(c)} onClear={clear} />
  );
  return (
    <section aria-labelledby="connections-heading">
      <h2 id="connections-heading">연결 탐색</h2>
      <p>
        확인한 경력과 저장한 공고의 원문 요건을 이어 봅니다. 모든 연결은 가설이며 점수나 합격 가능성을 뜻하지 않습니다.
        기록이 없는 것은 “모름”이지 “부족”이 아닙니다. 제안은 매번 새로 계산하고, <strong>내가 저장한 결정만</strong> 남습니다.
        경력이나 공고 검토가 바뀌면 저장한 결정은 오래됨으로 표시되며 글은 그대로 보입니다.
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
      {familyProposals.length ? (
        <section aria-labelledby="family-chains-heading">
          <h3 id="family-chains-heading">직무군 단위 연결</h3>
          <p>저장한 표본의 서로 다른 공고에서 내가 확인한 라벨이 같은 역량에 모인 경우에만 보여 줍니다. 시장 전체에 대한 주장이 아니며 각 공고의 지원 준비 상태와는 별개입니다.</p>
          <ul>{familyProposals.map(card)}</ul>
        </section>
      ) : null}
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
        {baseline.skipped.length ? (
          <p>
            역량으로 읽지 않은 요건 {baseline.skipped.length}건(자격·조건·모호·부정 표현 등)은 연결하지 않았습니다.
            {[...new Set(baseline.skipped.map((s) => s.reason))].filter((r) => skipKo[r]).map((r) => ` ${skipKo[r]}: ${baseline.skipped.filter((s) => s.reason === r).length}건.`)}
          </p>
        ) : null}
        <ul>{list.map(card)}</ul>
        {hasJobs && list.length === 0 ? <p>이 조건에 맞는 연결이 없습니다.</p> : null}
      </section>
      {history.length ? (
        <section aria-labelledby="history-heading">
          <h3 id="history-heading">오래되었거나 확인할 수 없는 저장 기록</h3>
          <p>지금의 경력·공고로는 더 이상 제안되지 않는 기록입니다. 글은 그대로 두며 어디에도 사용되지 않습니다.</p>
          <ul>
            {history.map((r) => (
              <li key={r.id} className="record" data-state="stale">
                <h4>{r.connection.skillLabel} · {relationKo[r.connection.relation]} · {decisionKo[r.decision]}</h4>
                <p>상태: {r.state === 'stale' ? '오래됨' : '확인할 수 없음'} · {staleKo[r.code ?? ''] ?? '기록이 바뀌었습니다.'}</p>
                <p>이유: {r.connection.rationale}</p>
                <button type="button" onClick={() => clear(r.id)}>저장한 기록 삭제</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
