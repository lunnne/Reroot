/* Direction 2 · Career studio — interactive synthetic mock. Routes: #/today  #/explore[/job[/req]] */
(function () {
  const { esc, STATE } = LAB;
  const app = document.getElementById('app');
  const fixture = LAB.fixtureFromUrl();
  const NAV = [['today', '오늘', 'M4 12l8-7 8 7v8H4z'], ['story', '나의 경험', 'M5 4h14v16H5z'], ['explore', '탐색', 'M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4-4'], ['grow', '성장', 'M4 18l5-6 4 3 7-9'], ['apply', '지원', 'M6 3h9l4 4v14H6z']];
  const ICON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const g = (s) => `<span class="g ${s}" aria-hidden="true"></span>`;
  const sl = (s) => `<span class="sl">${g(s)}${STATE[s].ko}</span>`;
  const BRAND = `<a class="brand" href="#/today"><i><svg viewBox="0 0 14 14"><circle cx="3" cy="11" r="2" fill="#fff"/><circle cx="11" cy="3" r="2" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M4.5 9.5l5-5" stroke="#fff" stroke-width="1.5"/></svg></i>Reroot</a>`;
  const live = ['today', 'explore'];
  let jobFilter = 'all', tab = 'req', drawerOpen = false;
  const route = () => { const [, p = 'today', a, b] = location.hash.split('/'); return { page: live.includes(p) ? p : 'today', a, b }; };
  function c4(job) { const c = { confirmed: 0, hypothesis: 0, unknown: 0, gap: 0 }; job.reqs.forEach((r) => c[r.state]++); return c; }
  const gs = (job) => { const c = c4(job); return `<span class="gs" aria-label="확인됨 ${c.confirmed}, 가설 ${c.hypothesis}, 모름 ${c.unknown}, 격차 ${c.gap}">${['confirmed', 'hypothesis', 'unknown', 'gap'].map((s) => `<span>${g(s)}${c[s]}</span>`).join('')}</span>`; };

  function shell(page, inner, bare) {
    const side = NAV.map(([k, ko, d]) => live.includes(k) || k === 'story' && false ? `<a href="#/${k}" ${page === k ? 'aria-current="page"' : ''}>${ICON(d)}${ko}${k === 'explore' && fixture !== 'empty' ? `<span class="n">${LAB.jobs.length}</span>` : ''}</a>` : `<span class="off" aria-disabled="true" title="이 랩의 범위 밖">${ICON(d)}${ko}</span>`).join('');
    const tabs = NAV.map(([k, ko, d]) => live.includes(k) ? `<a href="#/${k}" ${page === k ? 'aria-current="page"' : ''}>${ICON(d)}${ko}</a>` : `<span aria-disabled="true">${ICON(d)}${ko}</span>`).join('');
    return `<div class="app"><aside class="side">${BRAND}<nav aria-label="주요 메뉴">${side}</nav><div class="foot">기록에서 나온 정보만 보여 줍니다. 점수와 채용 가능성은 계산하지 않습니다.</div></aside><div class="main"><div class="mtop">${BRAND}<span class="mono" style="color:#aeb4c4">12/10</span></div>${inner}</div></div><nav class="tabbar" aria-label="주요 메뉴">${tabs}</nav>`;
  }

  function today() {
    const d = LAB.derive(fixture);
    if (d.empty) return shell('today', `<main id="main" class="page" tabindex="-1"><div class="crumb"><span class="mono">오늘 · 12월 10일 목</span></div><h1 class="big">기록이 비어 있습니다. <u>첫 경험</u>부터.</h1>
      <div class="grid" style="grid-template-columns:minmax(0,720px)"><div class="next"><span class="idx">01</span><div><h2>경험 한 가지를 기록하기</h2><p>질문 세 개, 약 5분. 확정한 것만 근거가 됩니다.</p></div><a class="btn pri" href="#/today" aria-disabled="true" style="display:none">기록</a></div>
      <p class="limit">경험 기록 화면은 방향 1에서 시연합니다. 이 방향의 비어 있는 상태는 위의 한 가지 작업만 남깁니다. 공고와 근거가 쌓이면 이 자리에 표와 요약이 나타납니다.</p></div></main>`);
    const c = d.counts, hyp = d.top.reqs.find((r) => r.state === 'hypothesis');
    const rows = d.jobs.map((j) => { const x = c4(j); const z = (n) => (n ? '' : ' z'); return `<tr><td><a href="#/explore/${j.id}">${esc(j.title)}</a><span class="sub">${esc(j.org)} · ${esc(j.place)}</span></td><td class="num${z(x.confirmed)}">${x.confirmed}</td><td class="num${z(x.hypothesis)}">${x.hypothesis}</td><td class="num${z(x.unknown)} hide-m">${x.unknown}</td><td class="num${z(x.gap)} hide-m">${x.gap}</td><td class="hide-m">${j.status === 'applied' ? '지원함 · 기한 ' + esc(j.deadline) : '저장함'}</td></tr>`; }).join('');
    const learn = d.learning.map((l, li) => { const dn = l.steps.filter((s) => s.done).length; return `<li><span class="t">${esc(l.title)}</span><span class="s">‘${esc(LAB.job(l.for.job).reqs.find((r) => r.id === l.for.req).ko)}’ 요건용 · <span data-prog="${li}">${dn}/${l.steps.length}</span></span><div class="bar" aria-hidden="true"><b data-bar="${li}" style="width:${dn / l.steps.length * 100}%"></b></div>${l.steps.map((s, si) => `<label class="chk"><input type="checkbox" data-l="${li}" data-s="${si}" ${s.done ? 'checked' : ''}>${esc(s.t)}</label>`).join('')}</li>`; }).join('');
    const acts = d.actions.map((a) => `<li><span class="due">${a.kind} ${esc(a.due)}</span><a class="t" href="#/explore/${a.job}" style="text-decoration:none">${esc(a.title)}</a><span class="s">${esc(LAB.job(a.job).org)}</span></li>`).join('');
    return shell('today', `<main id="main" class="page" tabindex="-1"><div class="crumb"><span class="mono">오늘 · 12월 10일 목</span></div>
      <h1 class="big">요건 ${c.total}개 중 <u>${c.confirmed}개</u>가 확인됐습니다. 다음은 가설 ${c.hypothesis}개.</h1>
      <div class="grid"><div><div class="next"><span class="idx" aria-hidden="true">01</span><div><h2>${hyp ? `‘${esc(hyp.ko)}’ 근거 확인하기` : '경험 한 가지 기록하기'}</h2><p>${hyp ? `「${esc(d.nextEv.title)}」 기록이 연결돼 있지만 아직 내가 확정하지 않았습니다.` : '연결할 기록이 없습니다.'}</p></div><a class="btn pri" href="#/explore/${d.top.id}/${hyp ? hyp.id : ''}">근거 열기</a></div>
      <table class="tbl" aria-label="열린 공고와 요건 상태"><caption class="sec-h"><span>열린 공고 ${d.jobs.length}건 · 가상 예시</span></caption><thead><tr><th scope="col">공고</th><th scope="col" class="num" title="확인됨">${g('confirmed')} 확인</th><th scope="col" class="num" title="가설">${g('hypothesis')} 가설</th><th scope="col" class="num hide-m" title="모름">${g('unknown')} 모름</th><th scope="col" class="num hide-m" title="격차">${g('gap')} 격차</th><th scope="col" class="hide-m">상태</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="limit">확정한 기록과 붙여넣은 공고 원문만 비교합니다. 숫자는 요건 개수이며 점수나 채용 가능성이 아닙니다.</p></div>
      <div class="side2"><h2>일정</h2><ul class="tl">${acts}</ul><h2>학습 <span>${d.learnDone}/${d.learnAll} 단계</span></h2><ul class="tl">${learn}</ul></div></div></main>`);
  }
  function wireToday() {
    document.querySelectorAll('input[data-l]').forEach((i) => i.addEventListener('change', () => {
      const l = LAB.learning[i.dataset.l]; l.steps[i.dataset.s].done = i.checked; const dn = l.steps.filter((s) => s.done).length;
      document.querySelector(`[data-prog="${i.dataset.l}"]`).textContent = `${dn}/${l.steps.length}`; document.querySelector(`[data-bar="${i.dataset.l}"]`).style.width = dn / l.steps.length * 100 + '%';
    }));
  }

  function explore(a, b) {
    if (fixture === 'empty') return shell('explore', `<main id="main" class="page" tabindex="-1"><span class="mono">탐색</span><h1 class="big" style="margin-top:14px">붙여넣은 공고가 없습니다.</h1><p class="meta" style="margin-top:16px;max-width:60ch;font-size:16px">공고 원문(독일어 또는 영어)을 붙여넣으면 요건을 나누어 근거와 나란히 놓습니다. 기록이 먼저 있어야 비교가 의미 있습니다.</p></main>`);
    const list = LAB.jobs.filter((j) => jobFilter === 'all' || j.status === jobFilter);
    const sel = a && LAB.job(a), job = sel || LAB.jobs[0];
    const req = job.reqs.find((r) => r.id === b) || (a ? null : job.reqs.find((r) => r.state === 'hypothesis')) || null;
    const mrows = list.map((j) => `<a class="mrow" href="#/explore/${j.id}" ${j.id === job.id ? 'aria-current="true"' : ''}><b>${esc(j.title)}</b><span class="s">${esc(j.org)} · ${esc(j.place)}</span>${gs(j)}</a>`).join('');
    const rqs = job.reqs.map((r) => `<button class="rq" role="option" data-r="${r.id}" aria-selected="${!!req && r.id === req.id}" tabindex="${req && r.id === req.id || !req && r === job.reqs[0] ? 0 : -1}">${sl(r.state)}<span><span class="de" lang="de">${esc(r.de)}</span><span class="ko">${esc(r.ko)}</span></span><span class="ec">${r.ev.length ? '근거 ' + r.ev.length : '근거 없음'}</span></button>`).join('');
    const orig = `<div class="src-text" lang="de">${job.reqs.map((r) => `<mark data-r="${r.id}" tabindex="0" role="button" aria-label="${esc(r.ko)} 근거 보기">${esc(r.de)}</mark>.`).join(' ')}<p class="meta" style="margin-top:14px" lang="ko">붙여넣은 원문에서 요건 문장만 발췌했습니다. 문장을 누르면 연결된 근거가 열립니다. 채용 상태는 원문 페이지에서 확인하세요.</p></div>`;
    const drawer = req ? (() => { const evs = req.ev.map((id) => LAB.ev(id)); return `<span class="mono">근거 · ${esc(job.title.split(' ')[0])}</span><h3>${esc(req.ko)}</h3>${sl(req.state)}<p class="meta" style="margin-top:6px">${STATE[req.state].hint}.</p>${evs.length ? evs.map((e) => `<div class="ev"><b>${esc(e.title)}</b><span class="s">${esc(e.period)} · ${esc(e.kind)} · ${e.confirmed ? '내가 확정함' : '확정 전'}</span><p>${esc(e.excerpt)}</p></div>`).join('') : '<div class="ev"><b>연결된 기록 없음</b><p>추측으로 채우지 않습니다. 경험을 기록하면 이곳에 나타납니다.</p></div>'}${req.state === 'hypothesis' ? `<button class="btn pri" id="confirm">이 기록을 근거로 확정</button>` : ''}${req.state === 'gap' ? '<p class="meta">요건은 C1, 기록은 B2입니다. 격차로 그대로 표시합니다.</p>' : ''}` })()
      : `<span class="mono">근거</span><h3>요건을 선택하세요</h3><p class="meta">왼쪽 목록에서 요건을 고르면 연결된 기록과 출처가 여기에 열립니다.</p>`;
    return shell('explore', `<main id="main" class="ex ${sel ? 'detailmode' : 'listmode'}" tabindex="-1"><section class="master" aria-labelledby="mh"><h1 id="mh">공고 ${LAB.jobs.length}</h1><div class="mf" role="group" aria-label="공고 필터">${[['all', '전체'], ['saved', '저장'], ['applied', '지원']].map(([k, ko]) => `<button data-f="${k}" aria-pressed="${jobFilter === k}">${ko}</button>`).join('')}</div>${mrows}</section>
      <section class="detail" aria-labelledby="dh"><a class="back" href="#/explore">← 공고 목록</a><span class="mono">가상 공고 · ${esc(job.collected)}</span><h2 id="dh" lang="de">${esc(job.title)}</h2><p class="meta">${esc(job.org)} · ${esc(job.place)}${job.deadline ? ' · 기한 ' + esc(job.deadline) : ''}</p>
      <div class="tabs" role="tablist" aria-label="공고 보기"><button role="tab" data-t="req" aria-selected="${tab === 'req'}">요건 ${job.reqs.length}</button><button role="tab" data-t="src" aria-selected="${tab === 'src'}">원문 발췌</button></div>
      ${tab === 'req' ? `<div role="listbox" aria-label="요건" aria-describedby="hint">${rqs}</div><p class="meta" id="hint" style="margin-top:10px">↑ ↓ 키로 요건을 옮길 수 있습니다.</p>` : orig}</section>
      <aside class="drawer ${drawerOpen ? 'open' : ''}" id="drawer" aria-label="근거 패널" ${drawerOpen ? 'role="dialog" aria-modal="false"' : ''}><button class="btn close" id="close" style="float:right">닫기</button>${drawer}</aside></main><div class="scrim ${drawerOpen ? 'open' : ''}" id="scrim"></div>`);
  }
  function wireExplore(a) {
    const open = (rid) => { drawerOpen = matchMedia('(max-width:1180px)').matches; location.hash = `#/explore/${a || LAB.jobs[0].id}/${rid}`; };
    document.querySelectorAll('[data-f]').forEach((x) => x.addEventListener('click', () => { jobFilter = x.dataset.f; render(); }));
    document.querySelectorAll('[data-t]').forEach((x) => x.addEventListener('click', () => { tab = x.dataset.t; render(); }));
    const opts = [...document.querySelectorAll('.rq')];
    opts.forEach((o, i) => { o.addEventListener('click', () => open(o.dataset.r)); o.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = opts[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) { n.focus(); open(n.dataset.r); } } }); });
    document.querySelectorAll('mark[data-r]').forEach((m) => { const go = () => { tab = 'req'; open(m.dataset.r); }; m.addEventListener('click', go); m.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); });
    const close = () => { drawerOpen = false; render(); };
    document.getElementById('close')?.addEventListener('click', close); document.getElementById('scrim')?.addEventListener('click', close);
    document.getElementById('confirm')?.addEventListener('click', () => { const job = LAB.job(a || LAB.jobs[0].id); const req = job.reqs.find((r) => r.id === location.hash.split('/')[3]) || job.reqs.find((r) => r.state === 'hypothesis'); const id = req.ev[0]; LAB.ev(id).confirmed = true; LAB.jobs.forEach((j) => j.reqs.forEach((r) => { if (r.ev.includes(id) && r.state === 'hypothesis') r.state = 'confirmed'; })); render(); });
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawerOpen) { drawerOpen = false; render(); } });

  function render() {
    const r = route(), y = scrollY;
    const fid = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.r;
    app.innerHTML = r.page === 'today' ? today() : explore(r.a, r.b);
    if (r.page === 'today') wireToday(); else wireExplore(r.a);
    document.title = `REROOT 디자인 랩 · 2 커리어 스튜디오 · ${r.page === 'today' ? '오늘' : '탐색'}`;
    if (fid) document.querySelector(`.rq[data-r="${fid}"]`)?.focus({ preventScroll: true });
    scrollTo(0, y);
  }
  addEventListener('hashchange', () => { if (!location.hash.includes('/explore/')) { drawerOpen = false; scrollTo(0, 0); } render(); });
  mountLabBar(1); render();
})();
