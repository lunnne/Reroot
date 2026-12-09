import { useId, useMemo, useState } from 'react';
import type { Band, ConnectionState } from '../shared/connections';
import {
  buildGrowthPlan,
  defaultConstraints,
  parseConstraints,
  planFreshness,
  type Constraints,
  type GrowthPlan,
  type ItemKind,
  type PlanItem,
} from '../shared/growth-plan';
import type { PanelProps } from './client';

/**
 * 성장 계획: 선택한 직무군의 저장 공고 요건에서 주간 학습 계획을 계산합니다.
 * 요건 상태는 내가 공고 검토에서 표시한 값만 반영합니다. 모르는 요건에는 학습 대신 확인 과제를 둡니다.
 * 이 화면의 수정(시간, 소요 시간, 자료, 수락한 계획)은 이번 방문에서만 유지되며 저장되지 않습니다.
 */
const kindKo: Record<ItemKind, string> = {
  verify_unknown: '먼저 확인',
  develop_skill: '역량 키우기',
  language: '언어',
  credential: '자격·자격 요건 확인',
  condition: '근무 조건 확인',
};
const stateKo = { met: '충족으로 확인', partial: '일부 충족', gap: '차이로 표시', unknown: '확인 전(모름)' } as const;
const bandKo: Record<Band, string> = {
  review: '검토해 볼 만함',
  verify: '확인 후 판단 · 도전',
  blocked: '지금은 막힘 · 검토 필요',
};
const hours = (m: number) => (m % 60 === 0 ? `${m / 60}시간` : `${Math.floor(m / 60) ? `${Math.floor(m / 60)}시간 ` : ''}${m % 60}분`);

function Item({
  it, plan, state, onEffort, onResource, onRemoveResource,
}: {
  it: PlanItem;
  plan: GrowthPlan;
  state: ConnectionState;
  onEffort: (key: string, minutes: number | null) => void;
  onResource: (key: string, r: { title: string; url: string; status: 'owner_provided' | 'owner_verified' }) => string;
  onRemoveResource: (key: string, i: number) => void;
}) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<'owner_provided' | 'owner_verified'>('owner_provided');
  const [error, setError] = useState('');
  const id = useId();
  return (
    <li className="record" data-kind={it.kind} data-owner-state={it.ownerState} data-scheduled={it.scheduled}>
      <h4>
        {it.label} <small>{kindKo[it.kind]} · 우선순위 {it.priority.tier}단계 · {stateKo[it.ownerState]}</small>
      </h4>
      <p>{it.priority.reason}</p>
      <p><strong>할 일</strong> {it.task}</p>
      <p><strong>산출물</strong> {it.deliverable}</p>
      <p><strong>완료 확인</strong> {it.completionEvidence}</p>
      <p><small>{it.note}</small></p>
      {it.confirmedLinks > 0 ? (
        <p><small>내가 확인한 연결 {it.confirmedLinks}건이 있습니다. 이는 가설이며 숙련의 증거가 아닙니다.</small></p>
      ) : null}
      <details>
        <summary>근거가 된 공고 요건 {it.refs.length}건</summary>
        <ul>
          {it.refs.map((r) => (
            <li key={`${r.jobId}\n${r.quote}`}>
              <blockquote lang="de">{r.quote}<small>{state.jobs.find((j) => j.id === r.jobId)?.title ?? ''} · 검토 리비전 {r.reviewRevision}</small></blockquote>
            </li>
          ))}
        </ul>
      </details>
      <label htmlFor={`${id}-effort`}>
        소요 시간(분, {it.effort.basis === 'owner' ? '내가 입력' : '추정'})
      </label>{' '}
      <input
        id={`${id}-effort`}
        type="number" min={5} max={2400} step={5}
        value={it.effort.minutes}
        onChange={(e) => onEffort(it.key, e.target.value === '' ? null : Number(e.target.value))}
      />{' '}
      <span>{it.scheduled ? it.allocation.map((a) => `${a.week}주차 ${hours(a.minutes)}`).join(', ') : '기간 안에 다 담기지 않아 배치하지 않았습니다.'}</span>
      <h5>학습 자료(내가 넣은 링크만)</h5>
      {it.resources.length === 0 ? <p>넣은 자료가 없습니다. 자료를 찾아 주거나 추천하지 않습니다.</p> : null}
      <ul>
        {it.resources.map((r, i) => (
          <li key={r.url}>
            <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>{' '}
            <small>{r.status === 'owner_verified' ? '내가 확인함' : '내가 넣음 · 확인 전'}</small>{' '}
            <button type="button" className="quiet" onClick={() => onRemoveResource(it.key, i)}>삭제</button>
          </li>
        ))}
      </ul>
      {it.resources.length < 3 ? (
        <div>
          <label htmlFor={`${id}-t`}>자료 이름</label> <input id={`${id}-t`} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />{' '}
          <label htmlFor={`${id}-u`}>https 링크</label> <input id={`${id}-u`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} />{' '}
          <label htmlFor={`${id}-s`}>상태</label>{' '}
          <select id={`${id}-s`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="owner_provided">내가 넣음 · 확인 전</option>
            <option value="owner_verified">내가 직접 열어 확인함</option>
          </select>{' '}
          <button
            type="button"
            onClick={() => {
              const msg = onResource(it.key, { title, url, status });
              setError(msg);
              if (!msg) { setTitle(''); setUrl(''); }
            }}
          >
            자료 추가
          </button>
          {error ? <p role="alert">{error}</p> : null}
        </div>
      ) : null}
      <p><small>계획 규칙 {plan.rules} · 출처: 규칙 계산</small></p>
    </li>
  );
}

