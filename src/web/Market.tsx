import { useMemo, useState } from 'react';
import {
  CATALOG,
  adjacentFamilies,
  buildSearchPlan,
  correctionId,
  customKey,
  familyFromConcept,
  observations,
  proposeSkill,
  relations,
  requirementKinds,
  sampleEntries,
  summarize,
  withTerm,
  type Category,
  type Correction,
  type Corrections,
  type Kind,
  type RoleFamily,
} from '../shared/market';
import type { PanelProps } from './client';

/**
 * Role-family sample, requirement labels and a search-plan preview. Everything here is
 * computed in the browser from jobs the owner already saved. Corrections and term choices
 * live only in this visit: nothing is stored until a migration is approved.
 */
const relationKo = { current: '현재 직무', target: '목표 직무', adjacent: '인접 직무', exploratory: '탐색(가설)' };
const kindKo: Record<Kind, string> = { mandatory: '필수', preferred: '우대', responsibility: '담당 업무', unclear: '미분류' };
const categoryKo: Record<Category, string> = { skill: '역량', credential: '자격·학위', condition: '근무 조건', unclear: '미분류' };
const statusKo = {
  included: '집계 포함',
  example: '공고 식별 링크 없음 · 개별 사례만',
  duplicate: '같은 공고 링크 · 집계 제외',
  stale: '경력 변경 후 재검토 필요 · 집계 제외',
  missing: '저장된 요건 검토 없음 · 집계 제외',
  dismissed: '제외한 공고 · 집계 제외',
};
const proposalKo = {
  proposed: '규칙 제안',
  ambiguous: '여러 역량 · 직접 선택',
  unmapped: '해당 없음 · 직접 선택',
  negated: '부정 표현 · 요건 아님으로 보류',
  credential: '자격·학위',
  condition: '근무 조건',
};
const dateFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Europe/Berlin', dateStyle: 'medium' });
const count = (n: number | null) => (n === null ? '표시 안 함' : String(n));

