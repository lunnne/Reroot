import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');

const berlinDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'full',
  timeZone: 'Europe/Berlin',
}).format();

createRoot(root).render(
  <StrictMode>
    <div className="edition">
      <header className="masthead">
        <p className="wordmark" lang="en">REROOT</p>
        <p>{berlinDate} · 베를린</p>
      </header>
      <main>
        <div className="lead">
          <h1>오늘의 커리어 탐색</h1>
          <p>아직 공고를 분석한 기록이 없습니다.</p>
        </div>
        <section aria-labelledby="workspace-status">
          <h2 id="workspace-status">작업 공간</h2>
          <p>공고 입력과 경력 근거를 연결하는 기능을 준비 중입니다.</p>
        </section>
      </main>
    </div>
  </StrictMode>,
);
