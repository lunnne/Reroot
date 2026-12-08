import { useState } from 'react';
import { ApplicationPreparation } from './ApplicationPreparation';
import {
  applicationStatuses,
  berlinToday,
  isForward,
  type Application,
  type ApplicationStatus,
} from '../shared/applications';
import { assess, assessmentText } from '../shared/assessment';
import type { Job } from '../shared/journal';
import type { PanelProps } from './client';

export const statusLabel: Record<ApplicationStatus, string> = {
  preparing: '준비 중',
  applied: '지원함',
  interview: '면접',
  offer: '제안 받음',
  rejected: '불합격',
  withdrawn: '철회',
};
const open: ApplicationStatus[] = ['preparing', 'applied', 'interview'];

/** A calendar date shown as Berlin local date text, never shifted by the viewer's zone. */
export function dateText(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeZone: 'Europe/Berlin',
  }).format(new Date(Date.UTC(y!, m! - 1, d, 12)));
}
const cut = (text: string, n: number) =>
  text.length > n ? text.slice(0, n - 1) + '…' : text;

function Card({
  app,
  job,
  props,
  prepare,
}: {
  app: Application;
  job: Job | undefined;
  props: PanelProps;
  prepare: () => void;
}) {
  const { state, save, run } = props;
  const [form, setForm] = useState({
    status: app.status,
    appliedOn: app.appliedOn ?? '',
    dueOn: app.dueOn ?? '',
    nextAction: app.nextAction,
    notes: app.notes,
  });
  const [correction, setCorrection] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const today = berlinToday();
  const a = job
    ? assess(job, state.facts, state.profileKey, state.profileRevision)
    : undefined;
  const needsCorrection = !isForward(app.status, form.status);
  const overdue = !!app.dueOn && app.dueOn < today && open.includes(app.status);
  return (
    <article className="record">
      <h3>{job?.title ?? '공고 기록 없음'}</h3>
      <p>
        {job?.company || '회사 미확인'} · 상태 {statusLabel[app.status]} (내가
        기록한 값)
        {app.appliedOn ? ` · 지원일 ${dateText(app.appliedOn)}` : ''}
      </p>
      {job?.url && (
        <a href={job.url} target="_blank" rel="noreferrer">
          공고 원문 열기
        </a>
      )}
      {app.nextAction && (
        <p>
          <strong>다음 행동</strong> · {app.nextAction}
          {app.dueOn ? ` · ${dateText(app.dueOn)}` : ''}
          {overdue ? ' · 기한이 지났습니다' : ''}
        </p>
      )}
      {!app.nextAction && app.dueOn && (
        <p>
          <strong>일정</strong> · {dateText(app.dueOn)}
          {overdue ? ' · 기한이 지났습니다' : ''}
        </p>
      )}
      {app.notes && <p>{cut(app.notes, 400)}</p>}
      <ul>
        <li>공고의 채용 상태는 확인되지 않았습니다(직접 입력한 공고).</li>
        {a && (
          <li>
            공고 검토 · {assessmentText(a)} · 필수 요건 근거{' '}
            {a.counts.mandatory.met}/{a.counts.mandatory.total}
          </li>
        )}
        {a?.status === 'stale' && (
          <li>경력 기록이 바뀌어 이전 검토는 오래되었습니다.</li>
        )}
        {a && a.evidenceIds.length === 0 && (
          <li>연결된 경력 근거가 없습니다.</li>
        )}
        <li>이 앱은 지원서나 메시지를 보내지 않습니다.</li>
      </ul>
      {job && (
        <button type="button" onClick={prepare}>
          지원서 준비 열기
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            save({
              action: 'application_update',
              id: app.id,
              status: form.status,
              appliedOn: form.appliedOn || null,
              dueOn: form.dueOn || null,
              nextAction: form.nextAction,
              notes: form.notes,
              correction: needsCorrection && correction,
            }),
          );
        }}
      >
        <label>
          상태 (내가 보고하는 값, 기업의 확인이 아님)
          <select
            value={form.status}
            onChange={(e) => {
              setForm({
                ...form,
                status: e.target.value as ApplicationStatus,
              });
              setCorrection(false);
            }}
          >
            {applicationStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
        </label>
        {needsCorrection && (
          <label className="check">
            <input
              type="checkbox"
              checked={correction}
              onChange={(e) => setCorrection(e.target.checked)}
            />
            일반적인 진행 순서가 아닙니다. 기록을 바로잡는 것임을 확인합니다.
          </label>
        )}
        <label>
          지원일 (베를린 기준 날짜, 선택)
          <input
            type="date"
            value={form.appliedOn}
            max={today}
            onChange={(e) => setForm({ ...form, appliedOn: e.target.value })}
          />
        </label>
        <label>
          기한 또는 다음 일정일 (선택, 공고에서 추정하지 않음)
          <input
            type="date"
            value={form.dueOn}
            onChange={(e) => setForm({ ...form, dueOn: e.target.value })}
          />
        </label>
        <label>
          다음 행동
          <input
            value={form.nextAction}
            maxLength={500}
            onChange={(e) => setForm({ ...form, nextAction: e.target.value })}
          />
        </label>
        <label>
          메모
          <textarea
            value={form.notes}
            maxLength={2000}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </label>
        <button disabled={needsCorrection && !correction}>
          지원 기록 저장
        </button>
      </form>
      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)}>
          지원 기록 삭제
        </button>
      ) : (
        <p role="alert">
          이 지원 기록과 연결된 초안을 삭제합니다. 공고 검토와 경력 근거는
          그대로 남습니다.{' '}
          <button
            type="button"
            onClick={() =>
              run(() =>
                save({
                  action: 'application_remove',
                  id: app.id,
                  confirm: true,
                }),
              )
            }
          >
            삭제 확인
          </button>{' '}
          <button type="button" onClick={() => setConfirming(false)}>
            취소
          </button>
        </p>
      )}
    </article>
  );
}

