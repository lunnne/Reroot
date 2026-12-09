import { useEffect, useMemo, useState } from 'react';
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
import { toRoleFamily, type MarketFamilyRow, type MarketObservationInput } from '../shared/memory';
import type { PanelProps } from './client';

/**
 * Role-family sample, requirement labels and a search-plan preview. Everything here is
 * computed in the browser from jobs the owner already saved. The owner can save a family
 * (name, terms, sample, own corrections) and reopen it; the summary itself is never stored.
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

const toInput = (o: MarketObservationInput): MarketObservationInput => ({
  jobId: o.jobId, quote: o.quote, kind: o.kind, category: o.category, skillKey: o.skillKey, skillLabel: o.skillLabel,
  origin: o.origin, confirmed: o.confirmed, ignored: o.ignored, reviewRevision: o.reviewRevision,
});
const sign = (f: RoleFamily, sel: ReadonlySet<string>, fix: ReadonlyMap<string, MarketObservationInput>) =>
  JSON.stringify([f, [...sel].sort(), [...fix].sort(([a], [b]) => (a < b ? -1 : 1))]);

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
  // A saved custom label is not in the catalog list: reopen it as a custom label with its own text.
  const customFix = !!fix?.skillKey && !CATALOG.some((c) => c.key === fix.skillKey);
  const [skill, setSkill] = useState(
    customFix ? '__custom' : (fix?.skillKey ?? (rule.status === 'proposed' ? rule.keys[0]! : '')),
  );
  const [custom, setCustom] = useState(customFix ? (fix?.skillLabel ?? '') : '');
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

export function Market({ state, save, run }: PanelProps) {
  const [family, setFamily] = useState<RoleFamily>(() => familyFromConcept('onboarding-training', 'target')!);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Every saved or new owner label, with the job review revision it was made against.
  const [labels, setLabels] = useState<ReadonlyMap<string, MarketObservationInput>>(new Map());
  const [newTerm, setNewTerm] = useState('');
  const [savedId, setSavedId] = useState<string | undefined>();
  const [baseline, setBaseline] = useState<string | undefined>();
  const [pending, setPending] = useState<string | undefined>();
  const [generation, setGeneration] = useState(0);
  const currentRevision = (jobId: string) => state.jobs.find((j) => j.id === jobId)?.reviewRevision ?? 0;
  const labelId = (o: MarketObservationInput) => correctionId(o.jobId, o.quote);
  const fresh = (o: MarketObservationInput) => state.jobs.some((j) => j.id === o.jobId) && o.reviewRevision === currentRevision(o.jobId);
  // Only labels made against the review that is stored now count. Changed evidence needs a new review.
  const corrections = useMemo<Corrections>(() => {
    const out = new Map<string, Correction>();
    for (const o of labels.values())
      if (fresh(o) && o.confirmed)
        out.set(labelId(o), { skillKey: o.skillKey, skillLabel: o.skillLabel, category: o.category, kind: o.kind, ignore: o.ignored });
    return out;
  }, [labels, state.jobs]);
  const stale = [...labels.values()].filter((o) => !fresh(o));
  const missing = stale.some((o) => !state.jobs.find((j) => j.id === o.jobId)?.requirements.some((r) => r.quote === o.quote));
  const signature = sign(family, selected, labels);
  const saved = state.marketFamilies.find((f) => f.id === savedId);
  const dirty = baseline === undefined ? selected.size > 0 || labels.size > 0 : signature !== baseline;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // After a first save the server has issued the ID: find the family by its name.
  useEffect(() => {
    if (!pending) return;
    const row = state.marketFamilies.find((f) => f.name === pending);
    if (row) {
      setSavedId(row.id);
      setPending(undefined);
    }
  }, [pending, state.marketFamilies]);
  const load = (row: MarketFamilyRow) => {
    const next = toRoleFamily(row);
    const nextSelected = new Set(row.sampleJobIds);
    setFamily(next);
    setSelected(nextSelected);
    const nextLabels = new Map(row.observations.map((o): [string, MarketObservationInput] => [labelId(o), toInput(o)]));
    setLabels(nextLabels);
    setSavedId(row.id);
    setGeneration((g) => g + 1);
    setBaseline(sign(next, nextSelected, nextLabels));
  };
  const open = (row: MarketFamilyRow) => {
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 버리고 저장된 직무군을 열까요?')) return;
    load(row);
  };
  // After an explicit revalidation the server holds the new pin: reload the editor from it.
  const [syncAt, setSyncAt] = useState<{ id: string; revision: number } | undefined>();
  useEffect(() => {
    if (!syncAt || state.revision <= syncAt.revision) return;
    const row = state.marketFamilies.find((f) => f.id === syncAt.id);
    if (row) load(row);
    setSyncAt(undefined);
  }, [syncAt, state.revision]);
  // A new or different family never overwrites the saved one that was open before.
  const detach = (next: RoleFamily) => {
    if ((savedId || labels.size) && !window.confirm('다른 직무군으로 바꾸면 저장된 직무군과의 연결이 끊기고, 이 화면의 확인한 분류는 비워집니다. 계속할까요?')) return;
    setFamily(next);
    setSavedId(undefined);
    setBaseline(undefined);
    setLabels(new Map());
    setGeneration((g) => g + 1);
  };
  const startNew = () => {
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 버리고 새 직무군을 시작할까요?')) return;
    setFamily(familyFromConcept('onboarding-training', 'target')!);
    setSelected(new Set());
    setLabels(new Map());
    setSavedId(undefined);
    setBaseline(undefined);
    setGeneration((g) => g + 1);
  };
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
    setLabels((old) => {
      const copy = new Map(old);
      for (const [id, fix] of next) {
        if (fix === null) {
          copy.delete(id);
          continue;
        }
        const cut = id.indexOf('\n');
        const jobId = id.slice(0, cut);
        const quote = id.slice(cut + 1);
        const req = state.jobs.find((j) => j.id === jobId)?.requirements.find((r) => r.quote === quote);
        if (!req) continue;
        const skill = fix.category === 'skill' && !fix.ignore;
        copy.set(id, {
          jobId, quote, kind: fix.ignore ? req.kind : (fix.kind ?? req.kind),
          category: fix.ignore ? 'unclear' : fix.category,
          skillKey: skill ? fix.skillKey : null, skillLabel: skill ? fix.skillLabel : null,
          origin: 'owner', confirmed: true, ignored: !!fix.ignore,
          reviewRevision: currentRevision(jobId),
        });
      }
      return copy;
    });
  const removeLabel = (o: MarketObservationInput) =>
    setLabels((old) => {
      const copy = new Map(old);
      copy.delete(labelId(o));
      return copy;
    });
  // A label that is saved and stale can be re-confirmed for that exact quote, by the server only.
  const isSaved = (o: MarketObservationInput) =>
    !!saved?.observations.some((x) => x.jobId === o.jobId && x.quote === o.quote && x.reviewRevision === o.reviewRevision);
  const revalidateLabel = (o: MarketObservationInput) => {
    if (!savedId) return;
    setSyncAt({ id: savedId, revision: state.revision });
    run(() => save({ action: 'market_revalidate', id: savedId, items: [{ jobId: o.jobId, quote: o.quote }] }));
  };
  const storedObservations = (): MarketObservationInput[] => [...labels.values()].filter((o) => selected.has(o.jobId));
  const saveFamily = () => {
    const stored = savedId && state.marketFamilies.some((f) => f.id === savedId) ? savedId : undefined;
    if (!stored) setPending(family.name);
    run(async () => {
      await save({
        action: 'market_family_save', ...(stored ? { id: stored } : {}),
        name: family.name, relation: family.relation, conceptKeys: family.conceptKeys, terms: family.terms,
        sampleJobIds: [...selected], observations: storedObservations(),
        basis: { profileKey: state.profileKey, profileRevision: state.profileRevision },
      });
      setBaseline(signature);
    });
  };
  const canSave = !!family.name.trim() && !missing && !stale.some((o) => !state.marketFamilies.some((f) => f.id === savedId && f.observations.some((x) => x.jobId === o.jobId && x.quote === o.quote && x.reviewRevision === o.reviewRevision)));
  const choices = CATALOG.filter((c) => c.roles.en.length);
  const dates = summary.dates;
  return (
    <section aria-labelledby="market-heading">
      <h2 id="market-heading">직무군 시장 표본</h2>
      <p>
        <small>
          직접 고른 저장 공고만으로 만든 표본이며 독일 전체 시장이 아닙니다. 단어가 일치한 규칙 제안이고,
          “직접 확인함”으로 표시한 것만 내가 확인한 값입니다. 저장한 직무군은 다시 열 수 있고,
          “직무군 저장”을 누르기 전에는 저장되지 않습니다.
        </small>
      </p>

      <details>
      <summary>표본 고르기, 요건 문장 검토, 검색어 계획 열기</summary>
      <h3>저장된 직무군</h3>
      {!state.marketFamilies.length && <p>저장된 직무군이 없습니다.</p>}
      <ul>
        {state.marketFamilies.map((row) => {
          const stale = row.observations.filter((o) => o.stale).length;
          return (
            <li key={row.id} className="record">
              <strong>{row.name}</strong> <small>· {relationKo[row.relation]} · 표본 {row.sampleJobIds.length}건 · 직접 확인 {row.observations.filter((o) => !o.stale).length}개</small>
              {stale > 0 && <p role="status">공고 검토가 바뀐 확인 {stale}개는 집계에서 제외했습니다.</p>}
              <button type="button" onClick={() => open(row)}>열기</button>{' '}
              <button type="button" onClick={() => { if (window.confirm((savedId === row.id && dirty ? '저장하지 않은 변경도 함께 사라집니다. ' : '') + '이 직무군과 저장된 표본·확인을 삭제할까요? 되돌릴 수 없습니다.')) { if (savedId === row.id) { setSavedId(undefined); setBaseline(undefined); } run(() => save({ action: 'market_family_delete', id: row.id })); } }}>삭제</button>
            </li>
          );
        })}
      </ul>
      <p role="status">
        {dirty ? '저장하지 않은 변경이 있습니다.' : saved ? '저장된 상태입니다: ' + saved.name : '저장된 직무군과 연결되지 않았습니다.'}
      </p>
      <label>
        직무군 이름
        <input value={family.name} maxLength={80} onChange={(e) => setFamily({ ...family, name: e.target.value })} />
      </label>
      <button type="button" disabled={(!dirty && !!saved) || !canSave} onClick={saveFamily}>직무군 저장</button>{' '}
      <button type="button" onClick={startNew}>새 직무군 시작</button>
      {stale.length > 0 && (
        <>
          <h4>다시 확인이 필요한 분류 ({stale.length})</h4>
          <p role="status"><small>공고 검토가 바뀌어 집계에서 뺐습니다. 지우지 않고 보존합니다. 바뀐 검토를 읽은 뒤 이 문장만 다시 확인하거나(저장 후), 분류를 직접 고치거나, 제거하세요.{missing ? ' 원문이 사라진 분류가 있어 먼저 제거해야 저장할 수 있습니다.' : ''}</small></p>
          <ul>
            {stale.map((o) => (
              <li key={labelId(o)} className="record">
                <blockquote lang="und">{o.quote}</blockquote>
                <small>{o.ignored ? '제외' : (o.skillLabel ?? categoryKo[o.category])}</small>{' '}
                {isSaved(o) && (
                  <button type="button" onClick={() => revalidateLabel(o)} disabled={dirty || !state.jobs.find((j) => j.id === o.jobId)?.requirements.some((r) => r.quote === o.quote)} title={dirty ? '먼저 저장하세요' : undefined}>현재 검토 기준으로 다시 확인</button>
                )}{' '}
                <button type="button" onClick={() => removeLabel(o)}>제거</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <label>
        직무군
        <select
          value={choices.some((c) => c.key === family.id) ? family.id : '__own'}
          onChange={(e) => {
            const next = familyFromConcept(e.target.value, family.relation);
            if (next) detach(next);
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
          <p><small>원문은 그대로 두고 분류만 바꿉니다. 직무군을 저장해야 분류가 남습니다.</small></p>
          {lines.map((o) => (
            <Line key={generation + correctionId(o.jobId, o.quote)} jobId={o.jobId} quote={o.quote} kind={o.kind} corrections={corrections} set={merge} />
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
            <button key={f.id} type="button" onClick={() => detach(f)}>
              {f.name} 보기
            </button>
          ))}
        </>
      )}
      </details>
    </section>
  );
}
