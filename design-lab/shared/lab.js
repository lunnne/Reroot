/* Mounts the lab bar: label (synthetic), direction switch, fixture switch. */
(function () {
  window.mountLabBar = function (dirIndex) {
    const draw = () => {
      document.querySelector('.labbar')?.remove();
    const dirs = [['../a-canvas/index.html', '1', '발견 캔버스'], ['../b-studio/index.html', '2', '커리어 스튜디오'], ['../c-atlas/index.html', '3', '개인 아틀라스']];
    const fixture = LAB.fixtureFromUrl();
    const q = new URLSearchParams(location.search);
    const other = new URLSearchParams(q); fixture === 'empty' ? other.delete('fixture') : other.set('fixture', 'empty');
    const bar = document.createElement('div');
    bar.className = 'labbar';
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', '디자인 랩 안내');
    const fx = '?' + (q.get('fixture') ? 'fixture=empty' : '');
    bar.innerHTML = '<b>합성 디자인 랩</b><span class="long">가상 인물·가상 공고 · 인터랙티브 목업 · 실제 앱 아님</span><span class="grow"></span>' +
      dirs.map((d, i) => `<a href="${d[0]}${fx}${location.hash}" ${i === dirIndex ? 'aria-current="true"' : ''}>${d[1]}<span class="long"> ${LAB.esc(d[2])}</span></a>`).join('') +
      `<a href="?${other.toString()}${location.hash}">${fixture === 'empty' ? '비어 있음 → 채움' : '채움 → 비어 있음'}</a>`;
    document.body.prepend(bar);
    };
    draw();
    addEventListener('hashchange', draw);
  };
})();
