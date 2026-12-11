/* global URLSearchParams, location, window */
/* REROOT design lab v2 — SYNTHETIC fixture. Fictional person, employers and postings.
   No network, no real records. Every number shown in the UI is counted from these arrays. */
(function () {
  const STATE = {
    confirmed: { ko: '확인됨', glyph: '●', hint: '내가 확인한 기록이 뒷받침합니다' },
    hypothesis: { ko: '가설', glyph: '◐', hint: '연결을 제안했지만 아직 내가 확정하지 않았습니다' },
    gap: { ko: '격차', glyph: '▲', hint: '기록된 수준이 요건보다 낮습니다' },
    stale: { ko: '오래됨', glyph: '◷', hint: '기록한 지 오래되어 다시 확인이 필요합니다' },
    unknown: { ko: '모름', glyph: '○', hint: '연결된 기록이 없습니다. 모름은 격차가 아닙니다' },
  };
  const evidence = [
    { id: 'e1', short: '병동 근무표 재설계', title: '병동 교대 근무표 재설계', period: '2021–2022', kind: '직접 기록', state: 'confirmed',
      excerpt: '여러 직군의 교대 요청을 모아 하나의 근무표로 조율하고, 변경 사유를 팀에 문서로 공유했다.',
      de: 'Schichtwünsche mehrerer Berufsgruppen gesammelt, in einen Dienstplan überführt und Änderungen dokumentiert.' },
    { id: 'e2', short: '환자기록 도입 교육', title: '전자 환자기록 도입 현장 교육', period: '2022', kind: '직접 기록', state: 'confirmed',
      excerpt: '새 기록 시스템을 도입할 때 동료 열두 명의 질문을 모아 사용 안내서를 쓰고 교육을 진행했다.',
      de: 'Fragen von zwölf Kolleg:innen gesammelt, eine Kurzanleitung geschrieben und Schulungen durchgeführt.' },
    { id: 'e3', short: '병상 현황 시트', title: '병상 현황 스프레드시트 정리', period: '2023', kind: '직접 기록', state: 'hypothesis',
      excerpt: '주간 병상 현황을 한 시트로 모으고 수식으로 합계를 냈다. SQL 사용 경험은 기록에 없다.',
      de: 'Wöchentliche Bettenübersicht in einer Tabelle zusammengeführt und mit Formeln ausgewertet.' },
    { id: 'e4', short: '독일어 B2 결과', title: '독일어 B2 시험 결과', period: '2020', kind: '증빙 문서', state: 'confirmed',
      excerpt: 'Goethe-Zertifikat B2. 등급 기록만 있고 C1 기록은 없다.',
      de: 'Goethe-Zertifikat B2.' },
    { id: 'e5', short: '재고 목록 설계', title: '동호회 재고 목록 설계', period: '2019', kind: '직접 기록', state: 'stale',
      excerpt: '동호회 주방의 재고 목록을 스프레드시트로 설계했다. 기록한 지 5년 이상 지나 다시 확인이 필요하다.',
      de: 'Bestandsliste für eine Vereinsküche als Tabelle entworfen.' },
  ];
  const skills = [
    { id: 'coord', short: '일정·팀 조율', ko: '일정·팀 조율' },
    { id: 'comm', short: '이해관계자 소통', ko: '이해관계자 소통' },
    { id: 'data', short: '데이터 정리', ko: '데이터 정리·분석' },
    { id: 'agile', short: '애자일 방식', ko: '애자일 방식' },
    { id: 'german', short: '독일어 업무 수준', ko: '독일어 업무 수준' },
  ];
  const links = [['e1', 'coord'], ['e1', 'comm'], ['e2', 'comm'], ['e2', 'coord'], ['e3', 'data'], ['e5', 'data'], ['e4', 'german']];
  const jobs = [
    { id: 'j1', short: 'Projektkoordinator', title: 'Projektkoordinator Digitalisierung (m/w/d)', org: 'Beispiel Gesundheit GmbH', place: '베를린 · 하이브리드', collected: '12월 8일 붙여넣음',
      reqs: [
        { id: 'j1r1', short: '팀·일정 조율', de: 'Erfahrung in der Koordination von Teams und Terminen', ko: '팀과 일정 조율 경험', skill: 'coord', state: 'confirmed', ev: ['e1'] },
        { id: 'j1r2', short: '소통과 문서화', de: 'Sichere Kommunikation mit Stakeholdern und gute Dokumentation', ko: '이해관계자 소통과 문서화', skill: 'comm', state: 'confirmed', ev: ['e1', 'e2'] },
        { id: 'j1r3', short: 'Excel·SQL 분석', de: 'Erste Auswertungen mit Excel oder SQL', ko: 'Excel 또는 SQL로 간단한 분석', skill: 'data', state: 'hypothesis', ev: ['e3'] },
        { id: 'j1r4', short: '애자일 이해', de: 'Kenntnisse in agilen Methoden (Scrum, Kanban)', ko: '애자일 방식 이해', skill: 'agile', state: 'unknown', ev: [] },
        { id: 'j1r5', short: '독일어 C1', de: 'Verhandlungssicheres Deutsch (C1)', ko: '업무 수준 독일어(C1)', skill: 'german', state: 'gap', ev: ['e4'], note: '기록된 수준은 B2입니다.' } ] },
    { id: 'j2', short: 'Customer Success', title: 'Customer Success Manager DACH (m/w/d)', org: 'Beispiel Software AG', place: '원격 · 독일어권', collected: '12월 6일 붙여넣음',
      reqs: [
        { id: 'j2r1', short: '고객 상담·교육', de: 'Beratung und Schulung von Kund:innen', ko: '고객 상담과 교육', skill: 'comm', state: 'confirmed', ev: ['e2'] },
        { id: 'j2r2', short: '사용 데이터 해석', de: 'Auswertung von Nutzungsdaten', ko: '사용 데이터 해석', skill: 'data', state: 'hypothesis', ev: ['e3'] },
        { id: 'j2r3', short: 'SaaS 경험', de: 'Erfahrung mit SaaS-Produkten', ko: 'SaaS 제품 경험', skill: 'agile', state: 'unknown', ev: [] },
        { id: 'j2r4', short: '독일어 C1', de: 'Deutsch auf C1-Niveau', ko: '독일어 C1', skill: 'german', state: 'gap', ev: ['e4'], note: '기록된 수준은 B2입니다.' } ] },
    { id: 'j3', short: 'Operations Analyst', title: 'Operations Analyst (m/w/d)', org: 'Beispiel Logistik GmbH', place: '함부르크 · 현장 + 재택', collected: '12월 1일 붙여넣음', applied: true, deadline: '12월 12일',
      reqs: [
        { id: 'j3r1', short: '업무 흐름 개선', de: 'Analyse und Verbesserung von Abläufen', ko: '업무 흐름 분석과 개선', skill: 'coord', state: 'confirmed', ev: ['e1'] },
        { id: 'j3r2', short: '스프레드시트', de: 'Sicherer Umgang mit Tabellenkalkulation', ko: '스프레드시트 활용', skill: 'data', state: 'hypothesis', ev: ['e3', 'e5'] },
        { id: 'j3r3', short: 'SQL 기초', de: 'SQL-Grundkenntnisse', ko: 'SQL 기초', skill: 'data', state: 'unknown', ev: [] } ] },
  ];
  const learning = [
    { id: 'l1', title: 'SQL 기초: JOIN 연습 문제 풀기', forReq: 'j1r3', done: false },
    { id: 'l2', title: 'Scrum 가이드 한 번 읽기', forReq: 'j1r4', done: false },
    { id: 'l3', title: 'SQL 기초: SELECT 연습 문제 풀기', forReq: 'j1r3', done: true },
  ];
  const person = { name: 'Mira Beispiel', headline: 'Projektkoordination · Gesundheitswesen', city: 'Berlin' };
  const empty = new URLSearchParams(location.search).get('data') === 'empty';
  window.LAB2 = { STATE, evidence: empty ? [] : evidence, skills, links: empty ? [] : links, jobs: empty ? [] : jobs, learning: empty ? [] : learning, person, empty };
})();
