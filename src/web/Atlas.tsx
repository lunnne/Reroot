import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  ATLAS_VISUAL_REAL_DATA,
  buildAtlas,
  edgeKo,
  filterAtlas,
  kindKo,
  kindOrder,
  walk,
  type AtlasEdge,
  type AtlasNode,
  type Direction,
  type EdgeStatus,
  type NodeKind,
} from '../shared/atlas';
import { relations, type Relation } from '../shared/connections';
import type { ConnectionState } from '../shared/connections';
import type { PanelProps } from './client';

/**
 * 커리어 지도: 내 경험(확정한 근거) → 연결 → 시장(요건·직군·공고) → 차이·다음 단계를 글로 먼저 탐색합니다.
 * 저장된 기록에서 계산한 읽기 전용 보기이며 아무것도 저장하거나 바꾸지 않고 어디에도 보내지 않습니다.
 * 요건의 상태는 내가 한 검토에서만 정해지고, 연결은 가설이거나 내가 확인한 연결이며 역량의 증명이 아닙니다.
 * 시각 지도는 합성·로컬 시험용 프로토타입이며 실제 데이터에는 아직 승인되지 않았습니다.
 */
export type AtlasNav = {
  openReview: (jobId: string) => void;
  openPage: (page: '경력 노트' | '성장 탐색' | '지원 관리' | '서류 작성') => void;
};
const stateKo = { met: '충족', partial: '부분 충족', gap: '차이(내가 표시)', unknown: '아직 모름' } as const;
const relationKo: Record<Relation, string> = { direct: '직접', transferable: '전이', adjacent: '인접', gap: '차이', unknown: '모름' };
const kindMark: Record<NodeKind, string> = { fact: '●', skill: '◆', requirement: '■', gap: '▲', unknown: '?', job: '▭', family: '◐', action: '→', application: '✎' };

function prototypeRequested() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('atlas-prototype') === 'synthetic';
}

