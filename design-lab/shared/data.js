/* REROOT design lab · SYNTHETIC fixture. Fictional person, fictional employers, fictional postings.
   Shared by all three directions so the primary tasks are identical. No network, no real records. */
(function () {
  const STATE = {
    confirmed: { ko: '확인됨', glyph: '●', hint: '내가 확인한 기록이 뒷받침합니다' },
    hypothesis: { ko: '가설', glyph: '◐', hint: '기록이 있지만 아직 내가 확정하지 않았습니다' },
    unknown: { ko: '모름', glyph: '○', hint: '연결된 기록이 없습니다' },
    gap: { ko: '격차', glyph: '◆', hint: '기록된 수준이 요건보다 낮습니다' },
  };

  const evidence = [
    { id: 'e1', title: '병동 교대 근무표 재설계', period: '2021–2022', kind: '직접 기록', confirmed: true,
      excerpt: '여러 직군의 교대 요청을 모아 하나의 근무표로 조율하고, 변경 사유를 팀에 문서로 공유했다.',
      de: 'Schichtwünsche mehrerer Berufsgruppen gesammelt, in einen Dienstplan überführt und Änderungen dokumentiert.' },
    { id: 'e2', title: '전자 환자기록 도입 현장 교육', period: '2022', kind: '직접 기록', confirmed: true,
      excerpt: '새 기록 시스템을 도입할 때 동료 열두 명의 질문을 모아 사용 안내서를 쓰고 교육을 진행했다.',
      de: 'Fragen der Kolleg:innen gesammelt, eine Kurzanleitung geschrieben und Schulungen durchgeführt.' },
    { id: 'e3', title: '병상 현황 스프레드시트 정리', period: '2023', kind: '직접 기록', confirmed: false,
      excerpt: '주간 병상 현황을 한 시트로 모으고 수식으로 합계를 냈다. (SQL 사용 경험은 기록 없음)',
      de: 'Wöchentliche Bettenübersicht in einer Tabelle zusammengeführt und mit Formeln ausgewertet.' },
    { id: 'e4', title: '독일어 B2 시험 결과', period: '2020', kind: '증빙 문서', confirmed: true,
      excerpt: 'Goethe-Zertifikat B2 (등급 기록만 있음, C1 기록 없음).',
      de: 'Goethe-Zertifikat B2.' },
  ];

  const skills = [
    { id: 'coord', ko: '일정·팀 조율', de: 'Koordination' },
    { id: 'comm', ko: '이해관계자 소통', de: 'Stakeholder-Kommunikation' },
    { id: 'data', ko: '데이터 정리·분석', de: 'Datenauswertung' },
    { id: 'agile', ko: '애자일 방식', de: 'Agile Methoden' },
    { id: 'german', ko: '독일어 업무 수준', de: 'Deutsch (beruflich)' },
  ];
  // evidence → skill links
  const links = [
    ['e1', 'coord'], ['e1', 'comm'], ['e2', 'comm'], ['e2', 'coord'], ['e3', 'data'], ['e4', 'german'],
  ];

  const jobs = [
    { id: 'j1', title: 'Projektkoordinator Digitalisierung (m/w/d)', org: 'Beispiel Gesundheit GmbH', place: '베를린 · 하이브리드',
      status: 'saved', collected: '12월 8일 붙여넣음',
      reqs: [
        { id: 'r1', de: 'Erfahrung in der Koordination von Teams und Terminen', ko: '팀과 일정 조율 경험', skill: 'coord', state: 'confirmed', ev: ['e1'] },
        { id: 'r2', de: 'Sichere Kommunikation mit Stakeholdern und gute Dokumentation', ko: '이해관계자 소통과 문서화', skill: 'comm', state: 'confirmed', ev: ['e1', 'e2'] },
        { id: 'r3', de: 'Erste Auswertungen mit Excel oder SQL', ko: 'Excel 또는 SQL로 간단한 분석', skill: 'data', state: 'hypothesis', ev: ['e3'] },
        { id: 'r4', de: 'Kenntnisse in agilen Methoden (Scrum, Kanban)', ko: '애자일 방식 이해', skill: 'agile', state: 'unknown', ev: [] },
        { id: 'r5', de: 'Verhandlungssicheres Deutsch (C1)', ko: '업무 수준 독일어(C1)', skill: 'german', state: 'gap', ev: ['e4'] },
      ] },
    { id: 'j2', title: 'Customer Success Manager DACH (m/w/d)', org: 'Beispiel Software AG', place: '원격 · 독일어권',
      status: 'saved', collected: '12월 6일 붙여넣음',
      reqs: [
        { id: 'r1', de: 'Beratung und Schulung von Kund:innen', ko: '고객 상담과 교육', skill: 'comm', state: 'confirmed', ev: ['e2'] },
        { id: 'r2', de: 'Auswertung von Nutzungsdaten', ko: '사용 데이터 해석', skill: 'data', state: 'hypothesis', ev: ['e3'] },
        { id: 'r3', de: 'Erfahrung mit SaaS-Produkten', ko: 'SaaS 제품 경험', skill: 'agile', state: 'unknown', ev: [] },
        { id: 'r4', de: 'Deutsch auf C1-Niveau', ko: '독일어 C1', skill: 'german', state: 'gap', ev: ['e4'] },
      ] },
    { id: 'j3', title: 'Operations Analyst (m/w/d)', org: 'Beispiel Logistik GmbH', place: '함부르크 · 현장 + 재택',
      status: 'applied', collected: '12월 1일 붙여넣음', deadline: '12월 12일',
      reqs: [
        { id: 'r1', de: 'Analyse und Verbesserung von Abläufen', ko: '업무 흐름 분석과 개선', skill: 'coord', state: 'confirmed', ev: ['e1'] },
        { id: 'r2', de: 'Sicherer Umgang mit Tabellenkalkulation', ko: '스프레드시트 활용', skill: 'data', state: 'hypothesis', ev: ['e3'] },
        { id: 'r3', de: 'SQL-Grundkenntnisse', ko: 'SQL 기초', skill: 'data', state: 'unknown', ev: [] },
      ] },
  ];

  const learning = [
    { id: 'l1', title: 'SQL 기초: SELECT와 JOIN 연습', for: { job: 'j1', req: 'r3' }, steps: [{ t: 'SELECT 연습 문제', done: true }, { t: 'JOIN 연습 문제', done: false }, { t: '병상 현황 시트를 쿼리로 다시 풀기', done: false }] },
    { id: 'l2', title: 'Scrum 가이드 읽기', for: { job: 'j1', req: 'r4' }, steps: [{ t: '공식 가이드 한 번 읽기', done: false }] },
  ];

  const actions = [
    { id: 'a1', title: 'Operations Analyst 지원 후 연락 확인', job: 'j3', due: '12월 12일', dueDays: 2, kind: '기한' },
  ];

  const story = [
    { id: 'q1', q: '최근 3년 중 가장 많은 사람을 한 방향으로 모았던 순간은 언제인가요?', hint: '무엇을, 누구와, 어떤 방식으로 했는지 한두 문장이면 충분합니다.' },
    { id: 'q2', q: '그때 당신이 직접 결정한 것과 다른 사람이 정한 것을 나눠 주세요.', hint: '내가 한 일만 기록해야 근거로 쓸 수 있습니다.' },
    { id: 'q3', q: '결과를 어떻게 알았나요? 숫자가 없다면 들은 말이나 달라진 점도 좋습니다.', hint: '모르면 “모름”이라고 적어도 됩니다.' },
  ];

  /* Everything shown as "insight" or "next step" is derived below from the records above. */
  function derive(fixture) {
    if (fixture === 'empty') return { empty: true, evidence: [], jobs: [], learning: [], actions: [] };
    const top = jobs[0];
    const count = (s) => top.reqs.filter((r) => r.state === s).length;
    const evCount = {};
    top.reqs.filter((r) => r.state === 'confirmed').forEach((r) => r.ev.forEach((id) => (evCount[id] = (evCount[id] || 0) + 1)));
    const bestEvId = Object.keys(evCount).sort((a, b) => evCount[b] - evCount[a])[0];
    const bestEv = evidence.find((e) => e.id === bestEvId);
    const nextReq = top.reqs.find((r) => r.state === 'hypothesis');
    const nextEv = nextReq && evidence.find((e) => e.id === nextReq.ev[0]);
    const learnDone = learning.reduce((n, l) => n + l.steps.filter((s) => s.done).length, 0);
    const learnAll = learning.reduce((n, l) => n + l.steps.length, 0);
    return {
      empty: false, top, evidence, jobs, learning, actions, skills, links,
      counts: { confirmed: count('confirmed'), hypothesis: count('hypothesis'), unknown: count('unknown'), gap: count('gap'), total: top.reqs.length },
      bestEv, bestEvSupports: evCount[bestEvId] || 0, nextReq, nextEv, learnDone, learnAll,
    };
  }

  function fixtureFromUrl() { return new URLSearchParams(location.search).get('fixture') === 'empty' ? 'empty' : 'rich'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  window.LAB = { STATE, evidence, skills, links, jobs, learning, actions, story, derive, fixtureFromUrl, esc, reducedMotion,
    ev: (id) => evidence.find((e) => e.id === id), job: (id) => jobs.find((j) => j.id === id) };
})();
