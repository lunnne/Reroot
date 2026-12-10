import { useEffect, useState } from 'react';
import { type z } from 'zod';
import { berlinToday } from '../shared/applications';
import { assessmentText, buildShortlist } from '../shared/assessment';
import { briefingWorkspace } from '../shared/briefing';
import { skillNames } from '../shared/growth';
import type { Journal } from '../shared/journal';
import { request } from './client';

type Workspace = z.infer<typeof briefingWorkspace>;
type NextStep = { title: string; why: string; label: string; act: () => void };
type DailyProps = {
  state: Journal;
  openReview: (jobId: string) => void;
  go: (
    page:
      '경력 노트' | '공고 연구' | '지원 관리' | '성장 탐색' | '커리어 브리핑' | '인터뷰',
  ) => void;
};
const runText = {
  queued: '대기 중',
  running: '진행 중',
  failed: '실패 · 저장 지점부터 재개할 수 있습니다',
  stale: '기록이 바뀌어 중단됨',
  complete: '완료',
};
const stamp = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'full',
  timeZone: 'Europe/Berlin',
});
const closed = new Set(['rejected', 'withdrawn', 'offer']);
const statusKo: Record<string, string> = {
  preparing: '준비 중',
  applied: '지원함',
  interview: '면접',
};

export function Daily({ state, openReview, go }: DailyProps) {
  const [view, setView] = useState<Workspace>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    void request('/briefing?page=0')
      .then((data) => {
        if (!disposed) setView(briefingWorkspace.parse(data));
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
    };
  }, []);

  const empty = state.facts.length === 0 && state.jobs.length === 0;
  const list = buildShortlist(
    state.jobs,
    state.facts,
    state.profileKey,
    3,
    state.profileRevision,
  );
  const today = berlinToday();
  const actions = state.applications
    .filter((a) => !closed.has(a.status) && (a.dueOn || a.nextAction))
    .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'))
    .slice(0, 4);
  const accepted = state.learningTasks.filter((t) => t.status === 'accepted');
  const completed = state.learningTasks.filter((t) => t.status === 'completed');
  const tasks = accepted.slice(0, 3);
  const jobById = new Map(state.jobs.map((job) => [job.id, job]));
  const latest = view?.archive[0];
  const run = view?.run;
  const schedule = state.briefingSchedule;
  const due = actions.find((a) => a.dueOn && a.dueOn <= today);
  const toReview = list.needsCheck[0] ?? list.blocked[0];
  const date = dateFormat.format(new Date());
  // One deterministic next step from the owner's own records; never a prediction.
  let reviewJobId = '';
  const next: NextStep =
    state.facts.length === 0
      ? {
          title: '내 경험을 경력 노트에 기록하기',
          why:
            state.jobs.length === 0
              ? '아직 기록이 없습니다. 경험 하나만 적어도 공고 요건과 대조할 근거가 생깁니다.'
              : '기록한 경험이 없어 공고 요건과 비교할 근거가 없습니다.',
          label: '경력 노트 열기',
          act: () => go('경력 노트'),
        }
      : state.jobs.length === 0
        ? {
            title: '실제 공고 원문을 붙여 넣기',
            why: '기록한 공고가 없습니다. 원문을 붙여 넣으면 요건을 내 경험과 대조할 수 있습니다.',
            label: '공고 연구 열기',
            act: () => go('공고 연구'),
          }
        : due
          ? {
              title: '기한이 된 지원 확인하기',
              why: `${jobById.get(due.jobId)?.title ?? '이전 공고'} · 기한 ${due.dueOn}${due.dueOn! < today ? ' (지남)' : ''}`,
              label: '지원 관리 열기',
              act: () => go('지원 관리'),
            }
          : list.shortlist[0]
            ? {
                title: '근거가 확인된 공고 검토하기',
                why: `${list.shortlist[0].job.title} · 채용 상태는 원문에서 직접 확인해야 합니다.`,
                label: '검토 열기',
                act: () => openReview(list.shortlist[0]!.job.id),
              }
            : toReview
              ? {
                  title: '공고의 요건 검토 이어가기',
                  why: `${toReview.job.title} · 확인이 필요하거나 막힌 요건이 있습니다.`,
                  label: '검토 열기',
                  act: () => openReview(toReview.job.id),
                }
              : {
                  title: '브리핑으로 현재 기록 정리하기',
                  why: '새로 검토할 공고나 기한이 없습니다.',
                  label: '브리핑 만들기',
                  act: () => go('커리어 브리핑'),
                };
  if (!due && list.shortlist[0]) reviewJobId = list.shortlist[0].job.id;
  const rest = list.shortlist.filter((entry) => entry.job.id !== reviewJobId);
  const trace: Array<{ done: boolean; name: string; count: number; text: string }> = [
    { done: state.facts.length > 0, name: '경력 노트', count: state.facts.length, text: '경험을 붙여 넣고 확정할 사실만 남깁니다.' },
    { done: state.jobs.length > 0, name: '공고 연구', count: state.jobs.length, text: '실제 공고 원문으로 요건을 검토합니다.' },
    { done: state.applications.length > 0, name: '지원 관리', count: state.applications.length, text: '지원할 공고의 기한과 다음 행동을 적습니다.' },
  ];
  // The dot that marks where the owner stands: the first step without a record.
  const here = trace.findIndex((step) => !step.done);
  const doneCount = completed.length;
  const totalCount = accepted.length + completed.length;

  return (
    <>
      <header className="today-head">
        <p className="today-date">{date} · 베를린</p>
        <h1>오늘</h1>
      </header>

      <section className="next-step" aria-labelledby="daily-next">
        <div className="next-body">
          <h2 id="daily-next">{empty ? '처음 시작하기' : '다음 한 걸음'}</h2>
          <p className="next-title">{next.title}</p>
          <p className="next-why">{next.why}</p>
          <button type="button" onClick={next.act}>
            {next.label}
          </button>
        </div>
        <ol className="trace" aria-label={empty ? '처음 시작하는 순서' : '내 기록의 경로'}>
          {trace.map((step, index) => (
            <li
              key={step.name}
              data-state={step.done ? 'done' : index === here ? 'here' : 'later'}
              aria-current={index === here ? 'step' : undefined}
            >
              <strong>{step.name}</strong>
              <span className="trace-count">
                {step.done ? `${step.count}건 기록` : '아직 없음'}
              </span>
              {empty && <span className="trace-text">{step.text}</span>}
            </li>
          ))}
        </ol>
        {empty && (
          <p className="privacy-note">
            기록은 이 작업 공간에만 저장되며 외부로 보내지 않습니다. 저장하기 전에는 항상 내가 확인합니다.
          </p>
        )}
      </section>

      {!empty && (
        <div className="today-grid">
          <section aria-labelledby="daily-shortlist">
            <h2 id="daily-shortlist">먼저 검토할 공고</h2>
            {rest.length === 0 ? (
              <p className="quiet">
                {state.jobs.length === 0
                  ? '기록한 공고가 없습니다. 원문을 붙여 넣고 요건별 근거를 검토하면 여기에 나타납니다.'
                  : reviewJobId
                    ? '위 공고 외에 근거가 모두 확인된 공고는 아직 없습니다.'
                    : '근거가 모두 확인된 공고가 아직 없습니다. 공고 연구에서 요건 검토를 이어가세요.'}
              </p>
            ) : (
              <ul>
                {rest.map((entry) => (
                  <li key={entry.job.id}>
                    <button
                      type="button"
                      className="row-open"
                      onClick={() => openReview(entry.job.id)}
                    >
                      <span className="row-title" lang="de">
                        {entry.job.title}
                      </span>
                      <span className="row-meta">
                        {entry.job.company || '회사 미확인'} ·{' '}
                        {assessmentText(entry.assessment)} · 채용 상태 미확인
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {list.overflow > 0 && <small>그 외 {list.overflow}건</small>}
            {list.needsCheck.length + list.blocked.length > 0 && next.label !== '검토 열기' && (
              <p className="quiet">
                확인이 필요하거나 막힌 공고{' '}
                {list.needsCheck.length + list.blocked.length}건은 공고 연구에서 볼 수 있습니다.
              </p>
            )}
            {(rest.length > 0 || reviewJobId) && (
              <p className="limits">
                한계 · 후보 순서는 확인된 근거를 정리한 것이며 지원 가능성이나 채용 확률이
                아닙니다. 채용 상태는 원문에서 직접 확인해야 합니다.
              </p>
            )}
          </section>

          <div className="stack">
            <section aria-labelledby="daily-actions">
              <h2 id="daily-actions">지원 기한과 다음 행동</h2>
              {actions.length === 0 ? (
                <p className="quiet">기록된 기한이나 다음 행동이 없습니다.</p>
              ) : (
                <ul>
                  {actions.map((a) => (
                    <li key={a.id}>
                      <span className="row-title" lang="de">
                        {jobById.get(a.jobId)?.title ?? '이전 공고'}
                      </span>
                      <span className="row-meta">
                        {statusKo[a.status] ?? a.status}
                        {a.dueOn
                          ? ` · ${a.dueOn < today ? '기한 지남' : a.dueOn === today ? '오늘 기한' : '기한'} ${a.dueOn}`
                          : ' · 기한 미정'}
                        {a.nextAction ? ` · ${a.nextAction}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="text-action"
                onClick={() => go('지원 관리')}
              >
                지원 관리 열기
              </button>
            </section>

            <section aria-labelledby="daily-growth">
              <h2 id="daily-growth">성장 과제</h2>
              {tasks.length === 0 ? (
                <p className="quiet">수락한 학습 과제가 없습니다.</p>
              ) : (
                <ul>
                  {tasks.map((task) => (
                    <li key={task.id}>
                      <span className="row-title">
                        {task.title || skillNames[task.skill]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {totalCount > 0 && (
                <>
                  <p className="row-meta">
                    수락한 과제 {totalCount}개 중 {doneCount}개 완료
                  </p>
                  <div
                    className="progress"
                    role="img"
                    aria-label={`수락한 과제 ${totalCount}개 중 ${doneCount}개 완료`}
                  >
                    <i style={{ width: `${(doneCount / totalCount) * 100}%` }} />
                  </div>
                </>
              )}
              <button
                type="button"
                className="text-action"
                onClick={() => go('성장 탐색')}
              >
                성장 탐색 열기
              </button>
            </section>
          </div>
        </div>
      )}

      <section className="brief-status" aria-labelledby="daily-status">
        <h2 id="daily-status">브리핑 상태</h2>
        {failed && (
          <p role="alert" className="state state-bad">
            브리핑 상태를 불러오지 못했습니다. 위 기록은 현재 작업 공간
            기준입니다.
          </p>
        )}
        {!view && !failed && <p role="status">브리핑 상태를 불러오는 중…</p>}
        {view && !latest && !run && (
          <p className="state">
            완료된 브리핑이 없습니다. 기록한 공고와 지원 현황으로 직접 만들 수
            있습니다.
          </p>
        )}
        {latest && (
          <p className={latest.stale ? 'state state-warn' : 'state'}>
            최근 브리핑 {stamp.format(new Date(latest.createdAt))} ·{' '}
            {latest.stale
              ? '작성 이후 기록이 바뀌어 다시 만들어야 할 수 있습니다'
              : '현재 기록과 일치'}
            {latest.trigger === 'scheduled' ? ' · 예약 실행' : ''}
          </p>
        )}
        {run && run.state !== 'complete' && (
          <p
            className={
              run.state === 'failed' || run.state === 'stale'
                ? 'state state-bad'
                : 'state'
            }
          >
            최근 실행 · {runText[run.state]}
          </p>
        )}
        <p className="state">
          {schedule.enabled
            ? `예약 켜짐 · 베를린 시간 ${schedule.localTime}`
            : '예약 꺼짐 · 자동으로 실행되지 않습니다.'}
          {view?.schedule.localDispatch ? ' · 로컬 시뮬레이션 모드' : ''}
          {schedule.enabled && schedule.discoveryEnabled
            ? ' · 예약 탐색은 제공처 이용 허가가 확인되기 전까지 실제 요청을 보내지 않습니다.'
            : ''}
        </p>
        {next.label !== '브리핑 만들기' && (
          <button
            type="button"
            className="text-action"
            onClick={() => go('커리어 브리핑')}
          >
            {latest ? '브리핑 보관함 열기' : '브리핑 만들기'}
          </button>
        )}
      </section>
    </>
  );
}
