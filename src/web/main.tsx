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
import { request } from './client';
import './styles.css';

// Journey stages group the existing pages; every page keeps its name and stays one click away.
const stages = [
  { name: '시작', pages: ['오늘의 브리핑', '경력 노트', '인터뷰'] },
  { name: '탐색', pages: ['강점과 진로', '공고 연구', '성장 탐색', '커리어 지도'] },
  { name: '지원', pages: ['지원 관리', '서류 작성', '커리어 브리핑'] },
  { name: '관리', pages: ['내 데이터'] },
] as const;
type PageName = (typeof stages)[number]['pages'][number];
function Workspace() {
  const [state, setState] = useState<Journal>(),
    [page, setPage] = useState<PageName>('오늘의 브리핑');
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
  const date = new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'full',
    timeZone: 'Europe/Berlin',
  }).format();
  return (
    <div className="edition">
      <a className="skip no-print" href="#content">
        본문으로 건너뛰기
      </a>
      <header className="masthead no-print">
        <p className="wordmark" lang="en">
          REROOT
        </p>
        <p>{date} · 베를린</p>
      </header>
      <div role="status" aria-live="polite" className="no-print status-line">
        {busy ? '불러오는 중…' : message}
      </div>
      {!state ? (
        <main>
          <div>
            <h1>오늘의 커리어 탐색</h1>
            <p>개인 기록은 작업 공간에 연결한 뒤 열 수 있습니다.</p>
            <button disabled={busy} onClick={() => run(refresh)}>
              다시 연결
            </button>
          </div>
        </main>
      ) : (
        <>
          <nav aria-label="연구 노트" className="no-print">
            {stages.map((stage) => (
              <div key={stage.name} role="group" aria-label={stage.name} className="stage">
                <span className="stage-name" aria-hidden="true">{stage.name}</span>
                {stage.pages.map((p) => (
                  <button
                    key={p}
                    disabled={busy}
                    aria-current={page === p ? 'page' : undefined}
                    onClick={() => {
                      setPage(p);
                      setReviewJobId('');
                      setFocusEvidence(false);
                      setMessage('');
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            ))}
          </nav>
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
                  initialJobId={reviewJobId}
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
            · 이번 달 내 예상 사용액 ${(state.usage.spent / 1000000).toFixed(4)}{' '}
            · 정산 대기 ${(state.usage.held / 1000000).toFixed(4)} · 전체 월
            목표 $20 / 한도 $30
          </footer>
        </>
      )}
    </div>
  );
}
const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');
createRoot(root).render(<Workspace />);
