import type { Journal } from '../shared/journal';
import {
  assessmentText,
  buildShortlist,
  type Entry,
} from '../shared/assessment';

const cut = (text: string, n: number) =>
  text.length > n ? text.slice(0, n - 1) + '…' : text;

function Evidence({ entry }: { entry: Entry }) {
  const a = entry.assessment;
  return (
    <>
      {[...a.mandatory, ...a.preferred]
        .filter((i) => i.evidence.length && i.state !== 'unknown')
        .slice(0, 4)
        .map((i) => (
          <blockquote key={i.quote}>
            <small>공고 요건 원문</small> {cut(i.quote, 200)}
            {i.evidence.map((e) => (
              <p key={e.id}>
                <small>연결한 확인된 경력 근거</small> {cut(e.text, 160)}
              </p>
            ))}
          </blockquote>
        ))}
    </>
  );
}
function Row({
  entry,
  open,
  detail,
  tracked,
  track,
}: {
  entry: Entry;
  open: (id: string) => void;
  detail?: boolean;
  tracked: boolean;
  track: (id: string) => void;
}) {
  const { job, assessment: a } = entry;
  return (
    <div className="record">
      <strong>{job.title}</strong>
      <p>
        {job.company || '회사 미확인'} · {assessmentText(a)} · 채용 상태 미확인
        {job.disposition === 'saved' ? ' · 저장함' : ''}
      </p>
      {job.url && (
        <a href={job.url} target="_blank" rel="noreferrer">
          원문 열기
        </a>
      )}
      <p>
        필수 요건 근거 {a.counts.mandatory.met}/{a.counts.mandatory.total} ·
        우대 요건 근거 {a.counts.preferred.met}/{a.counts.preferred.total}
        {a.counts.preferred.gap + a.counts.preferred.partial > 0
          ? ` · 우대 차이 또는 부분 ${a.counts.preferred.gap + a.counts.preferred.partial}건`
          : ''}
      </p>
      <ul>
        {a.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {detail && <Evidence entry={entry} />}
      {job.feedback && (
        <p>
          <small>내 메모</small> {cut(job.feedback, 200)}
        </p>
      )}
      <p>
        <strong>다음 행동</strong> · {entry.nextAction}
      </p>
      {detail && (
        <details>
          <summary>한계</summary>
          <ul>
            {a.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </details>
      )}
      <button type="button" onClick={() => open(job.id)}>
        검토 열기
      </button>{' '}
      {tracked ? (
        <small>지원 관리에 기록됨</small>
      ) : (
        <button type="button" onClick={() => track(job.id)}>
          지원 기록 만들기
        </button>
      )}
    </div>
  );
}

export function Shortlist({
  state,
  open,
  track,
}: {
  state: Journal;
  open: (id: string) => void;
  track: (id: string) => void;
}) {
  const tracked = (id: string) =>
    state.applications.some((a) => a.jobId === id);
  const list = buildShortlist(
    state.jobs,
    state.facts,
    state.profileKey,
    undefined,
    state.profileRevision,
  );
  const rest = list.needsCheck.length + list.blocked.length;
  return (
    <section aria-labelledby="shortlist-title">
      <h2 id="shortlist-title">내 후보 목록</h2>
      <p>
        내가 직접 기록하고 요건별로 검토한 공고만 사용합니다. 검색 결과는 이
        목록에 자동으로 들어오지 않습니다. 이 목록은 지원 가능성이나 채용 확률이
        아니라, 확인한 근거로 먼저 살펴볼 만한 공고를 모은 것입니다.
      </p>
      {list.shortlist.length === 0 ? (
        <p>
          {state.jobs.length === 0
            ? '아직 기록한 공고가 없습니다. 실제 공고 원문을 기록하고 요건별 근거를 검토하면 여기에 나타납니다.'
            : '지금 기준으로 근거가 모두 확인된 공고가 없습니다. 아래 확인이 필요한 공고의 필수 요건과 내 필수 조건을 먼저 검토하세요.'}
        </p>
      ) : (
        <>
          <p>
            <small>
              정렬 기준: 충족한 우대 요건 수, 우대 차이 수, 연결한 근거 수, 저장
              여부, 기록 시각 순. 상위 {list.shortlist.length}건
              {list.overflow > 0 ? ` (그 외 ${list.overflow}건 생략)` : ''}.
            </small>
          </p>
          {list.shortlist.map((e) => (
            <Row
              key={e.job.id}
              entry={e}
              open={open}
              detail
              tracked={tracked(e.job.id)}
              track={track}
            />
          ))}
        </>
      )}
      {rest > 0 && (
        <details>
          <summary>
            확인이 필요하거나 막힌 공고 {rest}건 · 후보 목록에 포함하지 않음
          </summary>
          {list.blocked.length > 0 && <h3>알려진 필수 차이</h3>}
          {list.blocked.map((e) => (
            <Row
              key={e.job.id}
              entry={e}
              open={open}
              tracked={tracked(e.job.id)}
              track={track}
            />
          ))}
          {list.needsCheck.length > 0 && <h3>확인 필요 · 미검토 · 재검토</h3>}
          {list.needsCheck.map((e) => (
            <Row
              key={e.job.id}
              entry={e}
              open={open}
              tracked={tracked(e.job.id)}
              track={track}
            />
          ))}
        </details>
      )}
      {list.dismissed > 0 && (
        <p>
          <small>제외한 공고 {list.dismissed}건은 표시하지 않았습니다.</small>
        </p>
      )}
    </section>
  );
}
