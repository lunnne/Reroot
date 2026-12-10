import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { journalSchema, type Command, type Journal } from '../shared/journal';
import { Profile, Interview, Library } from './Profile';
import { Jobs } from './Jobs';
import { Applications } from './Applications';
import { Growth } from './Growth';
import { Market } from './Market';
import { Connections } from './Connections';
import { GrowthPlanPanel } from './GrowthPlan';
import { CvStudio } from './CvStudio';
import { Materials } from './Materials';
import { Profiles } from './Profiles';
import { InterviewPractice } from './Interview';
import { Communication } from './Communication';
import { Atlas } from './Atlas';
import { Briefing } from './Briefing';
import { Daily } from './Daily';
import { Data } from './Data';
import { Icon } from './icons';
import { destinationOf, destinations, type PageName } from './nav';
import { request } from './client';
import './styles.css';

function Workspace() {
  const [state, setState] = useState<Journal>(),
    [page, setPage] = useState<PageName>('오늘의 브리핑');
  const [exploreJobId, setExploreJobId] = useState('');
  const [reviewJobId, setReviewJobId] = useState('');
  const [focusEvidence, setFocusEvidence] = useState(false);
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(true);
  const lock = useRef(false);
  async function refresh() {
    setState(journalSchema.parse(await request('')));
  }
  async function handle(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '연결을 확인하세요.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void handle(refresh);
  }, []);
  const run = (task: () => Promise<void>) => {
    void handle(task);
  };
  async function save(command: Command) {
    if (!state) return;
    const updated = journalSchema.parse(
      await request('', { revision: state.revision, command }),
    );
    setState(updated);
    setMessage('기록을 저장했습니다.');
  }
  const openReview = (jobId: string) => {
    setReviewJobId(jobId);
    setPage('공고 연구');
    setMessage('');
  };
  useEffect(() => {
    document.title = `${page} · REROOT`;
  }, [page]);
  const destination = destinationOf(page);
  const goTo = (target: PageName) => {
    setPage(target);
    setReviewJobId('');
    setFocusEvidence(false);
    setMessage('');
  };
  const pageButton = (p: PageName) => (
    <button
      key={p}
      type="button"
      disabled={busy}
      aria-current={page === p ? 'page' : undefined}
      onClick={() => goTo(p)}
    >
      {p}
    </button>
  );
  return (
    <div className={state ? 'shell' : 'shell shell-bare'}>
      <a className="skip no-print" href="#content">
        본문으로 건너뛰기
      </a>
      {state && (
        <nav aria-label="주요 메뉴" className="rail no-print">
          <p className="brand" lang="en">
            <Icon name="brand" />
            REROOT
          </p>
          {destinations.map((d) => (
            <ul key={d.id} className="rail-group" aria-label={d.name}>
              <li>
                <p className="rail-heading">
                  <Icon name={d.id} />
                  {d.name}
                </p>
                <ul className="rail-items">
                  {d.pages.map((p) => (
                    <li key={p}>{pageButton(p)}</li>
                  ))}
                </ul>
              </li>
            </ul>
          ))}
          <span className="rail-spacer" />
          <button
            type="button"
            className="rail-foot"
            disabled={busy}
            aria-current={page === '내 데이터' ? 'page' : undefined}
            onClick={() => goTo('내 데이터')}
          >
            내 데이터
          </button>
        </nav>
      )}
      {state && (
      <header className="top no-print">
        <p className="brand" lang="en">
          <Icon name="brand" />
          REROOT
        </p>
        <button
          type="button"
          disabled={busy}
          aria-current={page === '내 데이터' ? 'page' : undefined}
          onClick={() => goTo('내 데이터')}
        >
          <Icon name="data" />내 데이터
        </button>
      </header>
      )}
      <div className="stage-main">
        <div role="status" aria-live="polite" className="no-print status-line">
          {busy ? '불러오는 중…' : message}
        </div>
        {!state ? (
          <main id="content" tabIndex={-1}>
            {busy ? (
              <div className="loading-panel">
                <h1>오늘</h1>
                <p>작업 공간을 여는 중입니다…</p>
              </div>
            ) : (
              <div className="error-panel">
                <h1>오늘의 커리어 탐색</h1>
                <p role="alert">
                  작업 공간에 연결하지 못했습니다. 개인 기록은 연결한 뒤 열 수
                  있으며, 기록은 변경되지 않았습니다.
                </p>
                <button disabled={busy} onClick={() => run(refresh)}>
                  다시 연결
                </button>
              </div>
            )}
          </main>
        ) : (
          <>
            {destination && destination.pages.length > 1 && (
              <nav aria-label="하위 메뉴" className="subtabs no-print">
                {destination.pages.map((p) => pageButton(p))}
              </nav>
            )}
            <main className="workspace" id="content" tabIndex={-1}>
              <fieldset disabled={busy} aria-label={page}>
                {page === '오늘의 브리핑' ? (
                  <Daily
                    state={state}
                    openReview={openReview}
                    go={(target) => {
                      setPage(target);
                      setMessage('');
                    }}
                  />
                ) : page === '경력 노트' ? (
                  <Profile
                    {...{ state, save, run, refresh }}
                    focusEvidence={focusEvidence}
                  />
                ) : page === '인터뷰' ? (
                  <Interview {...{ state, save, run, refresh }} />
                ) : page === '강점과 진로' ? (
                  <Library {...{ state, save, run, refresh }} />
                ) : page === '공고 연구' ? (
                  <Jobs
                    {...{ state, save, run, refresh }}
                    initialJobId={reviewJobId || exploreJobId}
                    onSelect={setExploreJobId}
                    openPage={(target) => {
                      setPage(target);
                      setMessage('');
                    }}
                  />
                ) : page === '지원 관리' ? (
                  <Applications {...{ state, save, run, refresh, openReview }} />
                ) : page === '서류 작성' ? (
                  <>
                    <CvStudio {...{ state, save, run, refresh }} />
                    <Materials {...{ state, save, run, refresh }} />
                    <Profiles {...{ state, save, run, refresh }} />
                    <InterviewPractice {...{ state, save, run, refresh }} />
                    <Communication {...{ state, save, run, refresh }} />
                  </>
                ) : page === '성장 탐색' ? (
                  <>
                    <Growth
                      {...{ state, save, run, refresh, openReview }}
                      openEvidence={() => {
                        setFocusEvidence(true);
                        setPage('경력 노트');
                        setMessage('');
                      }}
                    />
                    <Market {...{ state, save, run, refresh }} />
                    <Connections {...{ state, save, run, refresh }} />
                    <GrowthPlanPanel {...{ state, save, run, refresh }} />
                  </>
                ) : page === '커리어 지도' ? (
                  <Atlas
                    {...{ state, save, run, refresh }}
                    openReview={openReview}
                    openPage={(target) => {
                      if (target === '경력 노트') setFocusEvidence(true);
                      setPage(target);
                      setMessage('');
                    }}
                  />
                ) : page === '내 데이터' ? (
                  <Data {...{ state, save, run, refresh }} />
                ) : (
                  <Briefing
                    {...{ state, save, run, refresh, openReview }}
                    openApplications={() => setPage('지원 관리')}
                    openGrowth={() => setPage('성장 탐색')}
                  />
                )}
              </fieldset>
            </main>
            <footer>
              AI 요청{' '}
              {state.usage.aiConfigured
                ? '사용 설정됨'
                : '미설정 · 수동 분석 가능'}{' '}
              · 이번 달 내 예상 사용액 $
              {(state.usage.spent / 1000000).toFixed(4)} · 정산 대기 $
              {(state.usage.held / 1000000).toFixed(4)} · 전체 월 목표 $20 /
              한도 $30
            </footer>
          </>
        )}
      </div>
      {state && (
        <nav aria-label="주요 메뉴" className="bottom no-print">
          {destinations.map((d) => {
            const active = destination?.id === d.id;
            return (
              <button
                key={d.id}
                type="button"
                disabled={busy}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (!active) goTo(d.pages[0]);
                }}
              >
                <Icon name={d.id} />
                {d.name}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');
createRoot(root).render(<Workspace />);