export function Applications(
  props: PanelProps & { openReview: (jobId: string) => void },
) {
  const { state } = props;
  const [selected, select] = useState<string>();
  const active = state.applications.find((a) => a.id === selected);
  const job = state.jobs.find((j) => j.id === active?.jobId);
  const [filter, setFilter] = useState<ApplicationStatus | 'all'>('all');
  const count = (s: ApplicationStatus) =>
    state.applications.filter((a) => a.status === s).length;
  const rank = (a: Application) =>
    open.includes(a.status) ? (a.dueOn ?? '9999-12-31') : '9999-12-32';
  const list = state.applications
    .filter((a) => filter === 'all' || a.status === filter)
    .sort((a, b) => rank(a).localeCompare(rank(b)));
  if (active && job) {
    return (
      <>
        <h1>지원 관리</h1>
        <ApplicationPreparation
          key={active.id}
          app={active}
          job={job}
          props={props}
          close={() => select(undefined)}
          openReview={() => props.openReview(job.id)}
        />
      </>
    );
  }
  return (
    <>
      <h1>지원 관리</h1>
      <p>
        지원서를 준비하고 진행 상황을 기록하는 개인 노트입니다. 상태는 내가 입력한
        값이며 기업이 확인한 정보가 아닙니다. 이 앱은 지원서, 이메일, 일정을
        보내거나 만들지 않습니다. 공고 연구의 후보 목록이나 공고 검토에서 지원
        기록을 만들 수 있습니다.
      </p>
      {state.applications.length === 0 ? (
        <p>
          아직 지원 기록이 없습니다. 공고 연구에서 기록한 공고를 열고 “지원 기록
          만들기”를 누르세요.
        </p>
      ) : (
        <>
          <div role="group" aria-label="상태 필터">
            <button
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              전체 {state.applications.length}
            </button>{' '}
            {applicationStatuses.map((s) => (
              <button
                key={s}
                aria-pressed={filter === s}
                onClick={() => setFilter(s)}
              >
                {statusLabel[s]} {count(s)}
              </button>
            ))}
          </div>
          <p>
            <small>
              진행 중(준비 중·지원함·면접)은 기한이 빠른 순으로 먼저 표시합니다.
            </small>
          </p>
          {list.length === 0 && <p>이 상태의 지원 기록이 없습니다.</p>}
          {list.map((app) => (
            <Card
              key={app.id + app.updatedAt}
              app={app}
              job={state.jobs.find((j) => j.id === app.jobId)}
              props={props}
              prepare={() => select(app.id)}
            />
          ))}
        </>
      )}
    </>
  );
}
