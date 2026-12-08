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
import { assess, assessmentText } from '../shared/assessment';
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
  page_limit: '설정한 최대 페이지에서 멈췄고 더 오래된 목록이 남아 있을 수 있습니다.',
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
  const detail = src.coverage
    ? coverageText(src.coverage, src.provider)
    : '';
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
export function Jobs(props: PanelProps & { initialJobId: string }) {
  const { run, save, state } = props;
  const [job, setJob] = useState(empty),
    [query, setQuery] = useState(''),
    [location, setLocation] = useState(''),
    [pages, setPages] = useState(3),
    [provider, setProvider] = useState<SearchMode>('arbeitnow'),
    [searching, setSearching] = useState(false),
    [all, setAll] = useState<z.infer<typeof unifiedSchema>>(),
    latest = useRef(0),
    [enabled, setEnabled] = useState<Record<string, boolean>>({}),
    [feed, setFeed] = useState<z.infer<typeof feedSchema>>(),
    [selected, select] = useState(props.initialJobId);
  useEffect(() => {
    if (props.initialJobId) document.getElementById('job-records')?.focus();
  }, [props.initialJobId]);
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
  return (
    <>
      <h1>공고 연구</h1>
      <div className="columns">
        <article>
          <h2>공고 원문 기록</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await save({ action: 'job', job: jobInput.parse(job) });
                setJob(empty);
                select('');
              });
            }}
          >
            <label>
              직무명
              <input
                value={job.title}
                required
                maxLength={250}
                onChange={(e) => setJob({ ...job, title: e.target.value })}
              />
            </label>
            <label>
              회사명 (선택)
              <input
                value={job.company}
                maxLength={250}
                onChange={(e) => setJob({ ...job, company: e.target.value })}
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
          <h2>독일 공고 검색</h2>
          <p>
            {provider === 'all'
              ? '설정된 모든 출처를 한 번씩 조회합니다(Arbeitnow 최대 3페이지, Adzuna 1페이지). 약관상 결과를 섞어 재정렬하지 않고 출처별로 나누어 각 출처의 자체 순서로 보여 줍니다. 출처마다 지역 검색 방식이 다릅니다. '
              : provider === 'adzuna'
                ? 'Adzuna Germany 검색 결과 최대 25건을 한 번 조회합니다. 요약만 제공되며 지역은 해당 장소 중심의 반경 검색(기본 약 5km)입니다. '
                : 'Arbeitnow 최근 목록을 최대 3페이지까지 순서대로 조회해 독일어·영어 검색어로 찾습니다. '}
            목록에 있다고 현재 모집 중이라는 뜻은 아니므로 원문에서 확인하세요.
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
                  Adzuna{enabled.adzuna ? '' : ' (서버 키 미설정 · 사용 불가)'}
                </option>
                <option value="all">
                  설정된 모든 출처
                  {enabled.adzuna ? '' : ' (Adzuna 미설정: Arbeitnow만 조회)'}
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
              <p role="status">{coverageText(feed.coverage, feed.provider)}</p>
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
                {all.counts.duplicatesMerged}건 · 표시 {all.counts.displayed}건.
                출처별로 나누어 각 출처의 자체 순서로 표시하며, 서로 다른 출처
                결과를 같은 공고로 추정해 합치지 않습니다.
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
        </aside>
      </div>
      <Shortlist
        state={state}
        track={(id) => run(() => save({ action: 'application_create', job: id }))}
        open={(id) => {
          select(id);
          document
            .getElementById('job-records')
            ?.scrollIntoView({ behavior: 'smooth' });
        }}
      />
      <h2 id="job-records" tabIndex={-1}>
        내 공고 기록
      </h2>
      {!current ? (
        <p>저장된 공고가 없습니다.</p>
      ) : (
        <>
          <label>
            검토할 공고
            <select value={current.id} onChange={(e) => select(e.target.value)}>
              {state.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ·{' '}
                  {
                    { open: '검토 중', saved: '저장됨', dismissed: '제외됨' }[
                      j.disposition
                    ]
                  }
                </option>
              ))}
            </select>
          </label>
          <Match
            key={`${current.id}/${state.profileRevision}/${current.reviewRevision ?? 0}`}
            job={current}
            {...props}
          />
        </>
      )}
    </>
  );
}
function Match({ job, state, save, run }: PanelProps & { job: Job }) {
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
  return (
    <article className="analysis">
      <h2>{job.title}</h2>
      <p>
        {job.company || '회사 미확인'} · 사용자 제공 원문 · 채용 상태 미확인
      </p>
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
      {job.requirements.map((r, i) => {
        const v = reviews[i]!;
        const candidates = suggestedEvidence(r.quote, state.facts);
        return (
          <div key={r.quote} className="record">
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
            <blockquote>{r.quote}</blockquote>
            {candidates.length > 0 && (
              <p>연결 후보 · {candidates.map((f) => f.text).join(' / ')}</p>
            )}
            {v.reason && <p>AI 초안 근거 · {v.reason}</p>}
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
      {state.applications.some((a) => a.jobId === job.id) ? (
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
          <small>검토가 끝나지 않았어도 실제로 지원했다면 기록할 수 있습니다.</small>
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
    </article>
  );
}
