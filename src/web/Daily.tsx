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
  const tasks = state.learningTasks
    .filter((task) => task.status === 'accepted')
    .slice(0, 3);
  const jobById = new Map(state.jobs.map((job) => [job.id, job]));
  const latest = view?.archive[0];
  const run = view?.run;
  const schedule = state.briefingSchedule;
  const due = actions.find((a) => a.dueOn && a.dueOn <= today);
  const toReview = list.needsCheck[0] ?? list.blocked[0];
  // One deterministic next step from the owner's own records; never a prediction.
  const next: NextStep =
    state.facts.length === 0
      ? { title: '내 경험을 경력 노트에 기록하기', why: '기록한 경험이 없어 공고 요건과 비교할 근거가 없습니다.', label: '경력 노트 열기', act: () => go('경력 노트') }
      : state.jobs.length === 0
        ? { title: '실제 공고 원문을 붙여 넣기', why: '기록한 공고가 없습니다. 원문을 붙여 넣으면 요건을 내 경험과 대조할 수 있습니다.', label: '공고 연구 열기', act: () => go('공고 연구') }
        : due
          ? { title: '기한이 된 지원 확인하기', why: `${jobById.get(due.jobId)?.title ?? '이전 공고'} · 기한 ${due.dueOn}${due.dueOn! < today ? ' (지남)' : ''}`, label: '지원 관리 열기', act: () => go('지원 관리') }
          : list.shortlist[0]
            ? { title: '근거가 확인된 공고 검토하기', why: `${list.shortlist[0].job.title} · 채용 상태는 원문에서 직접 확인해야 합니다.`, label: '검토 열기', act: () => openReview(list.shortlist[0]!.job.id) }
            : toReview
              ? { title: '공고의 요건 검토 이어가기', why: `${toReview.job.title} · 확인이 필요하거나 막힌 요건이 있습니다.`, label: '검토 열기', act: () => openReview(toReview.job.id) }
              : { title: '브리핑으로 현재 기록 정리하기', why: '새로 검토할 공고나 기한이 없습니다.', label: '브리핑 만들기', act: () => go('커리어 브리핑') };
  const steps: Array<{ done: boolean; name: string; text: string; page: Parameters<DailyProps['go']>[0] }> = [
    { done: state.facts.length > 0, name: '경력 노트', text: '이력서나 경험을 붙여 넣고 확정할 사실만 남깁니다.', page: '경력 노트' },
    { done: state.jobs.length > 0, name: '공고 연구', text: '실제 공고 원문을 붙여 넣고 요건을 검토합니다.', page: '공고 연구' },
    { done: state.applications.length > 0, name: '지원 관리', text: '지원할 공고를 기록하고 기한과 다음 행동을 적습니다.', page: '지원 관리' },
  ];

  return (
    <>
      <p className="kicker">오늘의 브리핑</p>
      <h1>오늘 확인할 것</h1>
      <p className="lede">
        이 화면은 내가 직접 기록한 경력, 공고 검토, 지원, 학습 기록만 모아 보여
        줍니다. 새 공고를 자동으로 찾아 오거나 채용 가능성을 계산하지 않습니다.
      </p>

      <section className="next-step" aria-labelledby="daily-next">
        <h2 id="daily-next">{empty ? '처음 시작하기' : '다음 한 걸음'}</h2>
        <p className="next-title">{next.title}</p>
        <p>{next.why}</p>
        <p>
          <button type="button" onClick={next.act}>
            {next.label}
          </button>
        </p>
        {empty && (
          <ol className="first-use" aria-label="처음 시작하는 순서">
            {steps.map((step) => (
              <li key={step.name}>
                <strong>{step.name}</strong>
                <span> · {step.done ? '기록 있음' : '아직 없음'}</span>
                <span className="first-use-text"> {step.text}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="privacy-note">
          기록은 이 작업 공간에만 저장되며 외부로 보내지 않습니다. 저장하기 전에는 항상 내가 확인합니다.
        </p>
      </section>

      <section className="lead" aria-labelledby="daily-status">
        <h2 id="daily-status">브리핑 상태</h2>
        {failed && (
          <p role="alert" className="state state-bad">
            브리핑 상태를 불러오지 못했습니다. 아래 기록은 현재 작업 공간
            기준입니다.
          </p>
        )}
        {!view && !failed && <p role="status">브리핑 상태를 불러오는 중…</p>}
        {empty && (
          <p className="state">
            아직 기록이 없습니다. 경력 노트에 이력서나 경험을 먼저 기록하세요.
          </p>
        )}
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
        <p>
          <button
            type="button"
            className={next.label === '브리핑 만들기' ? undefined : 'quiet'}
            onClick={() => go('커리어 브리핑')}
          >
            브리핑 만들기
          </button>
          {latest && (
            <button
              type="button"
              className="quiet"
              onClick={() => go('커리어 브리핑')}
            >
              보관함 열기
            </button>
          )}
        </p>
      </section>

      {!empty && (
      <div className="columns">
        <section aria-labelledby="daily-shortlist">
          <h2 id="daily-shortlist">먼저 검토할 공고</h2>
          {list.shortlist.length === 0 ? (
            <p>
              {state.jobs.length === 0
                ? '기록한 공고가 없습니다. 실제 공고 원문을 붙여 넣고 요건별 근거를 검토하면 여기에 나타납니다.'
                : '근거가 모두 확인된 공고가 아직 없습니다. 공고 연구에서 요건 검토를 이어가세요.'}
            </p>
          ) : (
            <ol className="entries">
              {list.shortlist.map((entry) => (
                <li key={entry.job.id}>
                  <strong lang="de">{entry.job.title}</strong>
                  <p>
                    {entry.job.company || '회사 미확인'} ·{' '}
                    {assessmentText(entry.assessment)} · 채용 상태 미확인
                  </p>
                  <p>
                    <button
                      type="button"
                      onClick={() => openReview(entry.job.id)}
                    >
                      검토 열기
                    </button>
                  </p>
                </li>
              ))}
            </ol>
          )}
          {list.overflow > 0 && <small>그 외 {list.overflow}건</small>}
          {list.needsCheck.length + list.blocked.length > 0 && (
            <p>
              <small>
                확인이 필요하거나 막힌 공고{' '}
                {list.needsCheck.length + list.blocked.length}건은 공고 연구에서
                볼 수 있습니다.
              </small>
            </p>
          )}
        </section>

        <aside aria-label="다음 행동">
          <h2>지원 관련 다음 행동</h2>
          {actions.length === 0 ? (
            <p>기록된 기한이나 다음 행동이 없습니다.</p>
          ) : (
            <ul className="entries">
              {actions.map((a) => (
                <li key={a.id}>
                  <strong lang="de">
                    {jobById.get(a.jobId)?.title ?? '이전 공고'}
                  </strong>
                  <p>
                    {statusKo[a.status] ?? a.status}
                    {a.dueOn
                      ? ` · ${a.dueOn < today ? '기한 지남' : a.dueOn === today ? '오늘 기한' : '기한'} ${a.dueOn}`
                      : ' · 기한 미정'}
                    {a.nextAction ? ` · ${a.nextAction}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="quiet"
            onClick={() => go('지원 관리')}
          >
            지원 관리 열기
          </button>
          <h2>성장 과제</h2>
          {tasks.length === 0 ? (
            <p>수락한 학습 과제가 없습니다.</p>
          ) : (
            <ul className="entries">
              {tasks.map((task) => (
                <li key={task.id}>{task.title || skillNames[task.skill]}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="quiet"
            onClick={() => go('성장 탐색')}
          >
            성장 탐색 열기
          </button>
        </aside>
      </div>
      )}
      <p className="limits">
        한계 · 후보 순서는 확인된 근거를 정리한 것이며 지원 가능성이나 채용
        확률이 아닙니다. 공고의 현재 채용 상태는 원문에서 직접 확인해야 합니다.
      </p>
    </>
  );
}
