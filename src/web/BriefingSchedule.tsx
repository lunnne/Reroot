import { useState } from 'react';
import { type z } from 'zod';
import { type briefingWorkspace } from '../shared/briefing';
import {
  briefingSchedule,
  needsSearchConfirmation,
  type BriefingSchedule as Settings,
  type ScheduledDiscovery,
} from '../shared/briefing-schedule';

type ScheduleView = z.infer<typeof briefingWorkspace>['schedule'];
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const runState = {
  queued: '등록됨',
  running: '진행 중',
  failed: '실패',
  stale: '중단',
  complete: '완료',
};
const tickMessage = {
  disabled: '예약이 꺼져 있어 실행하지 않았습니다.',
  not_due: '오늘 예약 시간이 아직 지나지 않았습니다.',
  busy: '다른 브리핑이 진행 중입니다. 이후 시뮬레이션에서 다시 확인하세요.',
  input_changed:
    '실행 전에 기록이나 예약 설정이 바뀌었습니다. 설정을 확인해 주세요.',
  unchanged:
    '같은 베를린 날짜의 예약 실행이 이미 있습니다. 보관함과 실행 상태를 확인하세요.',
  processed: '로컬 시뮬레이션에서 예약 실행을 처리했습니다.',
};

export function BriefingSchedule({
  settings,
  schedule,
  save,
  tick,
}: {
  settings: Settings;
  schedule: ScheduleView;
  save: (settings: Settings, confirmSearch: boolean) => void;
  tick: () => void;
}) {
  const [values, set] = useState(settings);
  const [terms, setTerms] = useState(settings.terms.join('\n'));
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const input = {
    ...values,
    terms: terms
      .split('\n')
      .map((term) => term.trim())
      .filter(Boolean),
    location: values.location.trim(),
  };
  const confirmationNeeded = needsSearchConfirmation(input, settings);
  return (
    <section>
      <h2>베를린 일일 브리핑 예약</h2>
      <p>
        예약은 로컬에서 시뮬레이션할 수 있습니다. 운영 환경의 자동 실행은 아직
        연결되지 않았습니다.
      </p>
      <p>
        저장된 예약 ·{' '}
        {settings.enabled ? `매일 ${settings.localTime} (베를린)` : '꺼짐'}
      </p>
      {schedule.nextAt && (
        <p>
          다음 예정 · {dateFormat.format(new Date(schedule.nextAt))} (베를린)
          {schedule.waitingForTick && ' · 로컬 시뮬레이션 대기'}
        </p>
      )}
      <p>
        최근 예약 실행 ·{' '}
        {schedule.lastRun
          ? `${dateFormat.format(new Date(schedule.lastRun.createdAt))} (베를린) · ${runState[schedule.lastRun.state]}`
          : '기록 없음'}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const result = briefingSchedule.safeParse(input);
          if (!result.success) {
            setError(
              '시간과 검색 조건을 확인하세요. 검색어는 줄마다 하나씩 최대 4개, 총 120자까지 입력할 수 있습니다.',
            );
            return;
          }
          if (confirmationNeeded && !confirmed) return;
          setError('');
          save(result.data, confirmed);
        }}
      >
        <label className="check">
          <input
            type="checkbox"
            checked={values.enabled}
            onChange={(e) => set({ ...values, enabled: e.target.checked })}
          />
          <span>일일 브리핑 예약 켜기</span>
        </label>
        <label>
          매일 실행 시간 (베를린)
          <input
            type="time"
            required
            value={values.localTime}
            onChange={(e) => set({ ...values, localTime: e.target.value })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={values.discoveryEnabled}
            onChange={(e) => {
              set({ ...values, discoveryEnabled: e.target.checked });
              setConfirmed(false);
            }}
          />
          <span>예약 검색 조건 저장</span>
        </label>
        <p>
          예약 검색은 제공업체 권한이 확인될 때까지 차단됩니다. 기존 공고 검토와
          지원·학습 기록으로 브리핑을 만들 수 있습니다.
        </p>
        {values.discoveryEnabled && (
          <>
            <label>
              검색어 (한 줄에 하나)
              <textarea
                rows={3}
                maxLength={164}
                value={terms}
                onChange={(e) => {
                  setTerms(e.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
            <label>
              검색 지역 (선택)
              <input
                maxLength={80}
                value={values.location}
                onChange={(e) => {
                  set({ ...values, location: e.target.value });
                  setConfirmed(false);
                }}
              />
            </label>
            {confirmationNeeded && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span>
                  입력한 검색어와 지역을 확인했으며 개인 정보를 포함하지
                  않았습니다.
                </span>
              </label>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={confirmationNeeded && !confirmed}>
          예약 설정 저장
        </button>
      </form>
      {schedule.localDispatch && (
        <button type="button" onClick={tick}>
          예약 실행 시뮬레이션
        </button>
      )}
      {schedule.tick && <p role="status">{tickMessage[schedule.tick]}</p>}
    </section>
  );
}

const discoveryStates = {
  disabled: '예약 검색 꺼짐',
  blocked: '예약 검색 권한 차단',
  simulated: '오프라인 검색 시뮬레이션 완료',
  partial: '오프라인 검색 시뮬레이션 일부 완료',
  failed: '오프라인 검색 시뮬레이션 실패',
};
const sourceNames = { arbeitnow: 'Arbeitnow', adzuna: 'Adzuna' };
const sourceStates = {
  disabled: '예약 검색 꺼짐',
  not_configured: '제공업체 미설정',
  permission_blocked: '예약 검색 권한 미확인',
  simulated_success: '오프라인 시뮬레이션 완료',
  simulated_failure: '오프라인 시뮬레이션 실패',
};

export function BriefingDiscovery({
  discovery,
}: {
  discovery: ScheduledDiscovery;
}) {
  return (
    <>
      <h3>{discoveryStates[discovery.status]}</h3>
      <ul>
        {discovery.sources.map((source) => (
          <li key={source.provider}>
            {sourceNames[source.provider]} · {sourceStates[source.status]}
          </li>
        ))}
      </ul>
    </>
  );
}
