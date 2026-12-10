/* Direction 1 · Discovery canvas — interactive synthetic mock. Hash routes: #/today #/story #/explore[/job[/req]] #/studio */
(function () {
  const { esc, STATE } = LAB;
  const app = document.getElementById('app');
  const fixture = LAB.fixtureFromUrl();
  const SHORT = { e1: '병동 근무표', e2: '환자기록 교육', e3: '병상 시트', e4: 'B2 시험' };
  const NAV = [['today', '오늘', 'M4 12l8-7 8 7v8h-5v-6H9v6H4z'], ['story', '나의 경험', 'M5 4h14v16H5zM8 9h8M8 13h6'], ['explore', '탐색', 'M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4-4'], ['grow', '성장', null], ['studio', '지원', 'M6 3h9l4 4v14H6zM14 3v5h5']];
  const ICON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const dot = (s) => `<span class="dot ${s}" aria-hidden="true"></span>`;
  const st = (s) => `<span class="st">${dot(s)}${STATE[s].ko}</span>`;
  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const BRAND = `<a class="brand" href="#/today" aria-label="REROOT 오늘로"><svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="5" cy="19" r="3" fill="currentColor"/><circle cx="13" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="21" cy="14" r="3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/><path d="M7.4 17.2L11 11.6M16 9.8l2.9 2.6" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>reroot</a>`;

  /* ---------- state ---------- */
  const draftsAnswers = ['', '', ''];
  const storyDrafts = {}; // id -> confirmed boolean
  const PARAS = [
    { id: 'p1', label: '도입', text: 'mit großem Interesse habe ich Ihre Ausschreibung als Projektkoordinator Digitalisierung gelesen. Nach mehreren Jahren in der Koordination auf einer Krankenhausstation möchte ich diese Erfahrung in digitale Projekte einbringen.', ev: ['e1'] },
    { id: 'p2', label: '근거 1', text: 'Auf meiner Station habe ich die Schichtwünsche mehrerer Berufsgruppen gesammelt, in einen gemeinsamen Dienstplan überführt und jede Änderung für das Team dokumentiert.', ev: ['e1'] },
    { id: 'p3', label: '근거 2', text: 'Bei der Einführung der elektronischen Patientenakte habe ich die Fragen meiner Kolleg:innen gesammelt, eine Kurzanleitung geschrieben und Schulungen durchgeführt.', ev: ['e2'] },
    { id: 'p4', label: '근거 3', text: 'Mit agilen Methoden wie Scrum habe ich bereits in mehreren Projekten gearbeitet.', ev: [] },
    { id: 'p5', label: '맺음', text: 'Über die Einladung zu einem Gespräch freue ich mich.', ev: null },
  ];
  let storyStep = 0, studioView = 'edit', jobFilter = 'all', lastConfirmed = null;

  /* ---------- helpers ---------- */
  function route() {
    const [, page = 'today', a, b] = location.hash.split('/');
    return { page: ['today', 'story', 'explore', 'studio'].includes(page) ? page : 'today', a, b };
  }
  function shell(page, inner) {
    const nav = NAV.map(([k, ko]) => k === 'grow' ? `<span title="이 랩의 범위 밖" aria-disabled="true">${ko}</span>` : `<a href="#/${k}" ${page === k ? 'aria-current="page"' : ''}>${ko}</a>`).join('');
    const tabs = NAV.map(([k, ko, d]) => k === 'grow' ? `<span aria-disabled="true">${ICON('M4 18l5-6 4 3 7-9')}${ko}</span>` : `<a href="#/${k}" ${page === k ? 'aria-current="page"' : ''}>${ICON(d)}${ko}</a>`).join('');
    return `<header class="top">${BRAND}<nav class="nav" aria-label="주요 메뉴">${nav}</nav><span class="dateline">12월 10일 목요일 · 베를린</span></header><main id="main" class="screen" tabindex="-1">${inner}</main><nav class="tabbar" aria-label="주요 메뉴">${tabs}</nav>`;
  }
  function counts(job) { const c = { confirmed: 0, hypothesis: 0, unknown: 0, gap: 0 }; job.reqs.forEach((r) => c[r.state]++); return c; }
  function chips(job) { const c = counts(job); return `<span class="chips" aria-label="요건 상태: 확인됨 ${c.confirmed}, 가설 ${c.hypothesis}, 모름 ${c.unknown}, 격차 ${c.gap}">${['confirmed', 'hypothesis', 'unknown', 'gap'].map((s) => c[s] ? `<i>${dot(s)}${c[s]}</i>` : '').join('')}</span>`; }

  /* ---------- connection visualisation (record-derived) ---------- */
  function viz(d, compact) {
    const job = d.top, W = compact ? 330 : 520, H = compact ? 118 : 232;
    const ev = d.evidence, rq = job.reqs;
    const ex = (i) => compact ? 28 + i * ((W - 56) / Math.max(ev.length - 1, 1)) : 150, ey = (i) => compact ? 14 : 30 + i * 57;
    const rx = (i) => compact ? 28 + i * ((W - 56) / Math.max(rq.length - 1, 1)) : 372, ry = (i) => compact ? 100 : 24 + i * 46;
    const edges = [];
    rq.forEach((r, ri) => r.ev.forEach((id) => { const ei = ev.findIndex((e) => e.id === id); if (ei < 0) return;
      const x1 = ex(ei), y1 = ey(ei), x2 = rx(ri), y2 = ry(ri);
      const dd = compact ? `M${x1},${y1 + 6} C${x1},${H / 2} ${x2},${H / 2} ${x2},${y2 - 8}` : `M${x1 + 8},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 10},${y2}`;
      edges.push(`<path class="edge draw" data-e="${id}" data-r="${r.id}" d="${dd}" style="--len:600"/>`); }));
    const shape = (s, x, y, big) => {
      const r = big ? 7 : 6;
      if (s === 'confirmed') return `<circle cx="${x}" cy="${y}" r="${r}" fill="#b9d3a8"/><circle class="ring" cx="${x}" cy="${y}" r="${r + 5}"/>`;
      if (s === 'hypothesis') return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#e6cd7a" stroke-width="2" stroke-dasharray="3 2.4"/><circle class="ring" cx="${x}" cy="${y}" r="${r + 5}"/>`;
      if (s === 'unknown') return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#c9d6c9" stroke-width="1.6" stroke-dasharray="1.4 3"/><circle class="ring" cx="${x}" cy="${y}" r="${r + 5}"/>`;
      return `<rect x="${x - r + 1}" y="${y - r + 1}" width="${(r - 1) * 2}" height="${(r - 1) * 2}" fill="#f0a48f" transform="rotate(45 ${x} ${y})"/><circle class="ring" cx="${x}" cy="${y}" r="${r + 5}"/>`;
    };
    const evNodes = ev.map((e, i) => `<g tabindex="0" role="link" data-e="${e.id}" aria-label="근거 ${esc(e.title)}${e.confirmed ? '' : ' (가설)'} 보기">${shape(e.confirmed ? 'confirmed' : 'hypothesis', ex(i), ey(i))}${compact ? '' : `<text class="vl" x="${ex(i) - 18}" y="${ey(i) + 4}" text-anchor="end">${esc(SHORT[e.id])}</text>`}</g>`).join('');
    const rqNodes = rq.map((r, i) => `<g tabindex="0" role="link" data-r="${r.id}" aria-label="요건 ${esc(r.ko)}, ${STATE[r.state].ko}">${shape(r.state, rx(i), ry(i))}${compact ? '' : `<text class="vl ${r.state === 'unknown' ? 'dim' : ''}" x="${rx(i) + 20}" y="${ry(i) + 4}">${esc(LAB.skills.find((s) => s.id === r.skill).ko)}</text>`}</g>`).join('');
    const colTitle = compact ? '' : `<text class="vl dim" x="150" y="8" text-anchor="middle">내 기록</text><text class="vl dim" x="372" y="8" text-anchor="middle">공고 요건</text>`;
    const list = `<ul class="sr">${rq.map((r) => `<li>${esc(r.ko)}: ${STATE[r.state].ko}${r.ev.length ? ', 근거 ' + r.ev.map((id) => esc(LAB.ev(id).title)).join(', ') : ', 연결된 기록 없음'}</li>`).join('')}</ul>`;
    return `<figure class="viz" style="margin:0"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="내 기록과 공고 요건의 연결 ${job.title}">${colTitle}${edges.join('')}${evNodes}${rqNodes}</svg>${list}<figcaption class="legend">${['confirmed', 'hypothesis', 'unknown', 'gap'].map((s) => `<span class="on-green">${dot(s)}${STATE[s].ko}</span>`).join('')}</figcaption></figure>`;
  }
  function wireViz() {
    const v = document.querySelector('.viz'); if (!v) return;
    const hot = (match) => { v.classList.toggle('has-focus', !!match); v.querySelectorAll('.edge').forEach((p) => p.classList.toggle('hot', !!match && (p.dataset.e === match.e || p.dataset.r === match.r))); };
    v.querySelectorAll('g[tabindex]').forEach((g) => {
      const m = { e: g.dataset.e, r: g.dataset.r };
      ['mouseenter', 'focus'].forEach((ev) => g.addEventListener(ev, () => hot(m)));
      ['mouseleave', 'blur'].forEach((ev) => g.addEventListener(ev, () => hot(null)));
      const go = () => { const job = LAB.jobs[0]; const r = m.r || (job.reqs.find((x) => x.ev.includes(m.e)) || job.reqs[0]).id; location.hash = `#/explore/${job.id}/${r}`; };
      g.addEventListener('click', go); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }

  /* ---------- TODAY ---------- */
  function today() {
    const d = LAB.derive(fixture);
    if (d.empty) {
      return shell('today', `<div class="today"><aside class="rail" aria-hidden="true"><div class="num">10</div><div class="md">12월 · 목요일</div></aside><div>
        <section class="hero empty-hero" aria-labelledby="h"><div><span class="mono eyebrow">첫 번째 뿌리</span>
        <h1 id="h">아직 아무것도 기록하지 않았어요. 경험 <em>한 가지</em>가 모든 연결의 시작입니다.</h1>
        <a class="cta" href="#/story">첫 경험 기록하기 ${ARROW}</a><p class="why">질문 세 개에 답하면 근거 초안이 생기고, 내가 확정한 것만 기록으로 남습니다.</p></div>
        <ol class="sprout" aria-label="앞으로의 길"><li>경험을 기록하고 확정합니다</li><li>관심 있는 공고 원문을 붙여넣습니다</li><li>공고 요건과 내 근거를 나란히 봅니다</li></ol>
        <p class="limit">점수나 채용 가능성을 계산하지 않습니다. 기록이 쌓이면 이 자리에 실제 기록에서 나온 요약만 나타납니다.</p></section></div></div>`);
    }
    const c = d.counts, first = d.top.reqs.find((r) => r.state === 'hypothesis') || d.top.reqs.find((r) => r.state === 'unknown');
    const head = d.bestEv ? `<em>「${esc(d.bestEv.title)}」</em> 기록이 이 공고 요건 ${c.total}개 중 ${d.bestEvSupports}개를 뒷받침합니다.` : `이 공고의 요건 ${c.total}개 중 아직 확인된 것은 ${c.confirmed}개입니다.`;
    const cta = first && first.state === 'hypothesis' ? [`근거 확인하기`, `#/explore/${d.top.id}/${first.id}`, `다음 한 걸음: 「${esc(d.nextEv ? d.nextEv.title : '')}」로 ‘${esc(first.ko)}’를 직접 확인하면 가설 1개가 확인됨이 됩니다.`] : first ? [`경험 한 가지 기록하기`, '#/story', `‘${esc(first.ko)}’를 뒷받침하는 기록이 아직 없습니다.`] : ['공고 살펴보기', `#/explore/${d.top.id}`, '모든 요건에 근거가 연결되어 있습니다.'];
    const mobile = matchMedia('(max-width:760px)').matches;
    const rows = d.jobs.map((j) => `<a class="row" href="#/explore/${j.id}"><span><span class="rt">${esc(j.title)}</span><br><span class="rs">${esc(j.org)} · ${esc(j.place)} · 가상 공고</span></span><span>${j.status === 'applied' ? '<span class="rs">지원함</span><br>' : ''}${chips(j)}</span></a>`).join('');
    const acts = d.actions.map((a) => `<a class="row" href="#/explore/${a.job}"><span><span class="rt">${esc(a.title)}</span><br><span class="rs">${esc(LAB.job(a.job).org)}</span></span><span class="due">${a.kind} ${esc(a.due)}</span></a>`).join('') +
      d.learning.map((l) => { const dn = l.steps.filter((s) => s.done).length; return `<a class="row" href="#/explore/${l.for.job}/${l.for.req}"><span><span class="rt">${esc(l.title)}</span><br><span class="rs">요건 ‘${esc(LAB.job(l.for.job).reqs.find((r) => r.id === l.for.req).ko)}’을 위한 학습</span></span><span class="rs"><span class="steps" aria-hidden="true">${l.steps.map((s) => `<b class="${s.done ? 'd' : ''}"></b>`).join('')}</span>${dn}/${l.steps.length}</span></a>`; }).join('');
    return shell('today', `<div class="today"><aside class="rail"><div class="num" aria-hidden="true">10</div><div class="md">12월 · 목요일</div><ol aria-label="오늘 화면 바로가기"><li><a href="#/today" data-scroll="h">요약</a></li><li><a href="#/today" data-scroll="jobs">열린 공고 <span>${d.jobs.length}</span></a></li><li><a href="#/today" data-scroll="next">이어서 할 일 <span>${d.actions.length + d.learning.length}</span></a></li></ol></aside><div>
      <section class="hero" aria-labelledby="h"><div><span class="mono eyebrow">근거에서 기회로<span class="long"> · ${esc(d.top.title.replace(' (m/w/d)', ''))}</span></span>
      <h1 id="h">${head}</h1><a class="cta" href="${cta[1]}">${cta[0]} ${ARROW}</a><p class="why">${cta[2]}</p></div>${viz(d, mobile)}
      <p class="limit">${mobile ? '점수나 채용 가능성이 아닙니다. 상태는 원문에서 확인하세요.' : '내가 확정한 기록과 붙여넣은 공고 원문만 비교합니다. 점수·채용 가능성이 아니며, 채용 상태는 원문에서 직접 확인하세요.'}</p></section>
      <div class="lower"><section class="sec" id="jobs" aria-labelledby="jh"><h2 id="jh">열린 공고 <small>${d.jobs.length}건 · 가상 예시</small></h2>${rows}</section>
      <section class="sec" id="next" aria-labelledby="nh"><h2 id="nh">이어서 할 일 <small>학습 ${d.learnDone}/${d.learnAll} 단계 기록</small></h2>${acts}</section></div></div></div>`);
  }

  /* ---------- EXPLORE ---------- */
  function explore(a, b) {
    const jobsShown = LAB.jobs.filter((j) => jobFilter === 'all' || j.status === jobFilter);
    const sel = a && LAB.job(a), job = sel || LAB.jobs[0];
    const req = job.reqs.find((r) => r.id === b) || job.reqs.find((r) => r.state === 'hypothesis') || job.reqs[0];
    const empty = fixture === 'empty';
    if (empty) return shell('explore', `<div class="explore" style="grid-template-columns:1fr;max-width:720px"><div><span class="mono">탐색</span><h1 class="head-big">붙여넣은 공고가 아직 없어요</h1><p class="meta" style="font-size:17px">관심 있는 공고의 원문(독일어 또는 영어)을 붙여넣으면 요건을 나누고, 내 기록과 나란히 보여 줍니다.</p><p style="margin-top:20px"><a class="cta" style="background:var(--green);color:var(--cream)" href="#/story">먼저 경험 기록하기 ${ARROW}</a></p></div></div>`);
    const list = jobsShown.map((j) => `<li><a href="#/explore/${j.id}" ${j.id === job.id ? 'aria-current="true"' : ''}><span class="rt">${esc(j.title)}</span><span class="rs">${esc(j.org)} · ${esc(j.place)}</span><span style="display:flex;justify-content:space-between;align-items:center">${chips(j)}<span class="rs">${j.status === 'applied' ? '지원함' : '저장함'}</span></span></a></li>`).join('');
    const reqs = job.reqs.map((r) => `<button class="req" data-req="${r.id}" aria-expanded="${r.id === req.id}" aria-controls="note"><span>${st(r.state)}</span><span class="de" lang="de">${esc(r.de)}</span><span class="ko">${esc(r.ko)}</span></button>`).join('');
    const evs = req.ev.map((id) => LAB.ev(id));
    const confirmable = req.state === 'hypothesis';
    const note = evs.length ? `<div class="note" id="note" aria-live="polite"><span class="mono" style="color:var(--leaf)">근거 노트</span><h3>${esc(req.ko)}</h3><p>${st(req.state)}</p>${evs.map((e) => `<blockquote><strong>${esc(e.title)}</strong> · ${esc(e.period)}<br>${esc(e.excerpt)}<div class="src">${esc(e.kind)} · ${e.confirmed ? '내가 확정함' : '아직 확정하지 않음'}</div></blockquote>`).join('')}
      <p class="src" style="margin-top:12px">${STATE[req.state].hint}.</p>${confirmable ? `<p style="margin-top:16px"><button class="cta" id="confirm" style="color:var(--green)">이 기록을 내 근거로 확정 ${ARROW}</button></p>` : ''}${req.state === 'gap' ? `<p style="margin-top:12px;font-size:14px">요건은 C1, 기록은 B2입니다. 숨기지 않고 격차로 보여 줍니다.</p>` : ''}${lastConfirmed === req.id ? `<p style="margin-top:12px;font-size:14px"><button class="btn" style="color:var(--cream);border-color:var(--cream)" id="undo">확정 되돌리기</button> · 오늘 화면의 요약이 바뀌었습니다.</p>` : ''}</div>`
      : `<div class="note plain" id="note" aria-live="polite"><span class="mono">근거 노트</span><h3>${esc(req.ko)}</h3><p>${st('unknown')}</p><p class="src" style="margin:10px 0 16px">연결된 기록이 없습니다. 추측으로 채우지 않습니다.</p><a class="btn solid" style="display:inline-flex;align-items:center;text-decoration:none" href="#/story">경험 기록하기</a></div>`;
    return shell('explore', `<div class="explore ${sel ? 'detailmode' : 'listmode'}"><section class="list" aria-labelledby="lh"><span class="mono">탐색</span><h1 class="head-big" id="lh">저장한 공고</h1>
      <div class="seg" role="group" aria-label="공고 필터">${[['all', '전체'], ['saved', '저장함'], ['applied', '지원함']].map(([k, ko]) => `<button data-f="${k}" aria-pressed="${jobFilter === k}">${ko}</button>`).join('')}</div><ul class="jl">${list}</ul></section>
      <section class="detail" aria-labelledby="dt"><a class="back" href="#/explore">← 공고 목록</a><span class="mono">공고 상세 · 가상 예시</span><h2 class="jt" id="dt" lang="de">${esc(job.title)}</h2><p class="meta">${esc(job.org)} · ${esc(job.place)} · ${esc(job.collected)}${job.deadline ? ' · 기한 ' + esc(job.deadline) : ''}</p>
      <div class="cols"><div role="group" aria-label="요건 목록">${reqs}<details class="disc"><summary>원문 보기 (독일어)</summary><blockquote lang="de">${job.reqs.map((r) => esc(r.de)).join('.<br>')}.</blockquote><p class="src meta" style="margin-top:8px">붙여넣은 텍스트에서 요건만 발췌했습니다. 채용 상태는 원문 페이지에서 확인하세요.</p></details></div>${note}</div></section></div>`);
  }
  function wireExplore(a) {
    document.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { jobFilter = b.dataset.f; render(); }));
    document.querySelectorAll('[data-req]').forEach((b) => b.addEventListener('click', () => { const j = a || LAB.jobs[0].id; location.hash = `#/explore/${j}/${b.dataset.req}`; }));
    const c = document.getElementById('confirm');
    if (c) c.addEventListener('click', () => { const job = LAB.job(a || LAB.jobs[0].id); const req = job.reqs.find((r) => r.id === location.hash.split('/')[3]) || job.reqs.find((r) => r.state === 'hypothesis'); setConfirm(req, true); lastConfirmed = req.id; render(); });
    const u = document.getElementById('undo');
    if (u) u.addEventListener('click', () => { const job = LAB.job(a || LAB.jobs[0].id); const req = job.reqs.find((r) => r.id === lastConfirmed); setConfirm(req, false); lastConfirmed = null; render(); });
  }
  function setConfirm(req, on) { // user confirmation changes records in memory only (mock)
    const id = req.ev[0]; LAB.ev(id).confirmed = on;
    LAB.jobs.forEach((j) => j.reqs.forEach((r) => { if (r.ev.includes(id) && (on ? r.state === 'hypothesis' : r.state === 'confirmed' && r.skill === req.skill)) r.state = on ? 'confirmed' : 'hypothesis'; }));
  }

  /* ---------- STUDIO ---------- */
  function studio() {
    if (fixture === 'empty') return shell('studio', `<div class="story" style="grid-template-columns:1fr;max-width:720px"><div><span class="mono">지원</span><h1 class="head-big">쓸 근거가 아직 없어요</h1><p class="meta" style="font-size:17px">서류 문장은 확정한 기록에서만 만들어집니다. 먼저 경험을 기록하세요.</p><p style="margin-top:20px"><a class="cta" style="background:var(--green);color:var(--cream)" href="#/story">경험 기록하기 ${ARROW}</a></p></div></div>`);
    const edit = PARAS.map((p, i) => { const unsupported = p.ev && !p.ev.length; return `<div class="pgraph ${unsupported ? 'bad' : ''}"><label for="${p.id}"><span>${p.label}</span><span>${p.ev === null ? '서식 문장 · 근거 불필요' : ''}</span></label><textarea id="${p.id}" lang="de" data-i="${i}">${esc(p.text)}</textarea>
      <div class="prov">${p.ev && p.ev.length ? `<details><summary>${dot('confirmed')} 근거 ${p.ev.map((id) => esc(LAB.ev(id).title)).join(', ')}</summary><blockquote style="margin:6px 0;border-left:2px solid var(--line);padding-left:10px;color:var(--ink-2);font-size:14px">${p.ev.map((id) => esc(LAB.ev(id).excerpt)).join('<br>')}</blockquote></details>` : ''}${unsupported ? `<span class="warn">◆ 연결된 근거 없음 — 이 문장은 사실로 쓸 수 없습니다.</span><button class="btn" data-fix="${i}">근거에 맞게 고치기</button>` : ''}</div></div>`; }).join('');
    const seg = `<div class="seg segm" role="group" aria-label="보기 전환"><button data-v="edit" aria-pressed="${studioView === 'edit'}">편집</button><button data-v="prev" aria-pressed="${studioView === 'prev'}">A4 미리보기</button></div>`;
    return shell('studio', `<div class="studio ${studioView === 'edit' ? 'showedit' : 'showprev'}"><section class="edit" aria-labelledby="sh"><span class="mono">지원 · 서류 스튜디오 · 가상 공고</span><h1 class="head-big" id="sh">커버레터</h1><p class="meta" style="margin:-8px 0 8px"><span lang="de">Projektkoordinator Digitalisierung (m/w/d)</span> · Beispiel Gesundheit GmbH</p>${seg}${edit}
      <p class="meta" style="margin-top:12px">앱은 대신 제출하지 않습니다. 이름·주소처럼 모르는 값은 자리표시자로 남깁니다.</p></section>
      <section class="a4wrap" aria-label="A4 미리보기"><article class="a4" id="a4" lang="de" aria-label="독일어 커버레터 미리보기">${a4()}</article></section></div>`);
  }
  function a4() {
    return `<div class="addr"><div><span class="ph">[Name ergänzen]</span><br><span class="ph">[Adresse ergänzen]</span></div><div>Beispiel Gesundheit GmbH<br>Personalabteilung<br>Berlin</div></div><div style="text-align:right">Berlin, 10. Dezember 2026</div><h4>Bewerbung als Projektkoordinator Digitalisierung (m/w/d)</h4><p>Sehr geehrte Damen und Herren,</p>${PARAS.map((p) => `<p>${p.id === 'p1' ? '' : ''}${esc(p.text)}</p>`).join('')}<p>Mit freundlichen Grüßen</p><p><span class="ph">[Name ergänzen]</span></p>`;
  }
  function wireStudio() {
    document.querySelectorAll('.pgraph textarea').forEach((t) => t.addEventListener('input', () => { PARAS[t.dataset.i].text = t.value; document.getElementById('a4').innerHTML = a4(); }));
    document.querySelectorAll('[data-fix]').forEach((b) => b.addEventListener('click', () => { const p = PARAS[b.dataset.fix]; p.text = 'Mit Scrum möchte ich mich in den nächsten Wochen anhand des offiziellen Scrum Guides vertraut machen.'; p.ev = ['l2']; LAB.evidence.some((e) => e.id === 'l2') || LAB.evidence.push({ id: 'l2', title: '학습 계획: Scrum 가이드 읽기', period: '12월', kind: '학습 기록', confirmed: true, excerpt: '아직 읽지 않았음. 읽을 계획만 기록되어 있다.' }); render(); }));
    document.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { studioView = b.dataset.v; render(); }));
  }

  /* ---------- STORY ---------- */
  function story() {
    const n = LAB.story.length;
    const dots = Array.from({ length: n + 1 }, (_, i) => `<b class="${i <= storyStep ? 'd' : ''}"></b>${i < n ? `<i class="${i < storyStep ? 'd' : ''}"></i>` : ''}`).join('');
    let main;
    if (storyStep < n) {
      const q = LAB.story[storyStep];
      main = `<span class="mono">질문 ${storyStep + 1} / ${n}</span><h1 class="q" id="qh">${esc(q.q)}</h1><p class="meta">${esc(q.hint)}</p><label class="sr" for="ans">답변</label><textarea id="ans" placeholder="여기에 적어 주세요">${esc(draftsAnswers[storyStep])}</textarea>
        <div class="actions">${storyStep ? `<button class="btn" id="prev">이전</button>` : ''}<button class="btn solid" id="next">${storyStep === n - 1 ? '초안 만들기' : '다음 질문'}</button></div>`;
    } else {
      main = `<span class="mono">검토</span><h1 class="q" id="qh">내가 말한 대로인지 확인해 주세요</h1><p class="meta">이 목업은 입력을 그대로 보여 줍니다. 확정하기 전에는 기록으로 쓰이지 않습니다.</p><div style="margin-top:16px">${draftsAnswers.map((t, i) => `<div class="draft ${storyDrafts[i] ? 'ok' : ''}"><span class="st">${dot(storyDrafts[i] ? 'confirmed' : 'hypothesis')}${storyDrafts[i] ? '확정됨' : '확정 전 초안'}</span><p>${t.trim() ? esc(t) : '<span class="meta">(답변 없음)</span>'}</p>${t.trim() ? `<button class="btn" data-ok="${i}">${storyDrafts[i] ? '확정 취소' : '내가 직접 한 일로 확정'}</button>` : ''}</div>`).join('')}</div><div class="actions"><button class="btn" id="prev">이전</button><button class="btn" id="restart">처음부터</button></div>`;
    }
    return shell('story', `<div class="story"><section aria-labelledby="qh"><div class="pathbar" aria-hidden="true">${dots}</div>${main}</section><aside style="align-self:start"><div class="note plain"><span class="mono">왜 이렇게 묻나요</span><h3>근거는 내가 한 일과 결과로 나뉩니다</h3><p class="meta">한 질문에 한 가지만 답하면 됩니다. 건너뛰어도 되고, 모르는 것은 모른다고 적어도 됩니다.</p></div></aside></div>`);
  }
  function wireStory() {
    const ans = document.getElementById('ans');
    const save = () => { if (ans) draftsAnswers[storyStep] = ans.value; };
    document.getElementById('next')?.addEventListener('click', () => { save(); storyStep++; render(); });
    document.getElementById('prev')?.addEventListener('click', () => { save(); storyStep--; render(); });
    document.getElementById('restart')?.addEventListener('click', () => { storyStep = 0; render(); });
    document.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => { storyDrafts[b.dataset.ok] = !storyDrafts[b.dataset.ok]; render(); }));
  }

  /* ---------- render ---------- */
  function render() {
    const r = route(), scrollY = window.scrollY, focusId = document.activeElement && document.activeElement.id;
    app.innerHTML = r.page === 'today' ? today() : r.page === 'explore' ? explore(r.a, r.b) : r.page === 'studio' ? studio() : story();
    if (r.page === 'today') { wireViz(); document.querySelectorAll('[data-scroll]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); document.getElementById(a.dataset.scroll).scrollIntoView({ behavior: LAB.reducedMotion() ? 'auto' : 'smooth' }); })); }
    if (r.page === 'explore') wireExplore(r.a);
    if (r.page === 'studio') wireStudio();
    if (r.page === 'story') wireStory();
    document.title = `REROOT 디자인 랩 · 1 발견 캔버스 · ${NAV.find((n) => n[0] === r.page)[1]}`;
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    window.scrollTo(0, scrollY);
  }
  let lastKey = '';
  addEventListener('hashchange', () => { const k = location.hash.split('/')[1]; if (k !== lastKey) window.scrollTo(0, 0); lastKey = k; render(); });
  let w = innerWidth < 760; addEventListener('resize', () => { const n = innerWidth < 760; if (n !== w) { w = n; render(); } });
  mountLabBar(0); render();
})();
