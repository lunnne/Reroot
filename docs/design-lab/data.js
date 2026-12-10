/* global URLSearchParams, location, document, window */
/* REROOT design lab — ONE synthetic dataset shared by all three directions.
   Fictional people, employers and records. No network, no API, no real data. */
(function () {
  const empty = new URLSearchParams(location.search).get('data') === 'empty';
  const facts = [
    { id: 'f1', kind: '프로젝트', text: '고객사 프로젝트 일정을 조율하고 주간 보고를 작성했다.', date: '11/28' },
    { id: 'f2', kind: '도구', text: 'Excel로 교대 근무표를 만들어 매주 갱신했다.', date: '11/28' },
    { id: 'f3', kind: '교육', text: '신입 직원 12명에게 위생 절차를 교육했다.', date: '11/30' },
    { id: 'f4', kind: '어학', text: '독일어 B1 수료증을 보유한다.', date: '12/02' },
    { id: 'f5', kind: '프로젝트', text: '동호회 주방의 재고 목록을 설계했다.', date: '12/03' },
  ];
  const skills = [
    { id: 's1', name: '프로젝트 조율', facts: ['f1', 'f5'] },
    { id: 's2', name: '스프레드시트 운영', facts: ['f2', 'f5'] },
    { id: 's3', name: '교육·온보딩', facts: ['f3'] },
    { id: 's4', name: '독일어 업무 소통', facts: ['f4'] },
    { id: 's5', name: 'SQL', facts: [] },
  ];
  // status: met = evidence confirmed by the owner · hyp = link proposed, not confirmed · gap = known shortfall · unk = nothing recorded
  const jobs = [
    { id: 'j1', title: 'Projektkoordinator Digitalisierung im Gesundheitswesen (m/w/d)', co: 'Beispiel Gesundheit GmbH', place: 'Berlin', saved: '12/08',
      reqs: [
        { key: 'pk', quote: 'Erfahrung in der Projektkoordination', must: true, st: 'met', skill: 's1', facts: ['f1'] },
        { key: 'de', quote: 'Verhandlungssicheres Deutsch (B2)', must: true, st: 'gap', skill: 's4', facts: ['f4'], note: '기록된 수준은 B1입니다.' },
        { key: 'sql', quote: 'SQL-Kenntnisse von Vorteil', must: false, st: 'unk', skill: 's5', facts: [] } ] },
    { id: 'j2', title: 'Operations Analyst (m/w/d)', co: 'Beispiel Logistik GmbH', place: 'Hamburg', saved: '12/06',
      reqs: [
        { key: 'xl', quote: 'Sicherer Umgang mit Excel', must: true, st: 'met', skill: 's2', facts: ['f2', 'f5'] },
        { key: 'doc', quote: 'Prozessdokumentation', must: true, st: 'unk', skill: null, facts: [] },
        { key: 'en', quote: 'Gute Englischkenntnisse', must: true, st: 'unk', skill: null, facts: [] } ] },
    { id: 'j3', title: 'Customer Success Manager DACH', co: 'Beispiel Software AG', place: 'Hybrid', saved: '12/05',
      reqs: [
        { key: 'cs', quote: 'Betreuung von Bestandskunden', must: true, st: 'unk', skill: null, facts: [] },
        { key: 'de', quote: 'Fließend Deutsch (C1)', must: true, st: 'gap', skill: 's4', facts: ['f4'], note: '기록된 수준은 B1입니다.' },
        { key: 'onb', quote: 'Onboarding von Kunden', must: false, st: 'hyp', skill: 's3', facts: ['f3'], note: '직원 교육과 관련 있을 수 있음 — 내가 확정하기 전입니다.' } ] },
    { id: 'j4', title: 'Schulungskoordinator Pflege (m/w/d)', co: 'Beispiel Akademie e.V.', place: 'Berlin', saved: '12/04',
      reqs: [
        { key: 'tr', quote: 'Durchführung von Schulungen', must: true, st: 'met', skill: 's3', facts: ['f3'] },
        { key: 'pk', quote: 'Organisation von Terminen', must: true, st: 'met', skill: 's1', facts: ['f1'] },
        { key: 'de', quote: 'Sehr gute Deutschkenntnisse (B2)', must: true, st: 'gap', skill: 's4', facts: ['f4'], note: '기록된 수준은 B1입니다.' } ] },
  ];
  const apps = [{ job: 'j1', status: '준비 중', due: '12/18', next: '포트폴리오 PDF 확인' }];
  const learning = [
    { id: 'l1', title: '독일어 B2 모의시험 1회', done: false },
    { id: 'l2', title: 'SQL 기초 8시간', done: true },
  ];
  const D = { empty, facts: empty ? [] : facts, skills, jobs: empty ? [] : jobs, apps: empty ? [] : apps, learning: empty ? [] : learning, today: '2026년 12월 10일 목요일' };
  D.fact = (id) => facts.find((f) => f.id === id);
  D.skill = (id) => skills.find((s) => s.id === id);
  D.job = (id) => jobs.find((j) => j.id === id);
  D.stateKo = { met: '근거 확인', hyp: '가설', unk: '모름', gap: '공백' };
  D.stateGlyph = { met: '●', hyp: '◐', unk: '○', gap: '✕' };
  D.mustMet = (j) => j.reqs.filter((r) => r.must && r.st === 'met').length;
  D.mustAll = (j) => j.reqs.filter((r) => r.must).length;
  // Record-derived insight: counted from the data above, never estimated.
  D.insight = () => {
    if (D.empty) return null;
    const bySkill = {};
    D.jobs.forEach((j) => j.reqs.forEach((r) => { if (r.st === 'met' && r.must && r.skill) (bySkill[r.skill] ||= new Set()).add(j.id); }));
    const top = Object.entries(bySkill).sort((a, b) => b[1].size - a[1].size)[0];
    const gapJobs = D.jobs.filter((j) => j.reqs.some((r) => r.key === 'de' && r.st === 'gap'));
    const s = D.skill(top[0]);
    return { skill: s, fact: D.fact(s.facts[0]), jobs: [...top[1]].map(D.job), gapJobs, gapText: 'Deutsch B2 이상' };
  };
  D.next = () => {
    if (D.empty) return { title: '내 경험을 경력 노트에 기록하기', why: '아직 기록이 없습니다. 경험 하나만 적어도 공고 요건과 대조할 근거가 생깁니다.', cta: '경력 노트 열기', view: 'story' };
    return { title: D.job('j1').title.split(' (')[0] + ' 요건 검토 이어가기', why: '필수 요건 3개 중 1개에 근거가 있고, 독일어 요건에는 공백이 기록되어 있습니다.', cta: '검토 열기', view: 'explore', job: 'j1' };
  };
  D.h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k.startsWith('aria-') && typeof v === 'boolean') { if (v || k === 'aria-pressed' || k === 'aria-expanded') e.setAttribute(k, String(v)); }
      else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => c != null && c !== false && e.append(c.nodeType ? c : document.createTextNode(c)));
    return e;
  };
  window.LAB = D;
})();
