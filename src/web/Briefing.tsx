import { useEffect, useRef, useState } from 'react';
import { type z } from 'zod';
import {
  BRIEFING_STAGE_COUNT,
  briefingCommand,
  briefingWorkspace,
  type BriefingArchiveEntry,
} from '../shared/briefing';
import { skillNames } from '../shared/growth';
import type { Journal } from '../shared/journal';
import { request, type PanelProps } from './client';
import { BriefingDiscovery, BriefingSchedule } from './BriefingSchedule';

type Workspace = z.infer<typeof briefingWorkspace>;
type BriefingCommand = z.infer<typeof briefingCommand>;
type BriefingProps = PanelProps & {
  openReview: (jobId: string) => void;
  openApplications: () => void;
  openGrowth: () => void;
};
const runStates = {
  queued: '대기 중',
  running: '진행 중',
  failed: '실패',
  stale: '기록 변경으로 중단',
  complete: '완료',
};
const stages = [
  '계획',
  '기록 확인',
  '공고 검토',
  '다음 행동 모으기',
  '보관함 저장',
];
const dueLabels = {
  overdue: '기한 지남',
  today: '오늘 기한',
  upcoming: '예정',
  undated: '날짜 미정',
};
const followUpLabels = {
  blocked: '조건 또는 필수 요건 차이',
  needs_check: '추가 확인 필요',
  stale: '경력 변경 후 재검토 필요',
  not_reviewed: '요건 검토 없음',
};
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const getBriefings = async (page: number) =>
  briefingWorkspace.parse(await request(`/briefing?page=${page}`));

function JobReference({
  id,
  state,
  openReview,
}: {
  id: string;
  state: Journal;
  openReview: BriefingProps['openReview'];
}) {
  const job = state.jobs.find((item) => item.id === id);
  if (!job) return <p>현재 작업 공간에서 이 공고 기록을 열 수 없습니다.</p>;
  return (
    <p>
      <button type="button" onClick={() => openReview(id)}>
        {job.title} · 공고 검토
      </button>{' '}
      {job.url && (
        <a href={job.url} rel="noreferrer" target="_blank">
          공고 원문
        </a>
      )}
    </p>
  );
}

