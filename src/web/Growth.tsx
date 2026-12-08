import { useState } from 'react';
import { z } from 'zod';
import {
  analyzeGrowth,
  growthRequirements,
  learningFields,
  learningIsStale,
  skillLabel,
  skillNames,
  skillSchema,
  suggestLearning,
  type LearningTask,
  type Skill,
} from '../shared/growth';
import type { Command, Job } from '../shared/journal';
import { reviewStatus } from '../shared/preparation';
import type { PanelProps } from './client';

type GrowthProps = PanelProps & {
  openReview: (id: string) => void;
  openEvidence: () => void;
};
const kindNames = {
  mandatory: '필수',
  preferred: '우대',
  responsibility: '담당 업무',
  unclear: '미분류',
};
const reviewNames = {
  gap: '검토에서 차이 확인',
  partial: '부분 충족',
  supported: '근거 연결됨',
  unknown: '확인 필요',
};
const taskNames = { accepted: '수락', rejected: '거절', completed: '완료' };
const sampleStates = {
  included: '집계 포함',
  example: '공고 식별 링크 없음 · 개별 사례',
  duplicate: '같은 공고 링크 · 집계 제외',
  stale: '경력 변경 후 재검토 필요 · 집계 제외',
  missing: '저장된 요건 검토 없음 · 집계 제외',
  dismissed: '제외한 공고 · 집계 제외',
};
const learningFieldsSchema = z.strictObject(learningFields);
const date = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'medium',
});

function Source({
  job,
  quote,
  openReview,
}: {
  job: Job;
  quote?: string;
  openReview: GrowthProps['openReview'];
}) {
  return (
    <>
      {quote && <blockquote>{quote}</blockquote>}
      <button type="button" onClick={() => openReview(job.id)}>
        공고 검토 열기 · {job.title}
      </button>{' '}
      {job.url && (
        <a href={job.url} rel="noreferrer" target="_blank">
          공고 원문
        </a>
      )}
    </>
  );
}

