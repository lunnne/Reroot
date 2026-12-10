/* global document, window, location, matchMedia, ResizeObserver, requestAnimationFrame */
/* REROOT design lab v2 — Today · Career Atlas · Application Studio. Plain JS, in-memory only. */
(function () {
  const L = window.LAB2;
  const ST = L.STATE;
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, String(v));
    }
    kids.flat().forEach((c) => c != null && c !== false && e.append(c.nodeType ? c : document.createTextNode(String(c))));
    return e;
  };
  const S = (tag, attrs, ...kids) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) e.setAttribute(k, String(v));
    kids.flat().forEach((c) => c != null && e.append(c.nodeType ? c : document.createTextNode(String(c))));
    return e;
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DE_TITLE = { e1: 'Neugestaltung des Dienstplans (Station)', e2: 'Einführung der elektronischen Patientenakte', e3: 'Bettenübersicht in der Tabellenkalkulation', e4: 'Goethe-Zertifikat B2', e5: 'Bestandsliste für eine Vereinsküche' };

  /* ---------- state ---------- */
  const evOv = {}; // evidence id -> confirmed by the owner in this session
  const reqOv = {}; // requirement id -> confirmed by the owner in this session
  const done = Object.fromEntries(L.learning.map((l) => [l.id, l.done]));
  const contact = { done: false };
  const atlas = { sel: null, filter: new Set(['confirmed', 'hypothesis', 'gap', 'stale', 'unknown']), view: window.innerWidth < 860 ? 'list' : 'map', vb: null };
  const today = { job: 'j1' };
  const studio = {
    doc: 'cv', pane: 'edit', job: 'j1', pending: null,
    name: L.person.name, headline: L.person.headline,
    summary: 'Projektkoordinatorin aus dem Gesundheitswesen mit Erfahrung in der Abstimmung von Teams und Terminen.',
    items: {}, letter: 'Sehr geehrte Damen und Herren,\n\nmit Interesse habe ich Ihre Ausschreibung gelesen. Gern möchte ich Sie in einem Gespräch kennenlernen.\n\nMit freundlichen Grüßen',
    applied: {},
  };

  const jobs = L.jobs, evidence = L.evidence, skills = L.skills;
  const evOf = (id) => evidence.find((e) => e.id === id);
  const skillOf = (id) => skills.find((s) => s.id === id);
  const jobOf = (id) => jobs.find((j) => j.id === id);
  const allReqs = () => jobs.flatMap((j) => j.reqs.map((r) => ({ ...r, job: j.id })));
  const reqOf = (id) => allReqs().find((r) => r.id === id);
  const evState = (e) => (evOv[e.id] ? 'confirmed' : e.state);
  const reqState = (r) => (reqOv[r.id] ? 'confirmed' : r.state);
  const skillState = (s) => {
    const ls = L.links.filter((l) => l[1] === s.id).map((l) => evState(evOf(l[0])));
    for (const k of ['confirmed', 'hypothesis', 'stale']) if (ls.includes(k)) return k;
    return 'unknown';
  };
  const countReq = (job, st) => job.reqs.filter((r) => reqState(r) === st).length;
  const GC = { confirmed: '#1FA774', hypothesis: '#7C5CF0', gap: '#C06F00', stale: '#D8404F', unknown: '#7C8499', role: '#5B4AE6' };
  const shapes = (st, c) => ({
    confirmed: () => [S('circle', { cx: 6, cy: 6, r: 5, fill: c })],
    hypothesis: () => [S('circle', { cx: 6, cy: 6, r: 4.2, fill: 'none', stroke: c, 'stroke-width': 1.6 }), S('path', { d: 'M6 1.8a4.2 4.2 0 0 0 0 8.4z', fill: c })],
    gap: () => [S('path', { d: 'M6 1 11.2 10.5H.8z', fill: c })],
    stale: () => [S('circle', { cx: 6, cy: 6, r: 4.4, fill: 'none', stroke: c, 'stroke-width': 1.6 }), S('path', { d: 'M6 3.4V6l2 1.2', fill: 'none', stroke: c, 'stroke-width': 1.4, 'stroke-linecap': 'round' })],
    unknown: () => [S('circle', { cx: 6, cy: 6, r: 4.2, fill: 'none', stroke: c, 'stroke-width': 1.6 })],
    role: () => [S('path', { d: 'M3 1.5 10 6 3 10.5z', fill: c })],
  })[st]();
  const gl = (st) => S('svg', { viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': 'true', style: 'flex:none' }, ...shapes(st, GC[st]));
  const tag = (st) => h('span', { class: 'tag ' + st }, gl(st), ST[st].ko);

  /* ---------- icons / nav ---------- */
  const ICON = {
    today: () => S('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, S('circle', { cx: 12, cy: 12, r: 4 }), S('path', { d: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4' })),
    atlas: () => S('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'aria-hidden': 'true' }, S('circle', { cx: 5, cy: 17, r: 2 }), S('circle', { cx: 12, cy: 6, r: 2 }), S('circle', { cx: 19, cy: 15, r: 2 }), S('path', { d: 'M6.5 15.6L10.7 7.6M13.6 7.2l4.2 6.6M7 17.4h10' })),
    studio: () => S('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, S('path', { d: 'M7 3h7l4 4v14H7z' }), S('path', { d: 'M14 3v4h4M10 12h5M10 16h5' })),
  };
  const ROUTES = [['today', '오늘'], ['atlas', '커리어 아틀라스'], ['studio', '지원 작업실']];
  const SHORT = { today: '오늘', atlas: '아틀라스', studio: '작업실' };
  function renderNav(cur) {
    for (const [id, big] of [['nav-rail', false], ['nav-bar', true]]) {
      const n = document.getElementById(id);
      n.replaceChildren(...ROUTES.map(([r, label]) => h('a', { href: '#' + r, 'aria-current': r === cur ? 'page' : false, 'aria-label': label }, ICON[r](), big ? SHORT[r] : SHORT[r])));
    }
  }

  /* ---------- drawer (shared by Atlas and Studio) ---------- */
  const drawer = document.getElementById('drawer'), scrim = document.getElementById('scrim');
  let drawerReturn = null;
  function openDrawer(kind, title, body, returnSel) {
    drawerReturn = returnSel || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    document.getElementById('drawer-kind').textContent = kind;
    document.getElementById('drawer-title').textContent = title;
    document.getElementById('drawer-body').replaceChildren(body);
    drawer.setAttribute('aria-hidden', 'false'); drawer.classList.add('open'); scrim.classList.add('open');
    const t = reduced() ? 0 : 60;
    window.setTimeout(() => document.getElementById('drawer-close').focus(), t);
  }
  function closeDrawer(restore = true) {
    if (!drawer.classList.contains('open')) return;
    drawer.classList.remove('open'); scrim.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true');
    if (restore && drawerReturn) {
      const r = drawerReturn; drawerReturn = null;
      const el = typeof r === 'string' ? document.querySelector(r) : r;
      if (el && el.isConnected) el.focus();
    }
    if (atlas.sel && location.hash.startsWith('#atlas')) { /* keep path highlight until the user clears it */ }
  }
  document.getElementById('drawer-close').addEventListener('click', () => closeDrawer());
  scrim.addEventListener('click', () => closeDrawer());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab' && drawer.classList.contains('open')) {
      const f = [...drawer.querySelectorAll('button,[href],input,textarea,select,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!drawer.contains(document.activeElement)) { first.focus(); e.preventDefault(); }
      else if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  });

  /* ---------- Today ---------- */
  function insight() {
    const by = {};
    jobs.forEach((j) => j.reqs.forEach((r) => {
      if (reqState(r) !== 'confirmed') return;
      const ev = r.ev.map(evOf).find((e) => evState(e) === 'confirmed');
      if (ev) (by[ev.id] ||= new Set()).add(j.id);
    }));
    const top = Object.entries(by).sort((a, b) => b[1].size - a[1].size)[0];
    return top ? { ev: evOf(top[0]), jobs: [...top[1]].map(jobOf) } : null;
  }
  function nextAction() {
    const hy = evidence.find((e) => evState(e) === 'hypothesis');
    if (hy) return { title: `가설 하나 확정하기: ${hy.title}`, why: `이 기록을 내 경험으로 확정하면 ${L.links.filter((l) => l[0] === hy.id).length}개 기술과 공고 요건 연결을 확인된 상태로 바꿀 수 있습니다. 확정은 내가 직접 합니다.`, cta: '근거 확인하고 확정', href: '#atlas/' + hy.id };
    const st = evidence.find((e) => evState(e) === 'stale');
    if (st) return { title: `오래된 기록 다시 확인하기: ${st.title}`, why: '기록한 지 오래되어 서류에 쓰기 전 확인이 필요합니다.', cta: '기록 열기', href: '#atlas/' + st.id };
    return { title: '지원 서류에서 독일어 수준을 정확히 표기하기', why: '두 공고가 C1을 요구하고 기록된 수준은 B2입니다. 서류에는 확인된 수준만 적습니다.', cta: '작업실 열기', href: '#studio' };
  }
  function viewToday() {
    const root = h('div', { class: 'view' });
    root.append(h('div', { class: 'eyebrow' }, '2026년 12월 10일 목요일'), h('h1', {}, L.empty ? '안녕하세요, 첫 기록부터 시작해 볼까요?' : '오늘은 한 가지에 집중하면 됩니다'));
    if (L.empty) {
      root.append(h('p', { class: 'sub' }, 'ReRoot는 내가 확인한 경험을 근거로 공고 요건과 이어 줍니다. 아직 기록이 없어서 보여 줄 연결도, 숫자도 없습니다.'));
      root.append(h('div', { class: 'empty' },
        h('div', { class: 'hero' }, h('div', { class: 'eyebrow' }, '첫 단계'), h('h2', {}, '경험 하나를 짧게 적어 보세요'), h('p', {}, '무엇을 했는지 한두 문장이면 충분합니다. 기록은 내가 확정하기 전까지 가설로만 남습니다.'),
          h('button', { class: 'btn on-hero', disabled: true, title: '이 랩은 기록 추가를 구현하지 않습니다' }, '경력 노트 쓰기 (운영 앱 기능)'), h('p', { style: 'margin-top:12px;font-size:14px' }, '이 랩은 화면만 보여 줍니다. ', h('a', { href: location.pathname + '#today', style: 'color:#fff;font-weight:700', onclick: () => { location.search = ''; } }, '기록이 있을 때의 오늘 화면 보기'))),
        h('div', { class: 'card' }, h('h2', {}, '이렇게 이어집니다'), h('div', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('b'), h('i'), h('b'), h('i')),
          h('ol', { class: 'steps' }, h('li', {}, h('div', {}, h('b', {}, '경험 기록'), h('small', { class: 'sub' }, '내가 한 일을 내 말로 적습니다.'))), h('li', {}, h('div', {}, h('b', {}, '공고 붙여넣기'), h('small', { class: 'sub' }, '독일어·영어 원문 그대로 저장합니다.'))), h('li', {}, h('div', {}, h('b', {}, '요건과 대조'), h('small', { class: 'sub' }, '확인됨, 가설, 모름을 구분해 보여 줍니다.')))))));
      return root;
    }
    const ins = insight(), na = nextAction();
    const hero = h('section', { class: 'hero', 'aria-labelledby': 'ins' },
      h('div', { class: 'eyebrow' }, '근거로 본 오늘의 통찰'),
      h('h2', { id: 'ins' }, ins ? `‘${ins.ev.title}’ 기록이 ${ins.jobs.length}개 공고의 요건과 확인된 상태로 이어집니다` : '아직 확인된 연결이 없습니다'),
      ins ? h('p', { class: 'quote' }, ins.ev.excerpt) : null,
      h('p', { style: 'margin-top:12px;font-size:14px;opacity:.95' }, '개수는 내가 확인한 기록을 센 값이며 점수나 합격 가능성이 아닙니다.'),
      h('div', { class: 'next' }, h('div', { class: 'eyebrow' }, '다음 행동 하나'), h('h3', {}, na.title), h('p', {}, na.why), h('a', { class: 'btn primary', href: na.href }, na.cta, ' →')));
    const pathCard = h('section', { class: 'card', 'aria-labelledby': 'pt' });
    const list = h('div', { 'aria-live': 'polite' });
    function drawPath() {
      const job = jobOf(today.job);
      const rows = job.reqs.filter((r) => reqState(r) === 'confirmed').map((r) => ({ r, ev: r.ev.map(evOf).find((e) => evState(e) === 'confirmed'), sk: skillOf(r.skill) }));
      const kids = [];
      rows.forEach(({ r, ev, sk }) => {
        kids.push(h('div', { class: 'chain' },
          h('button', { class: 'node k-evidence', onclick: () => { location.hash = '#atlas/' + ev.id; } }, h('small', {}, '근거'), h('b', {}, ev.short)),
          h('span', { class: 'link', 'aria-hidden': 'true' }),
          h('button', { class: 'node k-skill', onclick: () => { location.hash = '#atlas/' + sk.id; } }, h('small', {}, '기술'), h('b', {}, sk.short)),
          h('span', { class: 'link', 'aria-hidden': 'true' }),
          h('button', { class: 'node k-role', onclick: () => { location.hash = '#atlas/' + r.id; } }, h('small', {}, `${job.short} 요건`), h('b', {}, r.short))));
      });
      list.replaceChildren(...kids, h('p', { class: 'chain-note' }, `${job.title}: 요건 ${job.reqs.length}개 중 확인됨 ${countReq(job, 'confirmed')} · 가설 ${countReq(job, 'hypothesis')} · 모름 ${countReq(job, 'unknown')} · 격차 ${countReq(job, 'gap')}. 연결은 내가 확인한 기록만 표시하며 채용 가능성이 아닙니다.`));
    }
    const chips = jobs.map((j) => h('button', { class: 'chip', 'aria-pressed': j.id === today.job, onclick: (e) => { today.job = j.id; chips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget))); drawPath(); } }, j.short));
    pathCard.append(h('div', { class: 'path-head' }, h('div', {}, h('h2', { id: 'pt' }, '근거 → 기술 → 공고 경로'), h('p', { class: 'sub' }, '공고를 고르면 확인된 연결만 선으로 이어 보입니다.')), h('div', { class: 'roles', role: 'group', 'aria-label': '공고 선택' }, chips)), list);
    drawPath();
    // compact actions
    const learnTotal = L.learning.length;
    const bar = h('i'); const barLabel = h('small', { class: 'sub' });
    const refreshBar = () => { const n = L.learning.filter((l) => done[l.id]).length; bar.style.width = (n / learnTotal * 100) + '%'; barLabel.textContent = `학습 ${n}/${learnTotal} 완료`; };
    const cj = jobs.find((j) => j.applied);
    const act = (id, title, sub, checked, onchange) => h('div', { class: 'act' }, h('input', { type: 'checkbox', id, checked: checked || false, onchange }), h('label', { for: id }, title, h('small', {}, sub)));
    const acts = h('section', { class: 'card', 'aria-labelledby': 'ac' }, h('h2', { id: 'ac' }, '오늘의 작은 행동'),
      h('div', { class: 'actions' },
        cj ? act('a-c', `${cj.short} 지원 후 연락 확인`, `기한 ${cj.deadline} · 내가 기록한 지원 상태`, contact.done, (e) => { contact.done = e.target.checked; }) : null,
        ...L.learning.filter((l) => !l.done || true).slice(0, 2).map((l) => act('a-' + l.id, l.title, `${reqOf(l.forReq).short} 요건 · 학습`, done[l.id], (e) => { done[l.id] = e.target.checked; refreshBar(); }))),
      h('div', { style: 'margin-top:16px' }, barLabel, h('div', { class: 'bar', role: 'progressbar', 'aria-label': '학습 진행' }, bar)));
    refreshBar();
    root.append(h('div', { class: 'today' }, h('div', { class: 'full' }, hero), pathCard, acts));
    return root;
  }

  /* ---------- Atlas ---------- */
  const COLX = { ev: 0, skill: 250, req: 500, role: 750 }, NW = 190, NH = 38;
  function buildGraph() {
    const nodes = [], edges = [];
    let y = 40; const reqY = {}, roleY = {};
    jobs.forEach((j, gi) => {
      const start = y;
      j.reqs.forEach((r) => { reqY[r.id] = y; nodes.push({ id: r.id, kind: 'req', col: 'req', y, label: r.short, get st() { return reqState(r); }, data: r, job: j.id }); y += 46; });
      roleY[j.id] = (start + y - 46) / 2; y += gi < jobs.length - 1 ? 14 : 0;
    });
    const bottom = y - 46;
    const spread = (list) => list.map((_, i) => (list.length === 1 ? 40 : 40 + (bottom - 40) * i / (list.length - 1)));
    const evOrder = ['e1', 'e2', 'e3', 'e5', 'e4'].map(evOf).filter(Boolean), evY = spread(evOrder);
    evOrder.forEach((e, i) => nodes.push({ id: e.id, kind: 'ev', col: 'ev', y: evY[i], label: e.short, get st() { return evState(e); }, data: e }));
    const skY = spread(skills);
    skills.forEach((s, i) => nodes.push({ id: s.id, kind: 'skill', col: 'skill', y: skY[i], label: s.short, get st() { return skillState(s); }, data: s }));
    jobs.forEach((j) => nodes.push({ id: j.id, kind: 'role', col: 'role', y: roleY[j.id], label: j.short, st: 'role', data: j }));
    L.links.forEach(([e, s]) => edges.push({ a: e, b: s, get st() { return evState(evOf(e)); } }));
    jobs.forEach((j) => j.reqs.forEach((r) => { edges.push({ a: r.skill, b: r.id, get st() { return reqState(r); } }); edges.push({ a: r.id, b: j.id, get st() { return reqState(r); } }); }));
    return { nodes, edges, height: bottom + 60 };
  }
  function relevant(g, sel) {
    if (!sel) return null;
    const set = new Set([sel]);
    const walk = (dir) => { const q = [sel]; while (q.length) { const c = q.pop(); g.edges.forEach((e) => { const from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a; if (from === c && !set.has(to)) { set.add(to); q.push(to); } }); } };
    walk(1); walk(-1);
    return set;
  }
  function viewAtlas(param) {
    const root = h('div', { class: 'view' });
    root.append(h('div', { class: 'eyebrow' }, '커리어 아틀라스'), h('h1', {}, '내 기록이 어디로 이어지는지 따라가 보세요'),
      h('p', { class: 'sub' }, '점을 선택하면 그 점에서 이어지는 경로만 밝게 보입니다. 모름은 격차가 아니며, 연결이 있다고 해서 지원 준비가 끝난 것은 아닙니다.'));
    if (L.empty) { root.append(h('div', { class: 'card', style: 'margin-top:24px' }, h('h2', {}, '아직 지도에 올릴 기록이 없습니다'), h('p', { class: 'sub' }, '경험 기록과 공고를 하나씩 추가하면 이곳에 연결이 생깁니다. 지금은 가상의 점도 그리지 않습니다.'), h('a', { class: 'btn primary', style: 'margin-top:14px', href: '#today' }, '오늘 화면으로'))); return root; }
    const g = buildGraph();
    if (param && g.nodes.some((n) => n.id === param)) atlas.sel = param;
    const filterBar = h('div', { class: 'filters', role: 'group', 'aria-label': '상태 필터' }, ...Object.keys(ST).map((k) => h('button', { class: 'chip', 'aria-pressed': atlas.filter.has(k), 'data-f': k, onclick: (e) => { const b = e.currentTarget; if (atlas.filter.has(k)) atlas.filter.delete(k); else atlas.filter.add(k); b.setAttribute('aria-pressed', String(atlas.filter.has(k))); apply(); } }, gl(k), ST[k].ko)));
    const viewSeg = h('div', { class: 'seg', role: 'group', 'aria-label': '보기 방식' },
      ...[['map', '지도'], ['list', '목록']].map(([k, t]) => h('button', { 'aria-pressed': atlas.view === k, 'data-v': k, onclick: () => { atlas.view = k; paint(); } }, t)));
    const wrap = h('div', { class: 'canvas-wrap' });
    root.append(h('div', { class: 'atlas-bar' }, filterBar, viewSeg), wrap);
    root.append(h('p', { class: 'chain-note', 'aria-live': 'polite', id: 'atlas-status' }));
    const VB0 = { x: -10, y: 0, w: 960, h: g.height };
    function apply() {
      const rel = relevant(g, atlas.sel);
      const vis = (n) => n.kind === 'role' || atlas.filter.has(n.st);
      wrap.querySelectorAll('[data-id]').forEach((el) => {
        const n = g.nodes.find((x) => x.id === el.dataset.id);
        const dim = !vis(n) || (rel && !rel.has(n.id));
        el.classList.toggle('dim', dim); el.classList.toggle('sel', n.id === atlas.sel);
        el.setAttribute('aria-pressed', String(n.id === atlas.sel));
      });
      wrap.querySelectorAll('[data-edge]').forEach((el) => {
        const [a, b] = el.dataset.edge.split('>'); const e = g.edges.find((x) => x.a === a && x.b === b);
        const on = (!rel || (rel.has(a) && rel.has(b))) && atlas.filter.has(e.st);
        el.classList.toggle('dim', !on); el.classList.toggle('hot', !!rel && on);
      });
      const status = document.getElementById('atlas-status');
      if (status) { const n = g.nodes.find((x) => x.id === atlas.sel); status.textContent = n ? `선택됨: ${n.label}. 이어지는 점 ${rel.size - 1}개가 밝게 표시됩니다.` : '선택한 점이 없습니다.'; }
    }
    function select(id, opener) {
      atlas.sel = id; apply();
      const n = g.nodes.find((x) => x.id === id);
      openDrawer(n.kind === 'ev' ? '근거' : n.kind === 'skill' ? '기술' : n.kind === 'req' ? '공고 요건' : '공고', n.kind === 'req' ? n.data.ko : n.kind === 'role' ? n.data.title : n.data.title || n.data.ko, drawerBody(n, g, select, repaint), opener || `[data-id="${id}"]`);
    }
    function repaint() { const keep = atlas.sel; paint(); if (keep) { atlas.sel = keep; apply(); } }
    function paint() {
      viewSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === atlas.view)));
      wrap.replaceChildren();
      if (atlas.view === 'map') wrap.append(mapEl(g, VB0, select), legend()); else wrap.append(listEl(g, select), legend());
      apply();
    }
    paint();
    if (param && atlas.sel === param) window.setTimeout(() => select(param, null), 30);
    return root;
  }
  function legend() {
    const line = (st) => { const s = S('svg', { viewBox: '0 0 34 8', 'aria-hidden': 'true' }); s.append(S('line', { x1: 1, x2: 33, y1: 4, y2: 4, class: 'edge ' + st })); return s; };
    return h('div', { class: 'legend', 'aria-label': '선 모양 범례' }, ...['confirmed', 'hypothesis', 'gap', 'stale', 'unknown'].map((k) => h('span', {}, line(k), gl(k), ST[k].ko)), h('span', {}, '선택하면 경로만 진하게, 나머지는 흐리게 보입니다.'));
  }
  function mapEl(g, VB0, select) {
    if (!atlas.vb) atlas.vb = { ...VB0 };
    const svg = S('svg', { class: 'graph', viewBox: `${atlas.vb.x} ${atlas.vb.y} ${atlas.vb.w} ${atlas.vb.h}`, role: 'group', 'aria-label': '근거, 기술, 요건, 공고를 잇는 지도. 점은 Tab 키로 이동하고 Enter로 선택하며 화살표로 이웃 점으로 이동합니다.' });
    const setVb = () => svg.setAttribute('viewBox', `${atlas.vb.x} ${atlas.vb.y} ${atlas.vb.w} ${atlas.vb.h}`);
    const pos = (n) => ({ x: COLX[n.col], y: n.y });
    [['ev', '근거'], ['skill', '기술'], ['req', '공고 요건'], ['role', '공고']].forEach(([c, t]) => svg.append(S('text', { class: 'colhead', x: COLX[c], y: 14 }, t)));
    g.edges.forEach((e) => {
      const a = g.nodes.find((n) => n.id === e.a), b = g.nodes.find((n) => n.id === e.b);
      const x1 = pos(a).x + NW, y1 = pos(a).y, x2 = pos(b).x, y2 = pos(b).y, mx = (x1 + x2) / 2;
      svg.append(S('path', { class: 'edge ' + e.st, 'data-edge': e.a + '>' + e.b, d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}` }));
    });
    const GCOL = GC;
    g.nodes.forEach((n) => {
      const p = pos(n);
      const label = n.kind === 'role' ? `공고 ${n.data.title}` : `${{ ev: '근거', skill: '기술', req: '요건' }[n.kind]} ${n.label}, 상태 ${ST[n.st].ko}`;
      const grp = S('g', { class: 'gnode kind-' + n.kind, 'data-id': n.id, tabindex: 0, role: 'button', 'aria-pressed': 'false', 'aria-label': label, transform: `translate(${p.x} ${p.y - NH / 2})` });
      grp.append(S('rect', { width: NW, height: NH, rx: 12 }), S('g', { class: 'dot', transform: `translate(8 ${NH / 2 - 6})` }, ...shapes(n.kind === 'role' ? 'role' : n.st, GCOL[n.kind === 'role' ? 'role' : n.st])), S('text', { x: 30, y: NH / 2 + 4.5 }, n.label));
      grp.addEventListener('click', () => select(n.id, grp));
      grp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id, grp); return; }
        const dirs = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }, d = dirs[e.key]; if (!d) return;
        e.preventDefault();
        const cols = ['ev', 'skill', 'req', 'role']; let best;
        if (d[0] === 0) best = g.nodes.filter((m) => m.col === n.col && (m.y - n.y) * d[1] > 0).sort((a, b) => Math.abs(a.y - n.y) - Math.abs(b.y - n.y))[0];
        else { const c = cols[cols.indexOf(n.col) + d[0]]; if (c) best = g.nodes.filter((m) => m.col === c).sort((a, b) => Math.abs(a.y - n.y) - Math.abs(b.y - n.y))[0]; }
        if (best) svg.querySelector(`[data-id="${best.id}"]`).focus();
      });
      svg.append(grp);
    });
    // pan by dragging empty space
    let drag = null;
    svg.addEventListener('pointerdown', (e) => { if (e.target.closest('.gnode')) return; drag = { x: e.clientX, y: e.clientY, vb: { ...atlas.vb } }; svg.classList.add('dragging'); svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', (e) => { if (!drag) return; const k = atlas.vb.w / svg.getBoundingClientRect().width; atlas.vb.x = drag.vb.x - (e.clientX - drag.x) * k; atlas.vb.y = drag.vb.y - (e.clientY - drag.y) * k; setVb(); });
    const end = () => { drag = null; svg.classList.remove('dragging'); };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    const zoom = (f) => { const c = { x: atlas.vb.x + atlas.vb.w / 2, y: atlas.vb.y + atlas.vb.h / 2 }; atlas.vb.w = Math.min(960, Math.max(300, atlas.vb.w * f)); atlas.vb.h = atlas.vb.w * VB0.h / VB0.w; atlas.vb.x = c.x - atlas.vb.w / 2; atlas.vb.y = c.y - atlas.vb.h / 2; setVb(); };
    const tools = h('div', { class: 'canvas-tools', role: 'group', 'aria-label': '지도 보기 조절' },
      h('button', { class: 'btn small icon-btn', 'aria-label': '확대', onclick: () => zoom(0.8) }, '+'), h('button', { class: 'btn small icon-btn', 'aria-label': '축소', onclick: () => zoom(1.25) }, '−'),
      h('button', { class: 'btn small', onclick: () => { atlas.vb = { ...VB0 }; setVb(); atlas.sel = null; closeDrawer(false); document.querySelectorAll('.gnode').forEach((x) => x.classList.remove('sel', 'dim')); document.querySelectorAll('.edge').forEach((x) => x.classList.remove('dim', 'hot')); const s = document.getElementById('atlas-status'); if (s) s.textContent = '선택한 점이 없습니다.'; } }, '전체 보기·선택 해제'));
    return h('div', {}, tools, svg);
  }
  function listEl(g, select) {
    const sec = (title, kind) => h('section', {}, h('h3', {}, title), h('ul', {}, ...g.nodes.filter((n) => n.kind === kind).map((n) => h('li', {}, h('button', { 'data-id': n.id, 'aria-pressed': 'false', onclick: (e) => select(n.id, e.currentTarget) }, h('span', {}, n.label), n.kind === 'role' ? h('span', { class: 'sub' }, n.data.org) : tag(n.st))))));
    return h('div', { class: 'listview' }, sec('근거', 'ev'), sec('기술', 'skill'), sec('공고 요건', 'req'), sec('공고', 'role'));
  }
  function drawerBody(n, g, select, repaint) {
    const b = h('div', { style: 'display:grid;gap:16px' });
    const why = h('div', {}), lim = h('div', {});
    const field = (label, node) => h('div', {}, h('div', { class: 'field-label' }, label), node);
    if (n.kind === 'ev') {
      const e = n.data, st = evState(e);
      b.append(field('상태', h('div', {}, tag(st), h('p', { class: 'sub', style: 'margin-top:6px' }, ST[st].hint))), field('출처 · 내가 쓴 기록', h('div', { class: 'src' }, `${e.kind} · ${e.period}`, h('br'), e.excerpt)), field('서류용 독일어 문장', h('div', { class: 'src de', lang: 'de' }, e.de)));
      why.append(`이 기록은 ${L.links.filter((l) => l[0] === e.id).map((l) => skillOf(l[1]).ko).join(', ') || '연결된 기술 없음'}과 이어집니다.`);
      lim.append(st === 'confirmed' ? '내가 확인한 기록이지만, 숙련도나 채용 가능성을 뜻하지 않습니다.' : st === 'hypothesis' ? '이 연결은 제안일 뿐이며 확정 전에는 서류에 넣지 않습니다.' : '기록한 지 오래되어 지금도 맞는지 확인이 필요합니다.');
      if (st !== 'confirmed') b.append(confirmBox(`‘${e.title}’을(를) 내가 한 일로 확정할까요?`, '확정하면 서류 작업실에서 이 기록을 쓸 수 있습니다. 취소하면 아무것도 바뀌지 않습니다.', () => { evOv[e.id] = true; repaint(); closeDrawer(); }));
    } else if (n.kind === 'skill') {
      const evs = L.links.filter((l) => l[1] === n.id).map((l) => evOf(l[0]));
      b.append(field('상태', tag(n.st)), field('이 기술을 뒷받침하는 기록', evs.length ? h('div', { class: 'rel' }, ...evs.map((e) => h('button', { class: 'chip', onclick: () => select(e.id) }, gl(evState(e)), e.short))) : h('p', { class: 'sub' }, '연결된 기록이 없습니다.')));
      why.append('기술은 연결된 기록 중 가장 강한 상태를 따릅니다.'); lim.append('기술 이름은 분류일 뿐 수준을 보증하지 않습니다.');
    } else if (n.kind === 'req') {
      const r = n.data, st = reqState(r), j = jobOf(n.job);
      b.append(field('상태', h('div', {}, tag(st), h('p', { class: 'sub', style: 'margin-top:6px' }, ST[st].hint))), field(`공고 원문 (${j.org})`, h('div', { class: 'src de', lang: 'de' }, '“', r.de, '”')), field('한국어 요약', h('div', {}, r.ko)));
      if (r.ev.length) b.append(field('연결된 기록', h('div', { class: 'rel' }, ...r.ev.map((id) => h('button', { class: 'chip', onclick: () => select(id) }, gl(evState(evOf(id))), evOf(id).short)))));
      why.append(st === 'confirmed' ? '내가 확인한 기록이 이 요건을 뒷받침합니다.' : st === 'hypothesis' ? '기록이 요건과 관련 있어 보이지만 내가 확정하기 전입니다.' : st === 'gap' ? (r.note || '기록된 수준이 요건보다 낮습니다.') : '연결된 기록이 없습니다.');
      lim.append(st === 'unknown' ? '모름은 격차가 아닙니다. 기록이 없을 뿐입니다.' : '이 요건 하나로 합격 가능성을 말할 수 없습니다.');
      if (st === 'hypothesis') {
        const ok = r.ev.length && r.ev.every((id) => evState(evOf(id)) === 'confirmed');
        b.append(ok ? confirmBox('이 근거로 요건을 충족한다고 확정할까요?', `근거: ${r.ev.map((id) => evOf(id).title).join(', ')}`, () => { reqOv[r.id] = true; repaint(); closeDrawer(); })
          : h('div', { class: 'notice info' }, '먼저 연결된 근거를 확정해야 이 요건을 확정할 수 있습니다. 위 연결된 기록을 열어 확인하세요.'));
      }
    } else {
      const j = n.data;
      b.append(field('공고', h('div', { class: 'src' }, `${j.org} · ${j.place}`, h('br'), j.collected, j.applied ? ` · 지원함 (기한 ${j.deadline})` : '')),
        field('요건 상태', h('div', { class: 'rel' }, ...['confirmed', 'hypothesis', 'unknown', 'gap'].map((k) => h('span', { class: 'tag ' + k }, gl(k), `${ST[k].ko} ${countReq(j, k)}`)))),
        field('요건', h('div', { class: 'rel' }, ...j.reqs.map((r) => h('button', { class: 'chip', onclick: () => select(r.id) }, gl(reqState(r)), r.short)))));
      why.append(`요건 ${j.reqs.length}개 중 ${countReq(j, 'confirmed')}개가 확인된 기록과 이어집니다.`); lim.append('붙여넣은 시점의 공고 내용입니다. 지금도 모집 중인지는 확인되지 않았고, 지원 준비 완료를 뜻하지 않습니다.');
      b.append(h('a', { class: 'btn', href: '#studio', onclick: () => { studio.job = j.id; closeDrawer(false); } }, '이 공고로 서류 작업하기'));
    }
    b.append(field('왜 이어지나요', why), field('한계', lim));
    const rel = relevant(g, n.id);
    b.append(field('이어지는 점', h('div', { class: 'rel' }, ...g.nodes.filter((m) => rel.has(m.id) && m.id !== n.id).map((m) => h('button', { class: 'chip', onclick: () => select(m.id) }, m.label)))));
    return b;
  }
  function confirmBox(q, detail, onYes) {
    const box = h('div', { class: 'confirm-box' });
    const ask = h('button', { class: 'btn primary', onclick: () => { box.replaceChildren(h('b', {}, q), h('p', { class: 'sub' }, detail), h('div', { class: 'rel' }, h('button', { class: 'btn primary', onclick: onYes }, '네, 확정합니다'), h('button', { class: 'btn', onclick: () => box.replaceChildren(ask) }, '취소'))); box.querySelector('button').focus(); } }, '확정하기…');
    box.append(ask); return box;
  }

  /* ---------- Studio ---------- */
  function usableEvidence() { return evidence.filter((e) => e.id !== 'e4'); }
  function itemState(e) { if (!(e.id in studio.items)) studio.items[e.id] = { on: evState(e) === 'confirmed', text: e.de }; return studio.items[e.id]; }
  function suggestionsFor(job) {
    return job.reqs.map((r) => {
      const ev = r.ev.map(evOf).find(Boolean);
      const st = reqState(r), ok = st === 'confirmed' && ev && evState(ev) === 'confirmed';
      return { r, ev, ok, st, text: ev ? ev.de : '' };
    });
  }
  function pdfPreview() {
    const job = jobOf(studio.job);
    const a4 = h('div', { class: 'a4', lang: 'de' });
    if (studio.doc === 'cv') {
      const chosen = usableEvidence().filter((e) => itemState(e).on);
      a4.append(h('div', { class: 'nm' }, studio.name || ' '), h('div', { class: 'hl' }, studio.headline), h('div', { class: 'ct' }, `${L.person.city} · kontakt@beispiel.example (Platzhalter)`),
        h('h4', {}, 'Profil'), h('p', {}, studio.summary), h('h4', {}, 'Berufserfahrung und Projekte'),
        h('ul', {}, ...(chosen.length ? chosen.map((e) => h('li', {}, h('div', { class: 'row' }, h('b', {}, DE_TITLE[e.id]), h('span', { class: 'muted' }, e.period)), h('div', {}, itemState(e).text))) : [h('li', { class: 'muted' }, 'Noch keine Einträge ausgewählt.')])),
        h('h4', {}, 'Sprachen'), h('ul', {}, h('li', {}, 'Deutsch: B2 (Goethe-Zertifikat, 2020)')));
    } else {
      a4.append(h('div', { class: 'muted' }, `${studio.name} · ${L.person.city}`), h('div', { style: 'margin:26px 0 4px' }, job.org), h('div', { class: 'muted' }, job.place), h('div', { class: 'muted', style: 'text-align:right' }, 'Berlin, 10. Dezember 2026'),
        h('h4', { style: 'margin-top:22px;color:#111;text-transform:none;font-size:15px;letter-spacing:0' }, `Bewerbung als ${job.title}`), h('p', {}, studio.letter));
    }
    return a4;
  }
  function viewStudio() {
    const root = h('div', { class: 'view' });
    root.append(h('div', { class: 'eyebrow' }, '지원 작업실'), h('h1', {}, '한 번에 한 문서만, 근거와 함께'),
      h('p', { class: 'sub' }, '문서는 독일어로 작성됩니다. 왼쪽에서 고치면 오른쪽 A4 미리보기가 바로 바뀝니다. 이 목업은 아무것도 저장하거나 내보내지 않습니다.'));
    if (L.empty) { root.append(h('div', { class: 'card', style: 'margin-top:24px' }, h('h2', {}, '서류를 만들 근거가 아직 없습니다'), h('p', { class: 'sub' }, '확인된 경험 기록이 생기면 이곳에서 독일어 이력서와 지원서를 한 문서씩 다듬을 수 있습니다. 근거 없이 자격이나 수치를 채우지 않습니다.'), h('a', { class: 'btn primary', style: 'margin-top:14px', href: '#today' }, '오늘 화면으로'))); return root; }
    const wrap = h('div', { class: 'studio', 'data-pane': studio.pane });
    const preview = h('div', { class: 'pv-wrap' });
    const sizer = h('div', { class: 'pv-sizer' }), frame = h('div', { class: 'pv-frame' }, sizer);
    preview.append(frame, h('p', { class: 'pv-note' }, 'A4 미리보기 · 독일어 · 내보내기는 이 랩에서 제공하지 않습니다. 운영 앱의 인쇄·ATS 내보내기는 그대로입니다.'));
    let a4 = null;
    const scale = () => { const w = frame.clientWidth - 36; if (w <= 0 || !a4) return; const k = Math.min(1, w / 794); a4.style.transform = `scale(${k})`; sizer.style.width = 794 * k + 'px'; sizer.style.height = 1123 * k + 'px'; };
    const refresh = () => { const n = pdfPreview(); if (a4) a4.replaceWith(n); else sizer.append(n); a4 = n; scale(); };
    new ResizeObserver(scale).observe(frame);

    const docSeg = h('div', { class: 'seg', role: 'group', 'aria-label': '문서 종류' }, ...[['cv', '이력서 (Lebenslauf)'], ['letter', '지원서 (Anschreiben)']].map(([k, t]) => h('button', { 'aria-pressed': studio.doc === k, onclick: () => { studio.doc = k; studio.pending = null; rebuildEditor(); docSeg.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(['cv', 'letter'][i] === k))); refresh(); } }, t)));
    const jobSel = h('select', { id: 'job', onchange: (e) => { studio.job = e.target.value; studio.pending = null; rebuildEditor(); refresh(); } }, ...jobs.map((j) => h('option', { value: j.id, selected: j.id === studio.job }, j.title)));
    const paneSeg = h('div', { class: 'seg mtabs', role: 'tablist', 'aria-label': '편집 또는 미리보기' }, ...[['edit', '편집'], ['preview', '미리보기']].map(([k, t]) => h('button', { role: 'tab', 'aria-selected': studio.pane === k, onclick: () => { studio.pane = k; wrap.dataset.pane = k; paneSeg.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-selected', String(['edit', 'preview'][i] === k))); scale(); } }, t)));
    const ctxBtn = h('button', { class: 'btn', onclick: () => openDrawer('공고 요건과 근거', jobOf(studio.job).title, ctxBody(), ctxBtn) }, '공고·근거 보기');
    root.append(h('div', { class: 'studio-top' }, docSeg, h('div', { class: 'rel' }, paneSeg, ctxBtn, h('button', { class: 'btn', disabled: true, title: '이 목업은 내보내기를 제공하지 않습니다' }, '내보내기 (랩에서는 없음)'))));
    const editor = h('div', { class: 'editor' });
    function rebuildEditor() { editor.replaceChildren(...editorCards()); }
    const input = (id, label, key, multi) => { const el = h(multi ? 'textarea' : 'input', { id, value: multi ? false : studio[key] }); if (multi) el.value = studio[key]; el.addEventListener('input', () => { studio[key] = el.value; refresh(); }); return h('div', { class: 'f' }, h('label', { for: id }, label), el); };
    function applySuggestion(sg) {
      const key = studio.doc === 'cv' ? 'summary' : 'letter';
      const sentence = studio.doc === 'cv' ? sg.text : sg.text;
      studio[key] = studio[key].replace(/\s*$/, '') + (studio.doc === 'cv' ? ' ' : '\n\n') + sentence;
      studio.applied[studio.doc + sg.r.id] = true; studio.pending = null; rebuildEditor(); refresh();
      const target = document.getElementById(studio.doc === 'cv' ? 'f-summary' : 'f-letter'); if (target) { target.focus(); target.classList.add('flash'); }
    }
    function editorCards() {
      const job = jobOf(studio.job), cards = [];
      cards.push(h('div', { class: 'card' }, h('div', { class: 'f' }, h('label', { for: 'job' }, '목표 공고'), jobSel),
        studio.doc === 'cv' ? [input('f-name', '이름', 'name'), input('f-head', '직함', 'headline'), input('f-summary', '프로필 (독일어)', 'summary', true)] : [input('f-name', '이름', 'name'), input('f-letter', '본문 (독일어)', 'letter', true)]));
      if (studio.doc === 'cv') {
        cards.push(h('div', { class: 'card' }, h('h2', {}, '경력·프로젝트 항목'), h('p', { class: 'sub', style: 'margin-bottom:10px' }, '확인된 기록만 서류에 넣을 수 있습니다.'),
          h('ul', { class: 'items' }, ...usableEvidence().map((e) => { const it = itemState(e), st = evState(e), can = st === 'confirmed';
            const cb = h('input', { type: 'checkbox', id: 'it-' + e.id, checked: it.on && can, disabled: !can, onchange: (ev) => { it.on = ev.target.checked; refresh(); } });
            const tx = h('input', { type: 'text', 'aria-label': `${e.short} 문장`, value: it.text, disabled: !can, style: 'width:100%;margin-top:6px;border:1px solid var(--line-strong);border-radius:10px;padding:8px 10px;min-height:40px' });
            tx.addEventListener('input', () => { it.text = tx.value; refresh(); });
            return h('li', {}, cb, h('label', { for: 'it-' + e.id }, h('b', {}, e.title), ' ', tag(st), can ? tx : h('small', { class: 'sub', style: 'display:block' }, st === 'hypothesis' ? '확정 전 가설이라 서류에 넣지 않습니다. 아틀라스에서 확정할 수 있습니다.' : '오래된 기록입니다. 다시 확인한 뒤 사용하세요.'))); }))));
      }
      const sgs = suggestionsFor(job);
      cards.push(h('section', { class: 'card suggest', 'aria-labelledby': 'sgh' }, h('div', {}, h('h2', { id: 'sgh' }, '근거 기반 문장 제안'), h('p', { class: 'sub' }, `${job.short} 요건별로 확인된 기록만 문장으로 제안합니다. 적용 전에 항상 확인을 거칩니다.`)),
        ...sgs.map((sg) => {
          const applied = studio.applied[studio.doc + sg.r.id] || (studio[studio.doc === 'cv' ? 'summary' : 'letter'].includes(sg.text) && sg.text);
          if (sg.st === 'gap') return h('div', { class: 'notice' }, h('b', {}, sg.r.ko), ': ', sg.r.note || '기록된 수준이 요건보다 낮습니다.', ' 서류에는 확인된 수준만 적고, 제안 문장은 만들지 않습니다.');
          if (sg.st === 'unknown') return h('div', { class: 'sg', style: 'background:var(--canvas);border-color:var(--line)' }, h('div', {}, h('b', {}, sg.r.ko), ' ', tag('unknown')), h('small', { class: 'sub' }, '연결된 기록이 없어 제안할 문장이 없습니다. 모름은 격차가 아닙니다.'));
          const box = h('div', { class: 'sg' }, h('div', {}, h('b', {}, sg.r.ko), ' ', tag(sg.st)), h('q', { lang: 'de' }, sg.text));
          if (!sg.ok) box.append(h('small', { class: 'sub' }, '근거가 아직 확정되지 않아 적용할 수 없습니다.'), h('a', { class: 'btn small', href: '#atlas/' + sg.ev.id }, '아틀라스에서 확정하기'));
          else if (applied) box.append(h('span', { class: 'tag confirmed' }, '● 적용됨'));
          else if (studio.pending === sg.r.id) box.append(h('div', { class: 'confirm-box' }, h('b', {}, `${studio.doc === 'cv' ? '프로필' : '본문'} 끝에 이 문장을 추가할까요?`), h('small', { class: 'sub' }, `근거: ${sg.ev.title} (내가 확인함). 적용 후에도 직접 고칠 수 있습니다.`), h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: () => applySuggestion(sg) }, '확인하고 적용'), h('button', { class: 'btn small', onclick: () => { studio.pending = null; rebuildEditor(); } }, '취소'))));
          else box.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { studio.pending = sg.r.id; rebuildEditor(); const b = editor.querySelector('.confirm-box .btn.primary'); if (b) b.focus(); } }, '적용 검토…')));
          return box;
        })));
      return cards;
    }
    function ctxBody() {
      const job = jobOf(studio.job);
      return h('div', { style: 'display:grid;gap:14px' }, h('div', { class: 'src' }, `${job.org} · ${job.place}`, h('br'), job.collected), ...job.reqs.map((r) => h('div', { class: 'src' }, h('div', { class: 'row', style: 'display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap' }, h('b', {}, r.ko), tag(reqState(r))), h('div', { class: 'src de', lang: 'de', style: 'margin-top:8px' }, r.de),
        r.ev.length ? h('div', { style: 'margin-top:8px;font-size:14px' }, '근거: ', r.ev.map((id) => evOf(id).title).join(' · ')) : h('div', { class: 'sub', style: 'margin-top:8px;font-size:14px' }, '연결된 기록 없음'))));
    }
    rebuildEditor(); wrap.append(editor, preview); root.append(wrap);
    requestAnimationFrame(refresh);
    return root;
  }

  /* ---------- router ---------- */
  function route() {
    const [r, param] = location.hash.replace('#', '').split('/');
    const cur = ['today', 'atlas', 'studio'].includes(r) ? r : 'today';
    closeDrawer(false);
    renderNav(cur);
    const main = document.getElementById('main');
    const v = cur === 'today' ? viewToday() : cur === 'atlas' ? viewAtlas(param) : viewStudio();
    main.replaceChildren(v);
    document.title = `ReRoot · ${ROUTES.find((x) => x[0] === cur)[1]} (디자인 랩 v2)`;
    if (!param) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => { atlas.vb = null; route(); });
  route();
})();
