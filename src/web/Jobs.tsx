import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  feedSchema,
  jobInput,
  providerStatus,
  unifiedSchema,
  type Provider,
  type SourceOutcome,
  requirement,
  review,
  type Job,
} from '../shared/journal';
import { suggestedEvidence } from '../shared/analysis';
import { assess, assessmentText, nextAction } from '../shared/assessment';
import { Shortlist } from './Shortlist';
import { errorMessage, request, type PanelProps } from './client';
type Coverage = z.infer<typeof feedSchema>['coverage'];
type SearchMode = Provider | 'all';
type Item = z.infer<typeof feedSchema>['items'][number];
const providerNames: Record<Provider, string> = {
  arbeitnow: 'Arbeitnow',
  adzuna: 'Adzuna',
};
const providerLinks: Record<Provider, string> = {
  arbeitnow: 'https://www.arbeitnow.com/',
  adzuna: 'https://www.adzuna.de/',
};

const empty = { title: '', company: '', description: '', url: '' };
const statusNames = {
  unknown: '확인 필요',
  met: '충족',
  partial: '부분 충족',
  gap: '확인한 차이',
};
const kindNames = {
  mandatory: '필수',
  preferred: '우대',
  unclear: '분류 확인',
  responsibility: '담당 업무',
};
const stopText: Record<Coverage['stop'], string> = {
  end: '목록 끝까지 확인했습니다.',
  page_limit:
    '설정한 최대 페이지에서 멈췄고 더 오래된 목록이 남아 있을 수 있습니다.',
  record_limit: '조회 건수 한도에 도달해 일부만 확인했습니다.',
  byte_limit: '응답 크기 한도에 도달해 일부만 확인했습니다.',
  deadline: '조회 시간 한도에 도달해 일부만 확인했습니다.',
  error: '이후 페이지를 불러오지 못해 일부만 확인했습니다.',
  invalid_next: '다음 페이지 정보를 확인할 수 없어 여기서 멈췄습니다.',
  repeated: '같은 목록이 반복되어 여기서 멈췄습니다.',
};
function coverageText(c: Coverage, provider: Provider) {
  if (provider === 'adzuna')
    return `Adzuna 한 번 조회 · ${c.returned}건 표시${c.providerTotal !== undefined ? ` (Adzuna 보고 총 ${c.providerTotal}건)` : ''}${c.skipped ? ` · 링크나 ID를 확인할 수 없어 ${c.skipped}건 제외` : ''}${c.duplicatesRemoved ? ` · 중복 ${c.duplicatesRemoved}건 제외` : ''}. ${c.status === 'complete' ? '조회 결과를 모두 표시했습니다.' : '더 많은 결과가 있을 수 있습니다.'} 최신·유효 여부는 보장되지 않습니다.`;
  const base = `${c.pagesSearched}/${c.maxPages}페이지 · ${c.recordsScanned}건 확인 · 중복 ${c.duplicatesRemoved}건 제외 · 일치 ${c.matched}건 중 ${c.returned}건 표시`;
  return `${c.status === 'partial' ? '일부 결과만 확인됨 · ' : ''}${base}. ${stopText[c.stop]}${c.matched > c.returned ? ' 일치 결과가 많아 관련도 순 상위만 표시합니다.' : ''}`;
}
function Attribution({ provider }: { provider: Provider }) {
  return (
    <p>
      출처 ·{' '}
      <a href={providerLinks[provider]} target="_blank" rel="noreferrer">
        {providerNames[provider]}
      </a>
    </p>
  );
}
function sourceStatusText(src: SourceOutcome) {
  const name = providerNames[src.provider];
  if (src.status === 'disabled')
    return `${name}: 서버 설정이 없어 조회하지 않았습니다. 요청을 보내지 않았습니다.`;
  if (src.status === 'failed')
    return `${name}: 조회 실패 · ${errorMessage(src.error ?? 'SOURCE_ERROR')} 다른 출처의 결과는 그대로 표시됩니다.`;
  const detail = src.coverage ? coverageText(src.coverage, src.provider) : '';
  const lead =
    src.status === 'empty'
      ? `${name}: 결과 없음 (해당 조회 범위에서만)`
      : src.status === 'partial'
        ? `${name}: 일부만 확인됨`
        : `${name}: 조회 완료`;
  return `${lead} · ${src.collected ?? ''} · ${detail}`;
}
function ResultCard({
  item: f,
  provider,
  pick,
}: {
  item: Item;
  provider: Provider;
  pick: (f: { title: string; company: string; url: string }) => void;
}) {
  return (
    <div className="record">
      <a href={f.url} target="_blank" rel="noreferrer">
        {f.title}
      </a>
      <p>
        {f.company} · {f.location}
      </p>
      <p>{f.excerpt}</p>
      {provider === 'adzuna' && (
        <p>
          <a
            href="https://www.adzuna.de/"
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-block', minWidth: 116, minHeight: 23 }}
          >
            Adzuna
          </a>{' '}
          <small>
            요약만 제공 · 링크는 Adzuna 경유이며 고용주 원문이 아닐 수 있습니다
            {f.posted ? ` · 게시 ${f.posted.slice(0, 10)}` : ''}
          </small>
        </p>
      )}
      {f.alsoAt?.map((o) => (
        <p key={o.url}>
          <small>
            같은 링크의 다른 출처 ·{' '}
            <a href={o.url} target="_blank" rel="noreferrer">
              {providerNames[o.provider]}
            </a>
            {o.provider === 'adzuna' && (
              <>
                {' '}
                <a
                  href="https://www.adzuna.de/"
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-block',
                    minWidth: 116,
                    minHeight: 23,
                  }}
                >
                  Adzuna
                </a>
              </>
            )}
          </small>
        </p>
      ))}
      <button onClick={() => pick(f)}>제목과 출처 가져오기</button>
    </div>
  );
}
type Pane = 'add' | 'list' | 'detail';
export type JobsNav = {
  openPage: (page: '지원 관리' | '성장 탐색' | '커리어 지도') => void;
  onSelect?: (jobId: string) => void;
};
const dispositionName = {
  open: '검토 중',
  saved: '저장됨',
  dismissed: '제외됨',
} as const;
export function Jobs(props: PanelProps & JobsNav & { initialJobId: string }) {
  const { run, save, state } = props;
  const [job, setJob] = useState(empty),
    [query, setQuery] = useState(''),
    [location, setLocation] = useState(''),
    [pages, setPages] = useState(3),
    [provider, setProvider] = useState<SearchMode>('arbeitnow'),
    [searching, setSearching] = useState(false),
    [searchOpen, setSearchOpen] = useState(state.jobs.length === 0),
    [all, setAll] = useState<z.infer<typeof unifiedSchema>>(),
    latest = useRef(0),
    [enabled, setEnabled] = useState<Record<string, boolean>>({}),
    [feed, setFeed] = useState<z.infer<typeof feedSchema>>(),
    [selected, select] = useState(props.initialJobId),
    [pane, setPane] = useState<Pane>(
      props.initialJobId || state.jobs.length > 0 ? 'detail' : 'add',
    ),
    [dirty, setDirty] = useState(false),
    [pending, setPending] = useState(''),
    awaitingNew = useRef(false),
    knownIds = useRef(new Set(state.jobs.map((j) => j.id)));
  const { onSelect } = props;
  // The selected vacancy survives leaving and re-entering this page.
  useEffect(() => {
    onSelect?.(selected);
  }, [selected, onSelect]);
  useEffect(() => {
    if (props.initialJobId) document.getElementById('job-records')?.focus();
  }, [props.initialJobId]);
  // A vacancy the owner just recorded becomes the selected one, so the next step is its review.
  useEffect(() => {
    const fresh = state.jobs.find((j) => !knownIds.current.has(j.id));
    knownIds.current = new Set(state.jobs.map((j) => j.id));
    if (fresh && awaitingNew.current) {
      awaitingNew.current = false;
      select(fresh.id);
      setPane('detail');
    }
  }, [state.jobs]);
  // Switching vacancies never drops unsaved review edits silently.
  useEffect(() => {
    if (pending)
      document
        .getElementById('confirm-switch')
        ?.scrollIntoView?.({ block: 'center' });
  }, [pending]);
  const switchTo = (id: string) => {
    if (
      id === (state.jobs.find((j) => j.id === selected) ?? state.jobs[0])?.id
    ) {
      setPane('detail');
      return;
    }
    if (dirty) {
      setPending(id);
      setPane('detail');
      return;
    }
    select(id);
    setPane('detail');
  };
  useEffect(() => {
    request('/discover/providers')
      .then((r) =>
        setEnabled(
          Object.fromEntries(
            providerStatus.parse(r).providers.map((p) => [p.id, p.enabled]),
          ),
        ),
      )
      .catch(() => setEnabled({}));
  }, []);
  // Any input change invalidates an in-flight search so its response is ignored.
  const reset = () => {
    latest.current++;
    setSearching(false);
    setFeed(undefined);
    setAll(undefined);
  };
  const pick = (f: { title: string; company: string; url: string }) =>
    setJob({ ...empty, title: f.title, company: f.company, url: f.url });
  const current = state.jobs.find((j) => j.id === selected) ?? state.jobs[0];
  const listEntries = state.jobs.map((j) => ({
    job: j,
    assessment: assess(j, state.facts, state.profileKey, state.profileRevision),
  }));
  const paneButton = (id: Pane, text: string) => (
    <button
      type="button"
      aria-pressed={pane === id}
      onClick={() => setPane(id)}
    >
      {text}
    </button>
  );
  return (
    <>
      <h1>공고 연구</h1>
      <div
        className="explore-tabs no-print"
        role="group"
        aria-label="공고 연구 보기"
      >
        {paneButton('add', '찾기·추가')}
        {paneButton('list', `저장한 공고 ${state.jobs.length}`)}
        {paneButton('detail', '선택한 공고')}
      </div>
      <div className="explore" data-pane={pane}>
        <div className="explore-side">
          <section className="pane pane-list" aria-labelledby="explore-list-h">
            <h2 id="explore-list-h">저장한 공고</h2>
            {state.jobs.length === 0 ? (
              <p className="quiet">
                아직 기록한 공고가 없습니다. 실제 공고 원문을 붙여 넣으면
                여기에서 요건별로 검토할 수 있습니다.{' '}
                <button
                  type="button"
                  className="text-action"
                  onClick={() => setPane('add')}
                >
                  공고 추가하기
                </button>
              </p>
            ) : (
              <ul className="job-list">
                {listEntries.map(({ job: j, assessment: a }) => (
                  <li key={j.id}>
                    <button
                      type="button"
                      className="job-row"
                      aria-current={current?.id === j.id ? 'true' : undefined}
                      onClick={() => switchTo(j.id)}
                    >
                      <span className="row-title" lang="de">
                        {j.title}
                      </span>
                      <span className="row-meta">
                        {j.company || '회사 미확인'} ·{' '}
                        {dispositionName[j.disposition]}
                        {' · '}
                        {assessmentText(a)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <details className="shortlist-fold">
              <summary>근거가 확인된 후보 목록</summary>
              <Shortlist
                state={state}
                track={(id) =>
                  run(() => save({ action: 'application_create', job: id }))
                }
                open={(id) => switchTo(id)}
              />
            </details>
          </section>
          <section className="pane pane-add" aria-labelledby="explore-add-h">
            <h2 id="explore-add-h" className="sr-only">
              공고 찾기와 추가
            </h2>
            <div className="columns explore-columns">
              <article>
                <h2>공고 원문 기록</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () => {
                      awaitingNew.current = true;
                      try {
                        await save({ action: 'job', job: jobInput.parse(job) });
                      } catch (error) {
                        awaitingNew.current = false;
                        throw error;
                      }
                      setJob(empty);
                    });
                  }}
                >
                  <label>
                    직무명
                    <input
                      value={job.title}
                      required
                      maxLength={250}
                      onChange={(e) =>
                        setJob({ ...job, title: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    회사명 (선택)
                    <input
                      value={job.company}
                      maxLength={250}
                      onChange={(e) =>
                        setJob({ ...job, company: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    원문 링크 (HTTPS)
                    <input
                      type="url"
                      value={job.url}
                      onChange={(e) => setJob({ ...job, url: e.target.value })}
                    />
                  </label>
                  <label>
                    공고 원문
                    <textarea
                      value={job.description}
                      required
                      maxLength={32000}
                      onChange={(e) =>
                        setJob({ ...job, description: e.target.value })
                      }
                    />
                  </label>
                  <button>공고 기록</button>
                </form>
              </article>
              <aside>
                <details
                  className="search-fold"
                  open={searchOpen}
                  onToggle={(e) => setSearchOpen(e.currentTarget.open)}
                >
                <summary>독일 공고 검색</summary>
                <p>
                  {provider === 'all'
                    ? '설정된 모든 출처를 한 번씩 조회합니다(Arbeitnow 최대 3페이지, Adzuna 1페이지). 약관상 결과를 섞어 재정렬하지 않고 출처별로 나누어 각 출처의 자체 순서로 보여 줍니다. 출처마다 지역 검색 방식이 다릅니다. '
                    : provider === 'adzuna'
                      ? 'Adzuna Germany 검색 결과 최대 25건을 한 번 조회합니다. 요약만 제공되며 지역은 해당 장소 중심의 반경 검색(기본 약 5km)입니다. '
                      : 'Arbeitnow 최근 목록을 최대 3페이지까지 순서대로 조회해 독일어·영어 검색어로 찾습니다. '}
                  목록에 있다고 현재 모집 중이라는 뜻은 아니므로 원문에서
                  확인하세요.
                </p>
                <form
                  aria-busy={searching}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (searching) return;
                    const id = ++latest.current;
                    const sent = provider;
                    setFeed(undefined);
                    setAll(undefined);
                    setSearching(true);
                    run(async () => {
                      try {
                        const data = await request('/discover', {
                          query,
                          location,
                          provider: sent,
                          ...(sent !== 'adzuna' ? { pages } : {}),
                        });
                        if (id !== latest.current) return; // inputs changed: drop stale response
                        if (sent === 'all') setAll(unifiedSchema.parse(data));
                        else setFeed(feedSchema.parse(data));
                      } finally {
                        if (id === latest.current) setSearching(false);
                      }
                    });
                  }}
                >
                  <label>
                    검색 출처
                    <select
                      value={provider}
                      onChange={(e) => {
                        setProvider(e.target.value as SearchMode);
                        reset();
                      }}
                    >
                      <option value="arbeitnow">Arbeitnow</option>
                      <option value="adzuna" disabled={!enabled.adzuna}>
                        Adzuna
                        {enabled.adzuna ? '' : ' (서버 키 미설정 · 사용 불가)'}
                      </option>
                      <option value="all">
                        설정된 모든 출처
                        {enabled.adzuna
                          ? ''
                          : ' (Adzuna 미설정: Arbeitnow만 조회)'}
                      </option>
                    </select>
                  </label>
                  <label>
                    검색어
                    <input
                      value={query}
                      maxLength={120}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        reset();
                      }}
                    />
                  </label>
                  <label>
                    지역
                    <input
                      value={location}
                      maxLength={100}
                      onChange={(e) => {
                        setLocation(e.target.value);
                        reset();
                      }}
                    />
                  </label>
                  {provider !== 'adzuna' && (
                    <label>
                      Arbeitnow 조회 페이지 수 (최대 3)
                      <select
                        value={pages}
                        onChange={(e) => {
                          setPages(Number(e.target.value));
                          reset();
                        }}
                      >
                        <option value={1}>1페이지</option>
                        <option value={2}>2페이지</option>
                        <option value={3}>3페이지</option>
                      </select>
                    </label>
                  )}
                  <button disabled={searching}>
                    {searching ? '조회 중…' : '공고 검색'}
                  </button>
                </form>
                {feed && (
                  <>
                    <small>조회 {feed.collected}</small>
                    <p role="status">
                      {coverageText(feed.coverage, feed.provider)}
                    </p>
                    {!feed.items.length && (
                      <p>
                        {feed.provider === 'adzuna'
                          ? 'Adzuna가 이 검색에 결과를 반환하지 않았습니다.'
                          : `조회한 ${feed.coverage.pagesSearched}페이지(${feed.coverage.recordsScanned}건)에는 일치하는 결과가 없습니다.`}{' '}
                        독일 전체에 해당 공고가 없다는 뜻은 아닙니다.
                      </p>
                    )}
                    <Attribution provider={feed.provider} />
                    {feed.items.map((f) => (
                      <ResultCard
                        key={f.sourceId ?? f.url}
                        item={f}
                        provider={feed.provider}
                        pick={pick}
                      />
                    ))}
                  </>
                )}
                {all && (
                  <>
                    <small>조회 {all.collected}</small>
                    <p role="status">
                      출처 반환 {all.counts.sourceReturned}건 · 중복 병합{' '}
                      {all.counts.duplicatesMerged}건 · 표시{' '}
                      {all.counts.displayed}건. 출처별로 나누어 각 출처의 자체
                      순서로 표시하며, 서로 다른 출처 결과를 같은 공고로 추정해
                      합치지 않습니다.
                    </p>
                    {all.sources.map((src) => (
                      <section key={src.provider} aria-label={src.provider}>
                        <h3>{providerNames[src.provider]}</h3>
                        <p role="status">{sourceStatusText(src)}</p>
                        {src.status !== 'disabled' && (
                          <Attribution provider={src.provider} />
                        )}
                        {src.items.map((f) => (
                          <ResultCard
                            key={f.sourceId ?? f.url}
                            item={f}
                            provider={src.provider}
                            pick={pick}
                          />
                        ))}
                      </section>
                    ))}
                  </>
                )}
                </details>
              </aside>
            </div>
          </section>
        </div>
        <section className="pane pane-detail" aria-labelledby="job-records">
          <h2 id="job-records" tabIndex={-1} className="pane-title">
            <button
              type="button"
              className="back no-print"
              onClick={() => setPane('list')}
            >
              ← 저장한 공고
            </button>
            선택한 공고
          </h2>
          {pending && (
            <div role="alert" className="confirm-switch" id="confirm-switch">
              <p>
                저장하지 않은 검토 변경이 있습니다. 다른 공고로 이동하면 이
                변경은 사라집니다.
              </p>
              <button
                type="button"
                onClick={() => {
                  select(pending);
                  setPending('');
                  setDirty(false);
                }}
              >
                변경을 버리고 이동
              </button>{' '}
              <button type="button" onClick={() => setPending('')}>
                계속 편집
              </button>
            </div>
          )}
          {!current ? (
            <p className="quiet">저장된 공고가 없습니다.</p>
          ) : (
            <>
              <label>
                검토할 공고
                <select
                  value={current.id}
                  onChange={(e) => switchTo(e.target.value)}
                >
                  {state.jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} · {dispositionName[j.disposition]}
                    </option>
                  ))}
                </select>
              </label>
              <Match
                key={`${current.id}/${state.profileRevision}/${current.reviewRevision ?? 0}`}
                job={current}
                onDirty={setDirty}
                {...props}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}
function Match({
  job,
  state,
  save,
  run,
  onDirty,
  openPage,
}: PanelProps & JobsNav & { job: Job; onDirty: (dirty: boolean) => void }) {
  const assessment = assess(
    job,
    state.facts,
    state.profileKey,
    state.profileRevision,
  );
  const stale = assessment.status === 'stale';
  const [reviews, setReviews] = useState<Job['reviews']>(
    job.requirements.map(
      (r) =>
        (!stale && job.reviews.find((v) => v.quote === r.quote)) || {
          quote: r.quote,
          status: 'unknown' as const,
          evidenceIds: [] as string[],
        },
    ),
  );
  const mandatory = state.facts.filter((f) => f.mode === 'mandatory');
  const [conditions, setConditions] = useState(
    mandatory.map(
      (f) =>
        (!stale && job.constraints.find((c) => c.id === f.id)) || {
          id: f.id,
          status: 'unknown' as const,
        },
    ),
  );
  const [notes, setNotes] = useState(job.feedback);
  const update = (idx: number, change: Partial<Job['reviews'][number]>) =>
    setReviews((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, ...change } : r)),
    );
  const norm = (list: Job['reviews']) =>
    JSON.stringify(
      list.map((r) => [
        r.quote,
        r.status,
        r.kind ?? null,
        [...r.evidenceIds].sort(),
        r.reason ?? null,
      ]),
    );
  const savedReviews = job.requirements.map(
    (r) =>
      (!stale && job.reviews.find((v) => v.quote === r.quote)) || {
        quote: r.quote,
        status: 'unknown' as const,
        evidenceIds: [] as string[],
      },
  );
  const savedConditions = mandatory.map((f) =>
    stale
      ? 'unknown'
      : (job.constraints.find((c) => c.id === f.id)?.status ?? 'unknown'),
  );
  const dirty =
    norm(reviews) !== norm(savedReviews) ||
    conditions.map((c) => c.status).join() !== savedConditions.join() ||
    notes !== job.feedback;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const counts = { met: 0, partial: 0, gap: 0, unknown: 0 };
  for (const v of reviews) counts[v.status]++;
  const tracked = state.applications.some((a) => a.jobId === job.id);
  const groups = (
    ['mandatory', 'preferred', 'unclear', 'responsibility'] as const
  )
    .map((kind) => ({
      kind,
      items: job.requirements
        .map((r, i) => ({ r, i }))
        .filter(({ r, i }) => (reviews[i]?.kind ?? r.kind) === kind),
    }))
    .filter((g) => g.items.length);
  return (
    <article className="analysis">
      <h2>{job.title}</h2>
      <p>
        {job.company || '회사 미확인'} · 사용자 제공 원문 · 채용 상태 미확인
      </p>
      <p className="detail-facts">
        <small>
          요건 {job.requirements.length}개 · 충족 {counts.met} · 부분{' '}
          {counts.partial} · 차이 {counts.gap} · 확인 필요 {counts.unknown}.
          내가 표시한 개수이며 점수나 합격 가능성이 아닙니다.
        </small>
      </p>
      <p className="next-line">
        <strong>다음 행동</strong> · {nextAction(assessment, job)}
      </p>
      {dirty && (
        <p role="status" className="unsaved">
          저장하지 않은 변경이 있습니다. 아래 저장 버튼을 누르기 전에는 기록이
          바뀌지 않습니다.
        </p>
      )}
      {job.url && (
        <a href={job.url} target="_blank" rel="noreferrer">
          원문 열기
        </a>
      )}
      <p>
        <small>기록 시각 {job.collected}</small>
      </p>
      <details>
        <summary>전체 공고 원문</summary>
        <blockquote>{job.description}</blockquote>
      </details>
      <h3>요건과 근거</h3>
      <p>
        분류는 원문의 표현을 기준으로 합니다. 추천 근거를 읽고 충족 여부를
        확인하세요.
      </p>
      <button
        disabled={!state.usage.aiConfigured || !state.facts.length}
        onClick={() =>
          run(async () => {
            const result = z
              .object({
                assessments: z.array(review.extend({ reason: z.string() })),
              })
              .parse(await request('/ai', { task: 'match', id: job.id }));
            setReviews(
              reviews.map((r) => ({
                ...r,
                ...result.assessments.find((a) => a.quote === r.quote),
              })),
            );
          })
        }
      >
        AI 매칭 초안 요청
      </button>
      {groups.map((g) => (
        <section
          key={g.kind}
          className="req-group"
          aria-label={`${kindNames[g.kind]} 요건`}
        >
          <h4>
            {kindNames[g.kind]} 요건 <small>({g.items.length})</small>
          </h4>
          {g.items.map(({ r, i }) => {
            const v = reviews[i]!;
            const candidates = suggestedEvidence(r.quote, state.facts);
            return (
              <div key={r.quote} className="record" data-state={v.status}>
                <label>
                  원문 요건 구분
                  <select
                    value={v.kind ?? r.kind}
                    onChange={(e) =>
                      update(i, {
                        kind: requirement.shape.kind.parse(e.target.value),
                      })
                    }
                  >
                    {requirement.shape.kind.options.map((k) => (
                      <option key={k} value={k}>
                        {kindNames[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="req-state">
                  <strong>{statusNames[v.status]}</strong>
                  {v.evidenceIds.length > 0
                    ? ` · 연결한 내 근거 ${v.evidenceIds.length}건`
                    : ' · 연결한 근거 없음'}
                </p>
                <blockquote>{r.quote}</blockquote>
                {candidates.length > 0 && (
                  <p>연결 후보 · {candidates.map((f) => f.text).join(' / ')}</p>
                )}
                {v.reason && (
                  <p>AI 초안 근거(내가 확정하기 전의 가설) · {v.reason}</p>
                )}
                <label>
                  판단
                  <select
                    value={v.status}
                    onChange={(e) =>
                      update(i, {
                        status: review.shape.status.parse(e.target.value),
                        reason: undefined,
                      })
                    }
                  >
                    {review.shape.status.options.map((s) => (
                      <option key={s} value={s}>
                        {statusNames[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <details open={v.evidenceIds.length > 0}>
                  <summary>경력 근거 선택</summary>
                  {state.facts
                    .filter((f) => f.mode === 'fact')
                    .map((f) => (
                      <label className="check" key={f.id}>
                        <input
                          type="checkbox"
                          checked={v.evidenceIds.includes(f.id)}
                          onChange={(e) =>
                            update(i, {
                              reason: undefined,
                              evidenceIds: e.target.checked
                                ? [...v.evidenceIds, f.id]
                                : v.evidenceIds.filter((id) => id !== f.id),
                            })
                          }
                        />
                        {f.text}
                      </label>
                    ))}
                </details>
              </div>
            );
          })}
        </section>
      ))}
      {mandatory.length > 0 && <h3>내 필수 조건 검토</h3>}
      {mandatory.map((f, i) => (
        <label key={f.id}>
          {f.text}
          <select
            value={conditions[i]?.status}
            onChange={(e) => {
              const s = z.enum(['unknown', 'met', 'gap']).parse(e.target.value);
              setConditions(
                conditions.map((c) =>
                  c.id === f.id ? { id: f.id, status: s } : c,
                ),
              );
            }}
          >
            <option value="unknown">확인 필요</option>
            <option value="met">공고에서 확인</option>
            <option value="gap">조건 불일치 확인</option>
          </select>
        </label>
      ))}
      <button
        onClick={() =>
          run(() =>
            save({
              action: 'review',
              id: job.id,
              reviews,
              constraints: conditions,
            }),
          )
        }
      >
        매칭 검토 저장
      </button>
      <h3>지원 판단</h3>
      <p>{assessmentText(assessment)}</p>
      <ul>
        {assessment.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {job.reviews.length > 0 && !stale && (
        <>
          <h3>지원 전략과 다음 행동</h3>
          {job.reviews.map((v) => (
            <div className="record" key={v.quote}>
              <strong>
                {statusNames[v.status]} · {v.quote}
              </strong>
              {v.evidenceIds.map((id) => (
                <p key={id}>
                  지원 근거 · {state.facts.find((f) => f.id === id)?.text}
                </p>
              ))}
              {state.insights.points
                .filter((p) => p.ids.some((id) => v.evidenceIds.includes(id)))
                .map((p) => (
                  <p key={p.title}>관련 강점 · {p.title}</p>
                ))}
              <p>
                {v.status === 'met'
                  ? '연결한 경험에서 맡은 역할과 결과를 지원서에 제시하세요.'
                  : v.status === 'unknown'
                    ? '원문의 세부 조건과 필요한 증빙을 확인하세요.'
                    : job.requirements.find((r) => r.quote === v.quote)
                          ?.kind === 'preferred'
                      ? '지원 준비를 이어가며 이 우대 요건을 연습할 작은 과제를 정하세요.'
                      : '필수 여부를 확인하고 부족한 부분을 보여 줄 실습이나 증빙을 준비하세요.'}
              </p>
            </div>
          ))}
        </>
      )}
      <label>
        판단 메모
        <textarea
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {tracked ? (
        <p>
          <small>이 공고는 지원 관리에 기록되어 있습니다.</small>
        </p>
      ) : (
        <p>
          <button
            onClick={() =>
              run(() => save({ action: 'application_create', job: job.id }))
            }
          >
            지원 기록 만들기
          </button>{' '}
          <small>
            검토가 끝나지 않았어도 실제로 지원했다면 기록할 수 있습니다.
          </small>
        </p>
      )}
      <button
        onClick={() =>
          run(() =>
            save({
              action: 'disposition',
              id: job.id,
              status: 'saved',
              feedback: notes,
            }),
          )
        }
      >
        기회 저장
      </button>{' '}
      <button
        onClick={() =>
          run(() =>
            save({
              action: 'disposition',
              id: job.id,
              status: 'dismissed',
              feedback: notes,
            }),
          )
        }
      >
        기회 제외
      </button>
      <nav className="cross-links no-print" aria-label="관련 화면">
        <small>이 화면의 버튼은 해당 화면으로 이동만 합니다.</small>{' '}
        {tracked && (
          <button
            type="button"
            className="text-action"
            onClick={() => openPage('지원 관리')}
          >
            지원 관리에서 열기
          </button>
        )}{' '}
        <button
          type="button"
          className="text-action"
          onClick={() => openPage('성장 탐색')}
        >
          성장 탐색 열기
        </button>{' '}
        <button
          type="button"
          className="text-action"
          onClick={() => openPage('커리어 지도')}
        >
          커리어 지도 열기
        </button>
      </nav>
    </article>
  );
}
