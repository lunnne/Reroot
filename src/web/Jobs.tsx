import { useState } from 'react';
import { z } from 'zod';
import {
  feedSchema,
  jobInput,
  requirement,
  review,
  type Job,
} from '../shared/journal';
import { recommendation, suggestedEvidence } from '../shared/analysis';
import { request, type PanelProps } from './client';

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
export function Jobs(props: PanelProps) {
  const { run, save, state } = props;
  const [job, setJob] = useState(empty),
    [query, setQuery] = useState(''),
    [location, setLocation] = useState(''),
    [feed, setFeed] = useState<z.infer<typeof feedSchema>>(),
    [selected, select] = useState('');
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
            최근 목록 한 페이지에서 독일어·영어 검색어로 찾습니다. 공고 유효성은
            원문에서 확인하세요.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFeed(undefined);
              run(async () =>
                setFeed(
                  feedSchema.parse(
                    await request('/discover', { query, location }),
                  ),
                ),
              );
            }}
          >
            <label>
              검색어
              <input
                value={query}
                maxLength={120}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              지역
              <input
                value={location}
                maxLength={100}
                onChange={(e) => setLocation(e.target.value)}
              />
            </label>
            <button>최근 공고 검색</button>
          </form>
          <p>
            출처 ·{' '}
            <a
              href="https://www.arbeitnow.com/"
              target="_blank"
              rel="noreferrer"
            >
              Arbeitnow
            </a>
          </p>
          {feed && (
            <>
              <small>조회 {feed.collected}</small>
              {!feed.items.length && (
                <p>최근 목록에 일치하는 결과가 없습니다.</p>
              )}
              {feed.items.map((f) => (
                <div key={f.url} className="record">
                  <a href={f.url} target="_blank" rel="noreferrer">
                    {f.title}
                  </a>
                  <p>
                    {f.company} · {f.location}
                  </p>
                  <p>{f.excerpt}</p>
                  <button
                    onClick={() =>
                      setJob({
                        ...empty,
                        title: f.title,
                        company: f.company,
                        url: f.url,
                      })
                    }
                  >
                    제목과 출처 가져오기
                  </button>
                </div>
              ))}
            </>
          )}
        </aside>
      </div>
      <h2>내 공고 기록</h2>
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
            key={current.id + state.profileKey + current.profileKey}
            job={current}
            {...props}
          />
        </>
      )}
    </>
  );
}
function Match({ job, state, save, run }: PanelProps & { job: Job }) {
  const stale = !!job.profileKey && job.profileKey !== state.profileKey;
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
      <p>{recommendation(job, stale)}</p>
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