function ArchiveEntry({
  entry,
  props,
  remove,
  first,
}: {
  entry: BriefingArchiveEntry;
  props: BriefingProps;
  remove: (id: string) => void;
  first: boolean;
}) {
  const { snapshot, opportunities, actions } = entry.content;
  const { state, openReview, openApplications, openGrowth } = props;
  const appById = new Map(state.applications.map((a) => [a.id, a]));
  const taskById = new Map(state.learningTasks.map((task) => [task.id, task]));
  return (
    <details className="record" open={first}>
      <summary>
        {dateFormat.format(new Date(entry.createdAt))}
        {' · '}
        {entry.stale ? '이전 기록의 브리핑' : '현재 기록의 브리핑'}
        {entry.trigger === 'scheduled' && ' · 예약'}
      </summary>
      {entry.stale && (
        <p>
          작성 이후 기록이나 브리핑 규칙이 바뀌었습니다. 아래 집계는 작성 시점의
          기록을 보여 줍니다.
        </p>
      )}
      <p>
        기준일 {entry.localDay} (베를린) · 직접 기록한 공고{' '}
        {snapshot.recordedJobs}건 · 현재 검토가 있었던 공고{' '}
        {snapshot.reviewedJobs}건
      </p>
      <p>
        이 실행에서 새로 검색한 출처 {entry.content.searchedProviders}개 · 활성
        여부를 확인한 공고 {snapshot.activeVerifiedJobs}건 · 유료 사용액{' '}
        {entry.content.paidMicrousd}달러
      </p>
      {entry.content.discovery && (
        <BriefingDiscovery discovery={entry.content.discovery} />
      )}
      {!snapshot.recordedJobs && <p>작성 시점에 기록한 공고가 없습니다.</p>}
      <h3>검토할 후보 공고</h3>
      {!opportunities.shortlist.length && (
        <p>현재 조건으로 후보 목록에 포함된 공고가 없습니다.</p>
      )}
      {opportunities.shortlist.map((item) => (
        <div key={item.jobId}>
          <JobReference id={item.jobId} {...{ state, openReview }} />
          <small>
            근거가 연결된 필수 요건 {item.mandatoryMet}/{item.mandatoryTotal}건
          </small>
        </div>
      ))}
      <p>
        후보에서 더 보기 {opportunities.overflow}건 · 제외 표시{' '}
        {opportunities.excluded}건
      </p>
      <h3>조건 및 추가 확인</h3>
      <p>
        조건 또는 필수 요건 차이 {opportunities.blocked}건 · 검토가 더 필요한
        공고 {opportunities.needsCheck}건
      </p>
      {opportunities.followUp.map((item) => (
        <div key={item.jobId}>
          <JobReference id={item.jobId} {...{ state, openReview }} />
          <small>
            {followUpLabels[item.state]} · 필수 요건 차이 {item.mandatoryGaps}건
            · 필수 요건 확인 필요 {item.mandatoryUnknown}건 · 조건 차이{' '}
            {item.conditionGaps}건 · 조건 확인 필요 {item.conditionUnknown}건
          </small>
        </div>
      ))}
      <h3>지원 관련 다음 행동</h3>
      {actions.applications.length ? (
        <>
          <ul>
            {actions.applications.map((item) => {
              const app = appById.get(item.applicationId);
              const job = state.jobs.find(
                (candidate) => candidate.id === item.jobId,
              );
              return (
                <li key={item.applicationId}>
                  {job?.title ?? '이전 공고'} · {dueLabels[item.timing]}
                  {item.dueOn && ` · ${item.dueOn}`}
                  {entry.stale &&
                    item.recordedAction &&
                    ' · 당시 다음 행동 기록 있음'}
                  {!entry.stale && app?.nextAction && ` · ${app.nextAction}`}
                </li>
              );
            })}
          </ul>
          {actions.applicationCount > actions.applications.length && (
            <p>
              지원 관리에서 나머지{' '}
              {actions.applicationCount - actions.applications.length}건을 볼 수
              있습니다.
            </p>
          )}
          <button type="button" onClick={openApplications}>
            지원 관리 열기
          </button>
        </>
      ) : (
        <p>기록된 날짜나 다음 행동이 없습니다.</p>
      )}
      <h3>이어서 할 학습 과제</h3>
      <p>
        성장 탐색의 검토 표본 {actions.reviewedGrowthVacancies}건 · 근거 갱신
        필요 과제 {actions.staleLearning}건
      </p>
      {actions.learning.length ? (
        <ul>
          {actions.learning.map((item) => (
            <li key={item.taskId}>
              {(!entry.stale && taskById.get(item.taskId)?.title) ||
                skillNames[item.skill]}
            </li>
          ))}
        </ul>
      ) : (
        <p>현재 근거에 연결된 수락 과제가 없습니다.</p>
      )}
      <button type="button" onClick={openGrowth}>
        성장 탐색 열기
      </button>{' '}
      <button
        type="button"
        onClick={() => {
          if (window.confirm('이 브리핑을 보관함에서 삭제할까요?'))
            remove(entry.runId);
        }}
      >
        브리핑 삭제
      </button>
    </details>
  );
}