export function GrowthPlanPanel({ state: journal }: PanelProps) {
  const state: ConnectionState = useMemo(
    () => ({
      facts: journal.facts, jobs: journal.jobs, identityReviews: journal.identityReviews,
      marketFamilies: journal.marketFamilies, profileKey: journal.profileKey, profileRevision: journal.profileRevision,
    }),
    [journal],
  );
  const [target, setTarget] = useState('');
  const [constraints, setConstraints] = useState<Constraints>(defaultConstraints);
  const [accepted, setAccepted] = useState<GrowthPlan | null>(null);
  const [formError, setFormError] = useState('');
  const familyId = state.marketFamilies.some((f) => f.id === target) ? target : (state.marketFamilies[0]?.id ?? '');
  const plan = useMemo(
    () => (familyId ? buildGrowthPlan({ state, familyId, constraints, connections: journal.connectionReviews }) : undefined),
    [state, familyId, constraints, journal.connectionReviews],
  );
  const fresh = useMemo(() => (accepted ? planFreshness(accepted, plan) : null), [accepted, plan]);
  const update = (next: unknown): string => {
    const r = parseConstraints(next);
    if (!r.ok) return '입력값이 허용 범위를 벗어났습니다. 시간, 기간, 링크 형식을 확인해 주세요.';
    setConstraints(r.value);
    return '';
  };
  const labelOf = (plan: GrowthPlan | null | undefined, key: string) => plan?.items.find((i) => i.key === key)?.label ?? key.split(':').pop() ?? key;

  return (
    <section aria-labelledby="growth-plan-heading">
      <h2 id="growth-plan-heading">성장 계획 <small>이번 방문에서만 · 저장되지 않음</small></h2>
      <p>
        선택한 직무군의 저장 공고 요건과 내 검토 상태로 주간 계획을 계산합니다. 점수나 합격 가능성은 없고, 소요 시간은 추정치입니다.
        모르는 요건은 학습이 아니라 확인이 먼저입니다. 과제를 끝내도 역량이 생긴 것으로 기록하지 않습니다.
      </p>
      {state.marketFamilies.length === 0 ? (
        <p>저장한 직무군이 없습니다. 위의 직무군 표본에서 직무군을 저장하면 계획을 계산할 수 있습니다.</p>
      ) : (
        <>
          <div>
            <label htmlFor="plan-family">목표 직무군</label>{' '}
            <select id="plan-family" value={familyId} onChange={(e) => setTarget(e.target.value)}>
              {state.marketFamilies.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          <fieldset>
            <legend>내 조건</legend>
            <label htmlFor="plan-hours">주당 시간</label>{' '}
            <input id="plan-hours" type="number" min={1} max={40} step={0.5} value={constraints.hoursPerWeek}
              onChange={(e) => setFormError(update({ ...constraints, hoursPerWeek: Number(e.target.value) }))} />{' '}
            <label htmlFor="plan-weeks">기간(주)</label>{' '}
            <input id="plan-weeks" type="number" min={1} max={12} value={constraints.horizonWeeks}
              onChange={(e) => setFormError(update({ ...constraints, horizonWeeks: Number(e.target.value) }))} />{' '}
            <label htmlFor="plan-lang">자료 언어 선호</label>{' '}
            <select id="plan-lang" value={constraints.language} onChange={(e) => setFormError(update({ ...constraints, language: e.target.value }))}>
              <option value="ko">한국어</option><option value="de">독일어</option><option value="en">영어</option>
            </select>{' '}
            <label htmlFor="plan-budget">예산(유로, 비우면 미정)</label>{' '}
            <input id="plan-budget" type="number" min={0} max={10000} value={constraints.budgetEur ?? ''}
              onChange={(e) => setFormError(update({ ...constraints, budgetEur: e.target.value === '' ? null : Number(e.target.value) }))} />
            <p>
              <label htmlFor="plan-ob">현재 일정·의무(내 메모)</label>{' '}
              <input id="plan-ob" value={constraints.obligations} maxLength={300}
                onChange={(e) => setFormError(update({ ...constraints, obligations: e.target.value }))} />
            </p>
            {formError ? <p role="alert">{formError}</p> : null}
          </fieldset>

          {!plan ? null : (
            <>
              <p role="status">
                {plan.sample.frequency
                  ? `저장 표본 ${plan.sample.denominator}건(고유 공고 기준)으로 정렬했습니다.`
                  : `고유 공고 ${plan.sample.denominator}건뿐이라 ${plan.sample.threshold}건 미만입니다. 빈도 없이 예시로만 정렬합니다.`}
                {' '}기간 용량 {hours(plan.capacityMinutes)} 중 {hours(plan.scheduledMinutes)}를 배치했습니다.
              </p>
              {fresh && !fresh.fresh ? (
                <div role="alert" className="record" data-state="stale">
                  <strong>수락한 계획의 근거가 바뀌었습니다.</strong> {fresh.reasons.join(' ')}
                  {fresh.added.length ? <p>새로 생긴 항목: {fresh.added.map((k) => labelOf(plan, k)).join(', ')}</p> : null}
                  {fresh.removed.length ? <p>사라진 항목: {fresh.removed.map((k) => labelOf(accepted, k)).join(', ')}</p> : null}
                  {fresh.changed.length ? <p>상태가 달라진 항목: {fresh.changed.map((k) => labelOf(plan, k)).join(', ')}</p> : null}
                  <p>수락한 계획은 그대로 두었습니다. 아래 계산이 새 근거입니다.</p>
                  <button type="button" onClick={() => setAccepted(plan)}>지금 계산을 수락 계획으로 교체</button>
                </div>
              ) : null}
              {accepted && fresh?.fresh ? <p role="status">수락한 계획과 현재 근거가 같습니다.</p> : null}

              {plan.items.length === 0 ? (
                <p>이 직무군의 저장 공고에서 계획할 요건이 없습니다. 공고를 검토하지 않았거나, 요건을 모두 충족으로 표시했습니다. 없는 요건을 만들어 내지 않습니다.</p>
              ) : (
                <>
                  <h3>우선순위</h3>
                  <p>정렬 기준: 필수 차이 → 필수 모름 → 필수 일부 충족 → 그 외, 같은 단계 안에서는 표본 빈도(5건 이상일 때만), 이름순.</p>
                  <ol>
                    {plan.items.map((it) => (
                      <Item key={it.key} it={it} plan={plan} state={state}
                        onEffort={(key, minutes) => {
                          const next = { ...constraints.effortMinutes };
                          if (minutes === null) delete next[key]; else next[key] = minutes;
                          setFormError(update({ ...constraints, effortMinutes: next }));
                        }}
                        onResource={(key, r) =>
                          update({ ...constraints, resources: { ...constraints.resources, [key]: [...(constraints.resources[key] ?? []), r] } })
                        }
                        onRemoveResource={(key, i) =>
                          setFormError(update({ ...constraints, resources: { ...constraints.resources, [key]: (constraints.resources[key] ?? []).filter((_, n) => n !== i) } }))
                        }
                      />
                    ))}
                  </ol>
                  <h3>주간 배치</h3>
                  <ol aria-label="주간 계획">
                    {plan.weeks.map((w) => (
                      <li key={w.week}>
                        {w.week}주차 · {hours(w.minutes)} / {hours(Math.round(constraints.hoursPerWeek * 60))}
                        {w.items.length ? (
                          <ul>{w.items.map((x) => <li key={x.key}>{labelOf(plan, x.key)} · {hours(x.minutes)}</li>)}</ul>
                        ) : <span> · 비어 있음</span>}
                      </li>
                    ))}
                  </ol>
                  {plan.unscheduled.length ? (
                    <p>기간 안에 담기지 않은 항목: {plan.unscheduled.map((k) => labelOf(plan, k)).join(', ')}. 기간이나 주당 시간을 늘리거나 소요 시간을 고쳐 보세요.</p>
                  ) : null}
                  <button type="button" onClick={() => setAccepted(plan)}>이 계획 수락(이번 방문에서만)</button>
                </>
              )}

              <h3>배우면서 지원하기</h3>
              <p>계획 진행과 상관없이, 저장한 공고를 기존 검토 구간으로 보여 줍니다. 지원은 자동으로 하지 않습니다.</p>
              {plan.applyWhileLearning.length === 0 ? <p>지금 검토하거나 확인해 볼 저장 공고가 없습니다.</p> : null}
              <ul>
                {plan.applyWhileLearning.map((j) => (
                  <li key={j.jobId} className="record" data-band={j.band}>
                    <strong>{j.title}</strong> · {j.company} <small>{bandKo[j.band]}</small>
                    {j.unknownMandatory.length ? (
                      <ul>{j.unknownMandatory.map((q) => <li key={q}>확인할 필수 요건: <span lang="de">{q}</span></li>)}</ul>
                    ) : null}
                  </li>
                ))}
              </ul>
              <ul>{plan.limitations.map((l) => <li key={l}><small>{l}</small></li>)}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