export function Atlas({ state: journal, openReview, openPage }: PanelProps & AtlasNav) {
  const cstate: ConnectionState = useMemo(
    () => ({ facts: journal.facts, jobs: journal.jobs, identityReviews: journal.identityReviews, marketFamilies: journal.marketFamilies, profileKey: journal.profileKey, profileRevision: journal.profileRevision }),
    [journal],
  );
  const model = useMemo(() => buildAtlas({ state: cstate, connections: journal.connectionReviews, applications: journal.applications }), [cstate, journal.connectionReviews, journal.applications]);
  const [dir, setDir] = useState<Direction>('forward');
  const [factId, setFactId] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [jobId, setJobId] = useState('');
  const [skillKey, setSkillKey] = useState('');
  const [relation, setRelation] = useState<Relation | ''>('');
  const [hyp, setHyp] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const detailRef = useRef<HTMLElement>(null);

  const statuses = useMemo<EdgeStatus[]>(() => (hyp ? ['owner_reviewed', 'structural', 'hypothesis'] : ['owner_reviewed', 'structural']), [hyp]);
  const view = useMemo(
    () => filterAtlas(model, { factIds: factId ? [factId] : undefined, familyId: familyId || undefined, jobId: jobId || undefined, skillKey: skillKey || undefined, relation: relation || undefined, statuses, query }),
    [model, factId, familyId, jobId, skillKey, relation, statuses, query],
  );
  const byId = useMemo(() => new Map(model.nodes.map((n) => [n.id, n])), [model]);
  const node = selected ? byId.get(selected) : undefined;
  const around = useMemo(() => (node ? { fwd: walk(model, node.id, 'forward', statuses), bwd: walk(model, node.id, 'backward', statuses) } : undefined),
    [model, node, statuses]);
  const groups = kindOrder.map((k) => ({ kind: k, nodes: view.nodes.filter((n) => n.kind === k) })).filter((g) => g.nodes.length);
  const skills = model.nodes.filter((n) => n.kind === 'skill');
  const jobs = model.nodes.filter((n) => n.kind === 'job');
  const facts = model.nodes.filter((n) => n.kind === 'fact');
  const select = (id: string) => {
    setSelected(id);
    queueMicrotask(() => {
      detailRef.current?.focus({ preventScroll: true });
      const calm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    });
  };
  // Escape (or the back button on small screens) returns to the exact list item that was opened.
  const backToList = () => {
    const id = selected;
    queueMicrotask(() => document.querySelector<HTMLButtonElement>(`button[data-node="${CSS.escape(id)}"]`)?.focus());
  };
  const resetFilters = () => { setFactId(''); setFamilyId(''); setJobId(''); setSkillKey(''); setRelation(''); setQuery(''); setHyp(false); setShowHistory(false); };
  const label = (id: string) => byId.get(id)?.label ?? id;
  const arrows = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-node]')];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  const edgeLine = (e: AtlasEdge, from: boolean) => (
    <li key={e.id} data-status={e.status}>
      <strong>{edgeKo[e.status]}</strong>{e.relation ? ` · ${relationKo[e.relation]}${e.strength ? `(${e.strength === 'strong' ? '강' : e.strength === 'moderate' ? '중' : '약'})` : ''}` : ''}:{' '}
      {from ? `→ ${label(e.to)}` : `${label(e.from)} →`}
      <br /><small>{e.why} / 한계: {e.limitation} / 근거: {e.basis}</small>
    </li>
  );
  const prototype = ATLAS_VISUAL_REAL_DATA || prototypeRequested();
  const none = model.empty.facts && model.empty.jobs;

  return (
    <section className="cv-studio atlas" aria-labelledby="atlas-heading">
      <h2 id="atlas-heading">커리어 지도</h2>
      <p>
        내 <strong>확정한 경력 근거</strong>에서 <strong>연결</strong>을 거쳐 <strong>시장(요건·직군·저장한 공고)</strong>, 차이와 다음 단계까지의 실제 경로를 글로 탐색합니다.
        저장한 기록에서 계산한 <strong>읽기 전용 보기</strong>이며 아무것도 저장하거나 바꾸지 않고 어디에도 보내지 않습니다. 요건의 상태는 내가 한 검토에서만 정해지며, 연결은 가설이거나 내가 확인한 연결일 뿐 역량의 증명이 아닙니다.
        <strong> 아직 모름은 차이가 아니며</strong>, 직군은 가능성의 가설이지 공고 준비도가 아닙니다. 점수나 적합률은 없습니다.
      </p>
      <ul aria-label="지도 안내">{model.limits.map((l) => <li key={l}><small>{l}</small></li>)}</ul>
      {none ? <p role="status">아직 지도에 올릴 기록이 없습니다. 경력 노트에 근거를 확정하고 공고 연구에서 공고를 저장·검토하면 경로가 나타납니다.</p> : null}
      {model.truncated.facts + model.truncated.jobs + model.truncated.requirements > 0 ? (
        <p role="status">
          표시 한도로 제외된 기록: 경험 {model.truncated.facts}건, 공고 {model.truncated.jobs}건, 요건 {model.truncated.requirements}건. 필터로 좁혀 보세요.
        </p>
      ) : null}

      {!none ? (
        <>
          <fieldset>
            <legend>탐색 방향과 필터</legend>
            <label>방향{' '}
              <select value={dir} onChange={(e) => setDir(e.target.value as Direction)}>
                <option value="forward">앞으로: 내 경험에서 시장으로</option>
                <option value="backward">거꾸로: 시장에서 내 경험으로</option>
              </select>
            </label>{' '}
            <details className="atlas-more">
              <summary>세부 필터 (경험·직군·공고·기술·연결 종류)</summary>
            <label>내 경험{' '}
              <select value={factId} onChange={(e) => setFactId(e.target.value)}>
                <option value="">전체</option>
                {facts.map((n) => <option key={n.id} value={n.ref.factId}>{n.label}</option>)}
              </select>
            </label>{' '}
            <label>직군{' '}
              <select value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
                <option value="">전체</option>
                {model.samples.map((s) => <option key={s.familyId} value={s.familyId}>{s.name}</option>)}
              </select>
            </label>{' '}
            <label>공고{' '}
              <select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">전체</option>
                {jobs.map((n) => <option key={n.id} value={n.ref.jobId}>{n.label}</option>)}
              </select>
            </label>{' '}
            <label>기술·개념{' '}
              <select value={skillKey} onChange={(e) => setSkillKey(e.target.value)}>
                <option value="">전체</option>
                {skills.map((n) => <option key={n.id} value={n.ref.skillKey}>{n.label}</option>)}
              </select>
            </label>{' '}
            <label>연결 종류{' '}
              <select value={relation} onChange={(e) => setRelation(e.target.value as Relation | '')}>
                <option value="">전체</option>
                {relations.filter((r) => r !== 'gap' && r !== 'unknown').map((r) => <option key={r} value={r}>{relationKo[r]}</option>)}
              </select>
            </label>
            </details>
            <label>검색{' '}
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>{' '}
            <label className="check"><input type="checkbox" checked={hyp} onChange={(e) => setHyp(e.target.checked)} /> 규칙 가설도 보기(내가 아직 결정하지 않은 연결)</label>{' '}
            <label className="check"><input type="checkbox" checked={showHistory} onChange={(e) => setShowHistory(e.target.checked)} /> 이력 보기(오래됨·거절)</label>{' '}
            <button type="button" className="quiet" onClick={resetFilters}>필터 초기화</button>
          </fieldset>
          <p role="status">
            {view.nodes.length}개 항목을 보고 있습니다{view.hiddenNodes ? `(필터로 숨긴 항목 ${view.hiddenNodes}개)` : ''}. 방향 “{dir === 'forward' ? '앞으로' : '거꾸로'}”: 항목을 고르면 그 항목에서 {dir === 'forward' ? '시장 쪽' : '내 경험 쪽'} 경로를 보여 줍니다.
          </p>

          <ul className="atlas-legend-text" aria-label="연결 상태 안내">{(Object.keys(edgeKo) as EdgeStatus[]).map((k) => <li key={k}><strong>{edgeKo[k]}</strong></li>)}<li>선택한 항목의 경로만 오른쪽(작은 화면에서는 아래)에 표시됩니다. 색만으로 구분하지 않고 글로 표시합니다.</li></ul>
          <div className="atlas-layout">
            <section aria-label="지도 항목">
              {groups.length === 0 ? <p>조건에 맞는 항목이 없습니다. 필터를 풀어 보세요. 숨겨진 항목은 지우지 않았습니다.</p> : null}
              {(dir === 'forward' ? groups : [...groups].reverse()).map((g) => (
                <section key={g.kind} aria-label={kindKo[g.kind]}>
                  <h3>{kindKo[g.kind]} <small>({g.nodes.length})</small></h3>
                  <ul onKeyDown={arrows}>
                    {g.nodes.map((n) => (
                      <li key={n.id}>
                        <button type="button" className="atlas-row" data-node={n.id} aria-pressed={selected === n.id} onClick={() => select(n.id)}>
                          <span aria-hidden="true">{kindMark[n.kind]} </span>{n.label}
                          {n.ownerState ? ` · ${stateKo[n.ownerState]}` : ''}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </section>

            <section aria-label="선택한 항목" className="atlas-detail" ref={detailRef} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape' && node) { e.stopPropagation(); backToList(); } }}>
              {!node || !around ? <p>왼쪽에서 항목을 고르면 원문, 이유와 한계, 내 검토 상태, 다음 단계가 여기에 나옵니다.</p> : (
                <>
                  <button type="button" className="back" onClick={backToList}>← 목록으로</button>
                  <h3>{kindKo[node.kind]}</h3>
                  <p lang={node.kind === 'fact' || node.text ? undefined : 'ko'}>
                    {node.text ? <q>{node.text}</q> : node.label}
                  </p>
                  {node.note ? <p><small>{node.note}</small></p> : null}
                  <h4>{dir === 'forward' ? '여기에서 이어지는 경로' : '여기로 이어지는 경로'}</h4>
                  {(() => {
                    const w = dir === 'forward' ? around.fwd : around.bwd;
                    return w.edges.length ? <ul className="atlas-paths">{w.edges.map((e) => edgeLine(e, dir === 'forward'))}</ul> : <p>이 항목에서 이어지는 확인된 경로가 없습니다. {hyp ? '' : '규칙 가설은 “규칙 가설도 보기”를 켜면 나타납니다.'}</p>;
                  })()}
                  <p>
                    {node.ref.jobId ? <button type="button" onClick={() => openReview(node.ref.jobId!)}>공고 연구에서 이 공고 열기</button> : null}{' '}
                    {node.kind === 'fact' ? <button type="button" onClick={() => openPage('경력 노트')}>경력 노트 열기</button> : null}{' '}
                    {node.kind === 'family' || node.kind === 'action' ? <button type="button" onClick={() => openPage('성장 탐색')}>성장 탐색 열기</button> : null}{' '}
                    {node.kind === 'application' ? <button type="button" onClick={() => openPage('지원 관리')}>지원 관리 열기</button> : null}
                  </p>
                  <p><small>이 화면의 버튼은 해당 화면으로 이동만 합니다. 기록을 바꾸거나 지원 서류를 제출하지 않습니다.</small></p>
                </>
              )}
            </section>
          </div>

          <section aria-label="직군 표본">
            <h3>직군 표본</h3>
            {model.samples.length === 0 ? <p>저장한 직군이 없습니다.</p> : (
              <ul>
                {model.samples.map((s) => (
                  <li key={s.familyId}>
                    <strong>{s.name}</strong>: 표본 {s.selected}건 중 집계 {s.counted}건
                    {s.frequency ? '' : ` (${s.threshold}건 미만이라 예시일 뿐이며 수요를 뜻하지 않습니다)`}
                    {s.excluded.duplicate + s.excluded.dismissed + s.excluded.missing + s.excluded.stale + s.examples > 0
                      ? ` · 제외 또는 예시: 중복 ${s.excluded.duplicate}, 제외한 공고 ${s.excluded.dismissed}, 검토 없음 ${s.excluded.missing}, 검토가 오래됨 ${s.excluded.stale}, 링크 없는 예시 ${s.examples}`
                      : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {showHistory ? (
            <section aria-label="연결 이력">
              <h3>연결 이력(활성 경로에 들어가지 않음)</h3>
              {model.history.length === 0 ? <p>오래되었거나 거절한 연결이 없습니다.</p> : <ul>{model.history.map((e) => <li key={e.id}><strong>{edgeKo[e.status]}</strong>: {e.why} <small>(근거: {e.basis})</small></li>)}</ul>}
            </section>
          ) : null}

          {prototype ? <AtlasMap nodes={view.nodes} selected={node} model={model} dir={dir} statuses={statuses} select={select} /> : (
            <p><small>시각 지도는 실제 데이터에는 아직 켜지 않았습니다. 지도의 모든 항목과 연결은 위 목록으로 읽고 키보드로 탐색할 수 있습니다.</small></p>
          )}
        </>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Visual prototype: SYNTHETIC/LOCAL ONLY. Selective focus (one path, no hairball), layered left to right.
// Every node is a keyboard-reachable button with a text equivalent, and the list above stays the source.
// ---------------------------------------------------------------------------------------
const COLS: NodeKind[][] = [['fact'], ['skill'], ['requirement', 'gap', 'unknown'], ['job'], ['family', 'application', 'action']];
const colOf = (k: NodeKind) => COLS.findIndex((c) => c.includes(k));
const W = 168, H = 38, GX = 36, GY = 14;
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

function AtlasMap({ selected, model, dir, statuses, select }: { nodes: AtlasNode[]; selected: AtlasNode | undefined; model: Parameters<typeof walk>[0]; dir: Direction; statuses: EdgeStatus[]; select: (id: string) => void }) {
  const focus = useMemo(() => {
    if (!selected) return undefined;
    const a = walk(model, selected.id, 'forward', statuses);
    const b = walk(model, selected.id, 'backward', statuses);
    const ids = new Set([...a.nodes, ...b.nodes].map((n) => n.id));
    return { nodes: [...ids].map((id) => model.nodes.find((n) => n.id === id)!).filter(Boolean), edges: [...a.edges, ...b.edges] };
  }, [selected, model, statuses]);
  return (
    <section aria-label="시각 지도 프로토타입" className="atlas-map">
      <h3>시각 지도(합성·로컬 시험용 프로토타입)</h3>
      <p role="note"><strong>실제 데이터에는 아직 승인되지 않은 프로토타입입니다.</strong> 모든 항목은 위 목록과 같은 내용이며 키보드로 고를 수 있습니다. 항목을 고르면 그 항목을 지나는 경로만 그립니다({dir === 'forward' ? '앞으로' : '거꾸로'} 방향은 목록 기준).</p>
      <ul aria-label="범례" className="atlas-legend">
        {kindOrder.map((k) => <li key={k}><span aria-hidden="true">{kindMark[k]}</span> {kindKo[k]}</li>)}
        <li>실선: 내가 확인한 연결 · 점선: 규칙 가설 · 가는 선: 저장된 관계</li>
      </ul>
      {!focus ? <p>목록에서 항목을 고르면 그 경로가 여기에 그려집니다.</p> : (() => {
        const cols = COLS.map((c) => focus.nodes.filter((n) => c.includes(n.kind)).sort((a, b) => (a.id < b.id ? -1 : 1)));
        const pos = new Map<string, { x: number; y: number }>();
        cols.forEach((ns, ci) => ns.forEach((n, ri) => pos.set(n.id, { x: ci * (W + GX), y: ri * (H + GY) })));
        const rows = Math.max(1, ...cols.map((c) => c.length));
        const width = COLS.length * (W + GX) - GX, height = rows * (H + GY) - GY;
        const edges = [...new Map(focus.edges.map((e) => [e.id, e])).values()].filter((e) => pos.has(e.from) && pos.has(e.to));
        return (
          <div style={{ overflowX: 'auto' }}>
            <svg viewBox={`0 0 ${width} ${height + 4}`} width="100%" role="group" aria-label={`경로: ${selected!.label}`} style={{ maxWidth: width }}>
              {edges.map((e) => {
                const a = pos.get(e.from)!, b = pos.get(e.to)!;
                const x1 = colOf(model.nodes.find((n) => n.id === e.from)!.kind) <= colOf(model.nodes.find((n) => n.id === e.to)!.kind) ? a.x + W : a.x;
                const x2 = x1 === a.x + W ? b.x : b.x + W;
                const y1 = a.y + H / 2, y2 = b.y + H / 2;
                return (
                  <g key={e.id}>
                    <path d={`M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`} fill="none" stroke="currentColor"
                      strokeWidth={e.status === 'owner_reviewed' ? 2 : 1} strokeDasharray={e.status === 'hypothesis' ? '4 3' : undefined} opacity={0.75} />
                    {e.relation ? <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} fontSize="9" textAnchor="middle" fill="currentColor">{relationKo[e.relation]}</text> : null}
                  </g>
                );
              })}
              {focus.nodes.map((n) => {
                const p = pos.get(n.id)!;
                const on = n.id === selected!.id;
                return (
                  <g key={n.id} transform={`translate(${p.x},${p.y})`} role="button" tabIndex={0} aria-pressed={on}
                    aria-label={`${kindKo[n.kind]}: ${n.label}${n.ownerState ? ` · ${stateKo[n.ownerState]}` : ''}`}
                    onClick={() => select(n.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id); } }} style={{ cursor: 'pointer' }}>
                    <rect width={W} height={H} rx={3} fill="none" stroke="currentColor" strokeWidth={on ? 3 : 1} strokeDasharray={n.kind === 'unknown' ? '3 3' : undefined} />
                    <text x={8} y={15} fontSize="9" fill="currentColor">{kindMark[n.kind]} {clip(kindKo[n.kind], 14)}</text>
                    <text x={8} y={29} fontSize="10" fill="currentColor">{clip(n.label, 24)}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        );
      })()}
    </section>
  );
}