function Line({
  jobId,
  quote,
  kind,
  corrections,
  set,
}: {
  jobId: string;
  quote: string;
  kind: Kind;
  corrections: Corrections;
  set: (next: Map<string, Correction | null>) => void;
}) {
  const id = correctionId(jobId, quote);
  const fix = corrections.get(id);
  const rule = proposeSkill(quote);
  const [skill, setSkill] = useState(fix?.skillKey ?? (rule.status === 'proposed' ? rule.keys[0]! : ''));
  const [custom, setCustom] = useState('');
  const [category, setCategory] = useState<Category | 'ignore'>(fix?.ignore ? 'ignore' : (fix?.category ?? rule.category));
  const [kindValue, setKind] = useState<Kind>(fix?.kind ?? kind);
  const apply = () => {
    if (category === 'ignore') {
      set(new Map([[id, { skillKey: null, skillLabel: null, category: 'unclear', ignore: true }]]));
      return;
    }
    const isSkill = category === 'skill';
    const key = !isSkill || !skill ? null : skill === '__custom' ? customKey(custom) : skill;
    const label = !key ? null : skill === '__custom' ? custom.trim() : (CATALOG.find((c) => c.key === key)?.label ?? key);
    set(new Map([[id, { skillKey: key, skillLabel: label, category, kind: kindValue }]]));
  };
  return (
    <div className="record">
      <small>원문</small>
      <blockquote lang="und">{quote}</blockquote>
      <p>
        <small>
          {proposalKo[rule.status]}
          {fix ? ' · 직접 확인함' : ''}
        </small>
      </p>
      <label>
        문장 유형
        <select value={category} onChange={(e) => setCategory(e.target.value as Category | 'ignore')}>
          {(Object.keys(categoryKo) as Category[]).map((c) => (
            <option key={c} value={c}>{categoryKo[c]}</option>
          ))}
          <option value="ignore">이 문장은 제외</option>
        </select>
      </label>
      {category === 'skill' && (
        <label>
          역량 선택
          <select value={skill} onChange={(e) => setSkill(e.target.value)}>
            <option value="">선택 안 함</option>
            {CATALOG.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
            <option value="__custom">직접 입력…</option>
          </select>
        </label>
      )}
      {category === 'skill' && skill === '__custom' && (
        <label>
          역량 이름
          <input value={custom} maxLength={80} onChange={(e) => setCustom(e.target.value)} />
        </label>
      )}
      <label>
        요건 종류
        <select value={kindValue} onChange={(e) => setKind(e.target.value as Kind)}>
          {requirementKinds.map((k) => (
            <option key={k} value={k}>{kindKo[k]}</option>
          ))}
        </select>
      </label>
      <button type="button" disabled={category === 'skill' && skill === '__custom' && !custom.trim()} onClick={apply}>
        이 분류로 확인
      </button>{' '}
      {fix && (
        <button type="button" onClick={() => set(new Map([[id, null]]))}>
          확인 취소
        </button>
      )}
    </div>
  );
}

export function Market({ state }: Pick<PanelProps, 'state'>) {
  const [family, setFamily] = useState<RoleFamily>(() => familyFromConcept('onboarding-training', 'target')!);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [corrections, setCorrections] = useState<Corrections>(new Map());
  const [newTerm, setNewTerm] = useState('');
  const sample = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  const summary = useMemo(() => summarize(sample, selected, family, corrections), [state, selected, family, corrections]);
  const plan = useMemo(() => buildSearchPlan(family, state.facts), [family, state.facts]);
  const entries = useMemo(() => sampleEntries(sample, selected), [state, selected]);
  const lines = useMemo(() => observations(entries, family.id, corrections), [entries, family, corrections]);
  const adjacent = useMemo(
    () => adjacentFamilies(state.facts).filter((f) => f.id !== family.id),
    [state.facts, family.id],
  );
  const merge = (next: Map<string, Correction | null>) =>
    setCorrections((old) => {
      const copy = new Map(old);
      for (const [k, v] of next) if (v === null) copy.delete(k); else copy.set(k, v);
      return copy;
    });
  const choices = CATALOG.filter((c) => c.roles.en.length);
  const dates = summary.dates;
  return (
    <section aria-labelledby="market-heading">
      <h2 id="market-heading">직무군 시장 표본</h2>
      <p>
        <small>
          직접 고른 저장 공고만으로 만든 표본이며 독일 전체 시장이 아닙니다. 단어가 일치한 규칙 제안이고,
          “직접 확인함”으로 표시한 것만 내가 확인한 값입니다. 이 화면의 수정은 이번 방문에서만 유지되며
          아직 저장되지 않습니다.
        </small>
      </p>

      <details>
      <summary>표본 고르기, 요건 문장 검토, 검색어 계획 열기</summary>
      <label>
        직무군
        <select
          value={choices.some((c) => c.key === family.id) ? family.id : '__own'}
          onChange={(e) => {
            const next = familyFromConcept(e.target.value, family.relation);
            if (next) setFamily(next);
          }}
        >
          {choices.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
          {!choices.some((c) => c.key === family.id) && <option value="__own">{family.name}</option>}
        </select>
      </label>
      <label>
        이 직무군은
        <select value={family.relation} onChange={(e) => setFamily({ ...family, relation: e.target.value as RoleFamily['relation'] })}>
          {relations.map((r) => (
            <option key={r} value={r}>{relationKo[r]}</option>
          ))}
        </select>
      </label>
      <p><small>직무군에 속한다는 것은 가능성이며, 개별 공고에 지금 지원할 준비가 됐다는 뜻이 아닙니다.</small></p>

      <h3>표본 공고 고르기</h3>
      {!state.jobs.length && <p>저장한 공고가 없습니다. 공고 연구에서 공고 원문을 먼저 기록하세요.</p>}
      <fieldset>
        <legend>비교할 공고</legend>
        {state.jobs.map((job) => {
          const entry = entries.find((e) => e.job.id === job.id);
          return (
            <label key={job.id} className="check">
              <input
                type="checkbox"
                checked={selected.has(job.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(job.id); else next.delete(job.id);
                  setSelected(next);
                }}
              />{' '}
              {job.title}
              {entry && <small> · {statusKo[entry.status]}</small>}
            </label>
          );
        })}
      </fieldset>

      <h3>표본 요약</h3>
      {!summary.selected ? (
        <p>공고를 하나 이상 선택하면 요약이 표시됩니다.</p>
      ) : (
        <>
          <p>
            집계에 포함된 서로 다른 공고 <strong>{summary.denominator}건</strong> / 선택 {summary.selected}건
            {dates && <> · 수집일 {dateFmt.format(new Date(dates.first))} – {dateFmt.format(new Date(dates.last))}</>}
          </p>
          <p>
            <small>
              제외: 중복 링크 {summary.excluded.duplicate} · 제외한 공고 {summary.excluded.dismissed} · 요건 검토 없음{' '}
              {summary.excluded.missing} · 경력 변경 후 재검토 필요 {summary.excluded.stale} · 링크 없음(사례만){' '}
              {summary.excluded.unidentified}
            </small>
          </p>
          {summary.excluded.stale > 0 && (
            <p role="status">경력 근거가 바뀐 뒤 다시 검토하지 않은 공고는 집계에서 뺐습니다. 공고 연구에서 요건을 다시 저장하세요.</p>
          )}
          {summary.sources.length > 0 && (
            <p><small>출처 도메인: {summary.sources.map((s) => `${s.host} ${s.jobs}건`).join(', ')} · 게시 여부는 확인하지 않았습니다.</small></p>
          )}
          {!summary.frequency && (
            <p role="status">
              식별 가능한 서로 다른 공고가 {summary.threshold}건 미만이라({summary.denominator}건) 빈도는 표시하지 않고 개별 사례만 보여 줍니다.
            </p>
          )}
          <table>
            <caption>역량별 요건 (표본 안에서 공고 수)</caption>
            <thead>
              <tr>
                <th scope="col">역량</th>
                <th scope="col">공고 수</th>
                <th scope="col">직접 확인</th>
                <th scope="col">필수</th>
                <th scope="col">우대</th>
                <th scope="col">담당 업무</th>
                <th scope="col">미분류</th>
              </tr>
            </thead>
            <tbody>
              {summary.skills.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{count(row.jobs)}{row.jobs !== null && ` / ${summary.denominator}`}</td>
                  <td>{count(row.confirmedJobs)}</td>
                  <td>{count(row.mandatory)}</td>
                  <td>{count(row.preferred)}</td>
                  <td>{count(row.responsibility)}</td>
                  <td>{count(row.unclear)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!summary.skills.length && <p>분류된 역량이 아직 없습니다. 아래 문장에서 직접 분류할 수 있습니다.</p>}
          {summary.needsOwner.ambiguous + summary.needsOwner.unmapped + summary.needsOwner.negated > 0 && (
            <p>
              <small>
                직접 정해야 하는 문장: 여러 역량 {summary.needsOwner.ambiguous} · 해당 없음 {summary.needsOwner.unmapped} · 부정 표현{' '}
                {summary.needsOwner.negated}. 이 문장들은 집계에 넣지 않았습니다.
              </small>
            </p>
          )}
          {(summary.credentials.length > 0 || summary.conditions.length > 0) && (
            <>
              <h4>자격·학위와 근무 조건 (역량 빈도와 따로 표시)</h4>
              <ul>
                {[...summary.credentials, ...summary.conditions].map((c, i) => (
                  <li key={i}><blockquote lang="und">{c.quote}</blockquote><small>{c.title}</small></li>
                ))}
              </ul>
            </>
          )}
          <h3>요건 문장 검토</h3>
          <p><small>원문은 그대로 두고 분류만 바꿉니다. 분류 변경은 이번 방문에서만 유지됩니다.</small></p>
          {lines.map((o) => (
            <Line key={correctionId(o.jobId, o.quote)} jobId={o.jobId} quote={o.quote} kind={o.kind} corrections={corrections} set={merge} />
          ))}
        </>
      )}

      <h3>검색어 계획 미리보기</h3>
      <p>
        <small>
          검색은 자동으로 실행되지 않습니다. 확인한 검색어만 아래 목록에 들어가며, 공고 연구의 직접 검색에서 직접 사용하세요.
          예약 브리핑 권한과는 별개입니다. 연락처, 민감한 속성, 내 경력 문장은 검색어에서 제외합니다.
        </small>
      </p>
      <ul>
        {family.terms.map((t, i) => (
          <li key={t.text + i}>
            <label className="check">
              <input
                type="checkbox"
                checked={t.confirmed}
                onChange={(e) =>
                  setFamily({
                    ...family,
                    terms: family.terms.map((x, j) => (j === i ? { ...x, confirmed: e.target.checked, origin: e.target.checked ? 'owner' : x.origin } : x)),
                  })
                }
              />{' '}
              {t.text} <small>({t.language === 'de' ? '독일어' : t.language === 'ko' ? '한국어' : '영어'} · {t.origin === 'owner' ? '직접 입력/확인' : '규칙 제안'})</small>
            </label>
          </li>
        ))}
      </ul>
      <label>
        검색어 직접 추가
        <input value={newTerm} maxLength={40} onChange={(e) => setNewTerm(e.target.value)} />
      </label>
      <button
        type="button"
        disabled={!newTerm.trim()}
        onClick={() => {
          setFamily(withTerm(family, newTerm));
          setNewTerm('');
        }}
      >
        검색어 추가
      </button>
      <p>
        <strong>확인한 검색어 {plan.queryTerms.length}개</strong>
        {plan.queryTerms.length ? ': ' + plan.queryTerms.map((t) => t.text).join(' · ') : ' — 아직 없습니다. 위에서 사용할 검색어를 확인하세요.'}
      </p>
      {plan.blocked.length > 0 && (
        <ul>
          {plan.blocked.map((b, i) => (
            <li key={i} role="alert">검색어에서 제외됨: {b.text} — {b.reason}</li>
          ))}
        </ul>
      )}
      {adjacent.length > 0 && (
        <>
          <h4>인접 직무 제안 (탐색용 가설)</h4>
          <p><small>확인한 경력 문장에 단어가 일치해 제안합니다. 능력이나 채용 가능성에 대한 판단이 아닙니다.</small></p>
          {adjacent.map((f) => (
            <button key={f.id} type="button" onClick={() => setFamily(f)}>
              {f.name} 보기
            </button>
          ))}
        </>
      )}
      </details>
    </section>
  );
}