function Scope({
  props,
  analysis,
  write,
}: {
  props: GrowthProps;
  analysis: ReturnType<typeof analyzeGrowth>;
  write: (command: Command) => void;
}) {
  const { state, openReview } = props;
  const entries = new Map(
    analysis.entries.map((entry) => [entry.job.id, entry.status]),
  );
  return (
    <section>
      <h2>비교할 공고 선택</h2>
      <p>
        관심 있는 직접 기록 공고를 선택하세요. 현재 경력에 맞춰 저장한 검토를
        사용합니다.
      </p>
      {!state.jobs.length && (
        <p>
          기록한 공고가 없습니다. 공고 연구에서 원문과 요건 검토를 저장하세요.
        </p>
      )}
      {state.jobs.map((job) => {
        const status = entries.get(job.id);
        const current = reviewStatus(
          job,
          state.profileKey,
          state.profileRevision,
        );
        const selected = !!status;
        const dismissed = job.disposition === 'dismissed';
        return (
          <div className="record" key={job.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={selected}
                disabled={dismissed && !selected}
                onChange={(e) =>
                  write({
                    action: 'growth_select',
                    jobId: job.id,
                    selected: e.target.checked,
                  })
                }
              />
              <span>
                {job.title}
                {job.company && ` · ${job.company}`}
              </span>
            </label>
            <small>
              {status
                ? sampleStates[status]
                : dismissed
                  ? '제외한 공고'
                  : '표본 미선택'}
            </small>
            {selected && (
              <div>
                <Source job={job} openReview={openReview} />
              </div>
            )}
            {selected && !dismissed && current === 'current' && (
              <details>
                <summary>원문 요건과 기술 분류 확인</summary>
                <p>
                  복합 요건은 검토 결과가 적용되는 기술을 직접 확인하고
                  선택하세요.
                </p>
                {growthRequirements(job, state).map((r) => (
                  <div className="record" key={r.quote}>
                    <blockquote>{r.quote}</blockquote>
                    <p>
                      {kindNames[r.kind]} · {reviewNames[r.review]}
                    </p>
                    {r.suggested === 'verification' ? (
                      <p>근무 조건 또는 자격 확인 항목</p>
                    ) : r.kind === 'unclear' ? (
                      <p>공고 검토에서 요건 유형을 먼저 확인하세요.</p>
                    ) : (
                      <label>
                        기술 분류
                        <select
                          value={r.confirmed ?? ''}
                          onChange={(e) =>
                            write({
                              action: 'growth_label',
                              jobId: job.id,
                              quote: r.quote,
                              label: e.target.value
                                ? skillLabel.parse(e.target.value)
                                : null,
                            })
                          }
                        >
                          <option value="">
                            {r.suggested === 'ambiguous'
                              ? '복합 표현 · 직접 확인 필요'
                              : r.suggested === 'unmapped'
                                ? '분류 없음'
                                : `자동 후보 · ${skillNames[r.suggested]}`}
                          </option>
                          {skillSchema.options.map((skill) => (
                            <option key={skill} value={skill}>
                              {skillNames[skill]}
                            </option>
                          ))}
                          <option value="verify">
                            조건·자격 확인으로 분류
                          </option>
                          <option value="ignore">기술 집계에서 제외</option>
                        </select>
                      </label>
                    )}
                    {r.evidence.map((fact) => (
                      <p key={fact.id}>연결 근거 · {fact.text}</p>
                    ))}
                  </div>
                ))}
              </details>
            )}
          </div>
        );
      })}
    </section>
  );
}

function SkillSummary({
  analysis,
  openReview,
}: {
  analysis: ReturnType<typeof analyzeGrowth>;
  openReview: GrowthProps['openReview'];
}) {
  const numberOf = (status: (typeof analysis.entries)[number]['status']) =>
    analysis.entries.filter((entry) => entry.status === status).length;
  return (
    <section>
      <h2>검토 결과</h2>
      <p>
        선택 {analysis.entries.length}건 · 집계 공고 {analysis.denominator}건
        {analysis.dates &&
          ` · 기록 기간 ${date.format(new Date(analysis.dates.first))}–${date.format(new Date(analysis.dates.last))}`}
      </p>
      <p>
        직접 기록한 공고 {analysis.denominator}건 · 중복 링크{' '}
        {numberOf('duplicate')}건 · 재검토 필요 {numberOf('stale')}건 · 검토
        없음 {numberOf('missing')}건 · 제외 공고 {numberOf('dismissed')}건 ·
        식별 링크 없는 사례 {numberOf('example')}건
      </p>
      <p>
        선택한 공고에 한정된 결과입니다. 공고 유효성은 따로 확인해야 하며, 독일
        전체 채용 시장을 대표하지 않습니다.
      </p>
      {!analysis.frequency && (
        <p>검토한 서로 다른 공고가 5건 미만이므로 개별 사례로만 참고합니다.</p>
      )}
      {!analysis.entries.length && (
        <p>공고를 선택하면 검토 결과가 여기에 표시됩니다.</p>
      )}
      {analysis.entries.length > 0 && !analysis.skills.length && (
        <p>
          현재 집계하거나 개별 사례로 볼 기술이 없습니다. 저장한 검토와 원문
          요건의 기술 분류를 확인하세요.
        </p>
      )}
      {analysis.skills.length > 0 && (
        <p>
          확인 필요는 근거를 추가로 살펴볼 항목입니다. 한 공고는 기술별 전체
          건수에 한 번만 포함됩니다. 같은 공고에 여러 요건이 있으면 필수·우대
          또는 검토 상태별 건수가 겹칠 수 있습니다.
        </p>
      )}
      {analysis.skills.map((row) => (
        <details className="record" key={row.skill}>
          <summary>
            {skillNames[row.skill]} · 공고 {row.supporting}/
            {analysis.denominator}건
          </summary>
          <p>
            필수 {row.mandatory} · 우대 {row.preferred} · 차이 {row.gap} · 부분
            충족 {row.partial} · 확인 필요 {row.unknown} · 근거 연결{' '}
            {row.supported}
          </p>
          {row.sources.map((r) => (
            <div className="record" key={r.jobId + r.quote}>
              <small>
                {kindNames[r.kind]} · {reviewNames[r.review]}
                {!r.quantitative && ' · 개별 사례'}
              </small>
              <Source job={r.job} quote={r.quote} openReview={openReview} />
              {r.evidence.map((fact) => (
                <p key={fact.id}>연결 근거 · {fact.text}</p>
              ))}
            </div>
          ))}
        </details>
      ))}
      {analysis.verification.length > 0 && (
        <details>
          <summary>
            조건·자격 및 분류 확인 ({analysis.verification.length}개 요건)
          </summary>
          {analysis.verification.map((r) => (
            <div className="record" key={r.jobId + r.quote}>
              <small>
                {r.suggested === 'verification' || r.confirmed === 'verify'
                  ? '근무 조건·보상·취업 자격·증빙 확인'
                  : '기술 분류 확인'}{' '}
                · {reviewNames[r.review]}
              </small>
              <Source job={r.job} quote={r.quote} openReview={openReview} />
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

function TaskEditor({
  task,
  job,
  props,
  write,
}: {
  task: LearningTask;
  job: Job;
  props: GrowthProps;
  write: (command: Command) => void;
}) {
  const [values, set] = useState({
    title: task.title,
    purpose: task.purpose,
    deliverable: task.deliverable,
    minutes: String(task.minutes),
    completionNote: task.completionNote,
  });
  const update = (status: LearningTask['status']) =>
    props.run(async () => {
      const changed = learningFieldsSchema.parse({
        ...values,
        minutes: Number(values.minutes),
      });
      await props.save({
        action: 'learning_update',
        id: task.id,
        status,
        ...changed,
      });
      set({ ...changed, minutes: String(changed.minutes) });
    });
  return (
    <details className="record">
      <summary>
        {task.title} · {taskNames[task.status]}
      </summary>
      {learningIsStale(props.state, job, task) && (
        <p role="status">
          공고 선택, 검토 또는 경력 근거가 바뀌었습니다. 이전 과제 기록을 열어볼
          수 있습니다.
        </p>
      )}
      <Source job={job} quote={task.quote} openReview={props.openReview} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update(task.status);
        }}
      >
        <label>
          과제 제목
          <input
            value={values.title}
            maxLength={160}
            required
            onChange={(e) => set({ ...values, title: e.target.value })}
          />
        </label>
        <label>
          연습 목적
          <textarea
            value={values.purpose}
            maxLength={600}
            required
            onChange={(e) => set({ ...values, purpose: e.target.value })}
          />
        </label>
        <label>
          예상 시간 (분)
          <input
            type="number"
            min={5}
            max={180}
            required
            value={values.minutes}
            onChange={(e) => set({ ...values, minutes: e.target.value })}
          />
        </label>
        <label>
          완료 기준
          <textarea
            value={values.deliverable}
            maxLength={600}
            required
            onChange={(e) => set({ ...values, deliverable: e.target.value })}
          />
        </label>
        <label>
          완료 기록 (선택)
          <textarea
            value={values.completionNote}
            maxLength={800}
            onChange={(e) => set({ ...values, completionNote: e.target.value })}
          />
        </label>
        <button>과제 변경 저장</button>
        {task.status === 'accepted' && (
          <button type="button" onClick={() => update('completed')}>
            완료 표시
          </button>
        )}
        {task.status !== 'accepted' && (
          <button type="button" onClick={() => update('accepted')}>
            과제 수락
          </button>
        )}
        {task.status !== 'rejected' && (
          <button type="button" onClick={() => update('rejected')}>
            과제 거절
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (window.confirm('이 학습 과제를 삭제할까요?'))
              write({ action: 'learning_remove', id: task.id, confirm: true });
          }}
        >
          과제 삭제
        </button>
      </form>
      {task.status === 'completed' && (
        <>
          <p>
            완료는 학습 기록입니다. 경력 근거로 남기려면 실제 산출물이나 경험을
            본인이 따로 확인하세요.
          </p>
          <button type="button" onClick={props.openEvidence}>
            경력 노트에서 근거 확인
          </button>
        </>
      )}
    </details>
  );
}

export function Growth(props: GrowthProps) {
  const { state, run, save, openReview } = props;
  const [interest, setInterest] = useState<ReadonlySet<Skill>>(new Set());
  const analysis = analyzeGrowth(state);
  const suggestions = suggestLearning(analysis, interest, state.learningTasks);
  const write = (command: Command) => run(() => save(command));
  return (
    <>
      <h1>성장 탐색</h1>
      <div className="columns">
        <article>
          <Scope {...{ props, analysis, write }} />
          <SkillSummary {...{ analysis, openReview }} />
        </article>
        <article>
          <section>
            <h2>학습 제안</h2>
            <p>
              공고 검토의 차이와 부분 충족을 바탕으로 정해진 오프라인 연습
              서식을 제공합니다.
            </p>
            {suggestions.length > 0 && (
              <details>
                <summary>이번 비교에서 관심 기술 표시</summary>
                <p>
                  표본이 5건 이상이면 기술이 나온 공고 수를 먼저 봅니다. 그다음
                  관심 표시, 필수 여부, 확인한 차이, 예상 시간이 짧은 순서로
                  정렬합니다.
                </p>
                {analysis.skills.map(({ skill }) => (
                  <label className="check" key={skill}>
                    <input
                      type="checkbox"
                      checked={interest.has(skill)}
                      onChange={(e) => {
                        const next = new Set(interest);
                        if (e.target.checked) next.add(skill);
                        else next.delete(skill);
                        setInterest(next);
                      }}
                    />
                    <span>{skillNames[skill]}</span>
                  </label>
                ))}
              </details>
            )}
            {!suggestions.length && (
              <p>
                현재 제안할 학습 과제가 없습니다. 미확인 요건은 공고 검토에서
                확인할 수 있습니다.
              </p>
            )}
            {suggestions.map(
              ({ skill, source, title, purpose, deliverable, minutes }) => {
                const record = (status: 'accepted' | 'rejected') =>
                  write({
                    action: 'learning_create',
                    jobId: source.jobId,
                    quote: source.quote,
                    skill,
                    title,
                    purpose,
                    deliverable,
                    minutes,
                    status,
                  });
                return (
                  <div className="record" key={skill}>
                    <h3>{title}</h3>
                    <p>
                      {purpose} · 약 {minutes}분
                    </p>
                    <p>{deliverable}</p>
                    <small>
                      {kindNames[source.kind]} · {reviewNames[source.review]}
                    </small>
                    <Source
                      job={source.job}
                      quote={source.quote}
                      openReview={openReview}
                    />
                    <div>
                      <button type="button" onClick={() => record('accepted')}>
                        과제 수락
                      </button>{' '}
                      <button type="button" onClick={() => record('rejected')}>
                        제안 거절
                      </button>
                    </div>
                  </div>
                );
              },
            )}
          </section>
          <section>
            <h2>내 학습 기록</h2>
            {!state.learningTasks.length && <p>저장한 학습 과제가 없습니다.</p>}
            {state.learningTasks.map((task) => {
              const job = state.jobs.find((item) => item.id === task.jobId);
              return (
                job && (
                  <TaskEditor key={task.id} {...{ task, job, props, write }} />
                )
              );
            })}
          </section>
        </article>
      </div>
    </>
  );
}