export function Briefing(props: BriefingProps) {
  const [view, setView] = useState<Workspace>();
  const [initialError, setInitialError] = useState('');
  const [page, setPage] = useState(0);
  const pendingKey = useRef<string | undefined>(undefined);
  const { run } = props;
  const currentRun = view?.run;
  const running =
    currentRun?.state === 'queued' || currentRun?.state === 'running';

  useEffect(() => {
    let disposed = false;
    void getBriefings(0)
      .then((data) => {
        if (!disposed) setView(data);
      })
      .catch(() => {
        if (!disposed)
          setInitialError('브리핑을 불러오지 못했습니다. 다시 시도하세요.');
      });
    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    if (!view?.localWorkflow || !running || page !== 0) return;
    let disposed = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(() => {
        if (disposed) return;
        attempts++;
        void getBriefings(0)
          .then((data) => {
            if (disposed) return;
            setView(data);
            if (
              attempts < 16 &&
              (data.run?.state === 'queued' || data.run?.state === 'running')
            )
              poll();
          })
          .catch(() => {
            if (!disposed) setInitialError('실행 상태를 불러오지 못했습니다.');
          });
      }, 500);
    };
    poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [view?.localWorkflow, running, page]);

  const refresh = (nextPage = page) =>
    run(async () => {
      setView(await getBriefings(nextPage));
      setPage(nextPage);
      setInitialError('');
    });
  const send = (cmd: BriefingCommand) =>
    run(async () => {
      try {
        const updated = briefingWorkspace.parse(
          await request('/briefing', cmd),
        );
        if (cmd.action === 'start' || cmd.action === 'resume')
          pendingKey.current = undefined;
        setView(updated);
        setPage(0);
        setInitialError('');
      } catch (error) {
        // The submitted run can have committed before the response was lost.
        const current = await getBriefings(0).catch(() => undefined);
        if (current) {
          setView(current);
          setPage(0);
        }
        throw error;
      }
    });

  return (
    <>
      <h1>커리어 브리핑</h1>
      <p>저장된 공고 검토와 지원·학습 기록으로 브리핑을 만듭니다.</p>
      <section>
        <h2>수동 실행</h2>
        {initialError && <p role="alert">{initialError}</p>}
        {!view && !initialError && (
          <p role="status">실행 기록을 불러오는 중…</p>
        )}
        {view?.localWorkflow && <p>로컬 Workflow 실행 모드</p>}
        {currentRun && (
          <p role="status">
            {currentRun.trigger === 'scheduled' && '예약 실행 · '}
            {runStates[currentRun.state]} · 체크포인트 {currentRun.checkpoint}/
            {BRIEFING_STAGE_COUNT}
            {currentRun.checkpoint > 0 &&
              ` · 마지막 저장 단계 ${stages[currentRun.checkpoint - 1]}`}
            {currentRun.state === 'failed' &&
              ' · 저장 지점부터 재개할 수 있습니다.'}
            {currentRun.state === 'stale' &&
              (currentRun.trigger === 'scheduled'
                ? ' · 예약 날짜 또는 기록이 바뀌었습니다.'
                : ' · 변경된 기록으로 새 브리핑을 시작하세요.')}
          </p>
        )}
        <button
          type="button"
          disabled={!view || running}
          onClick={() => {
            pendingKey.current ??= crypto.randomUUID();
            send({ action: 'start', key: pendingKey.current });
          }}
        >
          브리핑 시작
        </button>{' '}
        {currentRun && (running || currentRun.state === 'failed') && (
          <button
            type="button"
            onClick={() => send({ action: 'resume', id: currentRun.id })}
          >
            저장 지점부터 재개
          </button>
        )}{' '}
        <button type="button" onClick={() => refresh()}>
          상태 새로고침
        </button>
      </section>
      {view && (
        <BriefingSchedule
          key={JSON.stringify(props.state.briefingSchedule)}
          settings={props.state.briefingSchedule}
          schedule={view.schedule}
          save={(settings, confirmSearch) =>
            run(async () => {
              await props.save({
                action: 'briefing_schedule',
                settings,
                confirmSearch,
              });
              setView(await getBriefings(0));
              setPage(0);
            })
          }
          tick={() => send({ action: 'tick' })}
        />
      )}
      <section>
        <h2>완료된 브리핑 보관함</h2>
        {view?.archive.length === 0 && (
          <p>이 페이지에 완료된 브리핑이 없습니다.</p>
        )}
        {view?.archive.map((entry, index) => (
          <ArchiveEntry
            key={entry.runId}
            entry={entry}
            props={props}
            first={index === 0}
            remove={(id) => send({ action: 'delete', id, confirm: true })}
          />
        ))}
        {page > 0 && (
          <button type="button" onClick={() => refresh(page - 1)}>
            최신 쪽
          </button>
        )}{' '}
        {view?.hasOlder && page < 1000 && (
          <button type="button" onClick={() => refresh(page + 1)}>
            이전 브리핑
          </button>
        )}
      </section>
    </>
  );
}
