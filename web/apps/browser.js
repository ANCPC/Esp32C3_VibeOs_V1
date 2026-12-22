/* Continuum OS app: Browser. Pages load in YOUR browser (the ESP32 only provides the window),
   so your device needs internet — e.g. via your home Wi-Fi or the ESP32 hotspot with internet sharing on. */
IMPL.browser = function (startUrl) {
  const w = openWin({ app: 'browser', title: 'Browser', icon: '🌐', w: 960, h: 620, single: true });
  D.bm = D.bm || [{ t: 'YouTube', u: 'yt:' }, { t: 'Wikipedia', u: 'https://en.wikipedia.org/' }, { t: 'DuckDuckGo', u: 'https://html.duckduckgo.com/html/' }, { t: 'Hacker News', u: 'https://news.ycombinator.com/' }, { t: 'Internet Archive', u: 'https://archive.org/' }];
  D.yt = D.yt || [];
  const SE = { ddg: ['DuckDuckGo', 'https://html.duckduckgo.com/html/?q='], wiki: ['Wikipedia', 'https://en.wikipedia.org/w/index.php?search='], bing: ['Bing', 'https://www.bing.com/search?q='] };
  const tabs = []; let cur = -1;
  const tabbar = h('div', { class: 'tool', style: 'padding:4px 6px 0;gap:3px;border-bottom:0;flex-wrap:nowrap;overflow-x:auto' });
  const addr = h('input', { type: 'text', class: 'path', placeholder: 'Search, paste a link, or a YouTube URL', spellcheck: 'false' });
  const engine = h('select', { title: 'Search engine' }, ...Object.entries(SE).map(([k, v]) => h('option', { value: k, selected: (D.bse || 'ddg') === k }, v[0])));
  engine.onchange = () => { D.bse = engine.value; saveDesk(); };
  const stack = h('div', { style: 'flex:1;position:relative;background:#fff;min-height:0' });
  const bBack = h('button', { title: 'Back', onclick: () => step(-1) }, '◀'), bFwd = h('button', { title: 'Forward', onclick: () => step(1) }, '▶'),
    bRel = h('button', { title: 'Reload', onclick: () => { const t = tabs[cur]; if (t && t.hist[t.hi] != null) go(t, t.hist[t.hi], false); } }, '⟳'),
    bHome = h('button', { title: 'Home', onclick: () => go(tabs[cur], 'home:') }, '⌂'),
    bStar = h('button', { title: 'Bookmarks', onclick: e => { const r = e.target.getBoundingClientRect(); starMenu(r.left, r.bottom); } }, '★'),
    bOut = h('button', { title: 'Open this page in a real browser tab (for sites that refuse to be embedded)', onclick: () => { const t = tabs[cur]; const u = t && t.real; if (u) open(u, '_blank', 'noopener'); } }, '↗');
  w.body.append(tabbar, h('div', { class: 'tool', style: 'flex-wrap:nowrap' }, bBack, bFwd, bRel, bHome, addr, engine, bStar, bOut), stack,
    h('div', { class: 'status' }, h('span', {}, 'ℹ️ Pages load from the internet through YOUR device. Sites that forbid embedding (Google, Facebook…) stay blank — use ↗. YouTube: paste any video link.')));

  const ytParse = q => {
    const m = q.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/), l = q.match(/[?&]list=([\w-]+)/), b = q.match(/^(?:yt|youtube)\s+([\w-]{11})$/i);
    if (m) return { id: m[1], list: l && l[1] }; if (b) return { id: b[1] }; if (l && /youtube\.com/.test(q)) return { list: l[1] }; return null;
  };
  const ytEmbed = y => y.id ? 'https://www.youtube-nocookie.com/embed/' + y.id + '?autoplay=1&rel=0&playsinline=1' + (y.list ? '&list=' + y.list : '') : 'https://www.youtube-nocookie.com/embed/videoseries?list=' + y.list + '&autoplay=1';
  function resolveQ(q) {
    q = (q || '').trim(); if (!q || q === 'home:') return { kind: 'home', title: 'Home', show: '' };
    if (q === 'yt:' || /^(https?:\/\/)?(www\.|m\.)?youtube\.com\/?$/i.test(q) || /^youtube$/i.test(q)) return { kind: 'ytpanel', title: 'YouTube', show: 'YouTube' };
    const y = ytParse(q); if (y) return { kind: 'frame', url: ytEmbed(y), real: y.id ? 'https://www.youtube.com/watch?v=' + y.id : 'https://www.youtube.com/playlist?list=' + y.list, title: 'YouTube video', show: q, yt: y };
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(q)) return { kind: 'frame', url: q, real: q, title: q.replace(/^https?:\/\//, '').split('/')[0], show: q };
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(q) && !/\s/.test(q)) return { kind: 'frame', url: 'https://' + q, real: 'https://' + q, title: q.split('/')[0], show: 'https://' + q };
    const u = SE[engine.value][1] + encodeURIComponent(q); return { kind: 'frame', url: u, real: u, title: q.slice(0, 22), show: q };
  }
  const frame = url => h('iframe', { src: url, sandbox: 'allow-scripts allow-forms allow-popups allow-same-origin allow-presentation', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true, style: 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff' });
  function homeView(t) {
    const box = h('div', { style: 'position:absolute;inset:0;overflow:auto;background:var(--bg);display:flex;flex-direction:column;align-items:center;padding:34px 20px;gap:22px' });
    const q = h('input', { type: 'text', placeholder: 'Search the web or type an address', style: 'width:min(560px,90%);font-size:17px;padding:11px 16px;border-radius:24px' });
    q.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(t, q.value); };
    box.append(h('div', { style: 'font-size:44px;font-weight:200;letter-spacing:4px' }, '🌐 Browse'), q,
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:12px;justify-content:center;max-width:640px' }, ...D.bm.map(b => h('div', { class: 'stat', style: 'cursor:pointer;min-width:120px;text-align:center', onclick: () => go(t, b.u) }, h('div', { style: 'font-size:26px' }, b.u === 'yt:' ? '▶️' : '🔖'), b.t))),
      h('div', { class: 'dim', style: 'max-width:560px;text-align:center' }, 'Tip: your device needs internet. Connect the ESP32 to your home Wi-Fi, or turn on “Share internet through the hotspot” in Settings → Wi-Fi.'));
    setTimeout(() => q.focus(), 30); return box;
  }
  function ytPanel(t) {
    const q = h('input', { type: 'text', placeholder: 'Paste a YouTube video / playlist link…', style: 'width:min(560px,90%);font-size:16px;padding:10px 14px;border-radius:22px' });
    const play = () => { const y = ytParse(q.value.trim()); if (!y) { toast('Paste a youtube.com or youtu.be link (or: yt VIDEOID)', 'warn'); return; } go(t, q.value.trim()); };
    q.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') play(); };
    const rec = h('div', { style: 'display:flex;flex-direction:column;gap:6px;width:min(560px,90%)' }, ...D.yt.map(r => h('div', { class: 'net', onclick: () => go(t, 'https://www.youtube.com/watch?v=' + r.id) }, '▶️ ', h('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, r.t || r.id), h('span', { class: 'dim' }, r.id))));
    const box = h('div', { style: 'position:absolute;inset:0;overflow:auto;background:var(--bg);display:flex;flex-direction:column;align-items:center;padding:30px 20px;gap:16px' },
      h('div', { style: 'font-size:38px;font-weight:300' }, '▶️ YouTube'), q, h('div', {}, h('button', { class: 'pri', onclick: play }, 'Play'), ' ', h('button', { onclick: () => open('https://www.youtube.com/', '_blank', 'noopener') }, 'Open YouTube ↗')),
      h('div', { class: 'dim', style: 'max-width:520px;text-align:center' }, 'YouTube does not allow its full website inside another page, but any video or playlist link plays here. Use “Open YouTube ↗” to browse and search, then paste the link back here.'),
      D.yt.length ? h('b', {}, 'Recent') : '', rec);
    setTimeout(() => q.focus(), 30); return box;
  }
  async function remember(y) {
    if (!y.id) return; let e = D.yt.find(r => r.id === y.id);
    if (!e) { e = { id: y.id, t: '' }; D.yt.unshift(e); D.yt = D.yt.slice(0, 12); }
    else { D.yt = [e, ...D.yt.filter(r => r !== e)]; }
    saveDesk();
    if (!e.t) try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + y.id)); if (r.ok) { e.t = (await r.json()).title; saveDesk(); } } catch (x) {}
  }
  function go(t, q, push = true) {
    if (!t) return; const r = resolveQ(q);
    if (push) { t.hist = t.hist.slice(0, t.hi + 1); t.hist.push(q); t.hi = t.hist.length - 1; }
    t.title = r.title; t.real = r.real || null;
    t.box.replaceChildren(r.kind === 'home' ? homeView(t) : r.kind === 'ytpanel' ? ytPanel(t) : frame(r.url));
    if (r.yt) remember(r.yt);
    if (t === tabs[cur]) { addr.value = r.show; w.setTitle(r.title + ' — Browser'); }
    drawTabs(); nav();
  }
  const nav = () => { const t = tabs[cur]; bBack.disabled = !t || t.hi <= 0; bFwd.disabled = !t || t.hi >= t.hist.length - 1; bOut.disabled = !t || !t.real; };
  function step(d) { const t = tabs[cur]; if (!t) return; const i = t.hi + d; if (i < 0 || i >= t.hist.length) return; t.hi = i; go(t, t.hist[i], false); }
  function show(i) { cur = i; tabs.forEach((t, k) => { t.box.style.display = k === i ? '' : 'none'; }); const t = tabs[i]; if (t) { const r = resolveQ(t.hist[t.hi]); addr.value = r.show; w.setTitle(t.title + ' — Browser'); } drawTabs(); nav(); }
  function newTab(q) { const t = { title: 'Home', hist: [], hi: -1, box: h('div', { style: 'position:absolute;inset:0' }), real: null }; tabs.push(t); stack.append(t.box); show(tabs.length - 1); go(t, q || 'home:'); }
  function closeTab(i) { const t = tabs[i]; t.box.remove(); tabs.splice(i, 1); if (!tabs.length) { closeWin(w); return; } show(Math.min(cur, tabs.length - 1)); }
  function drawTabs() {
    tabbar.replaceChildren(...tabs.map((t, i) => h('div', { style: `display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px 8px 0 0;cursor:default;max-width:170px;background:${i === cur ? 'var(--bg)' : 'var(--p3)'}`, onclick: () => show(i) },
      h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1' }, t.title), h('span', { style: 'opacity:.6', title: 'Close tab', onclick: e => { e.stopPropagation(); closeTab(i); } }, '✕'))),
      h('button', { style: 'padding:2px 9px', title: 'New tab', onclick: () => newTab() }, '+'));
  }
  function starMenu(x, y) {
    const t = tabs[cur];
    ctx(x, y, [...D.bm.map(b => ({ t: b.t, i: b.u === 'yt:' ? '▶️' : '🔖', fn: () => go(t, b.u) })), '-', { t: 'Bookmark this page', i: '★', dis: !t || !t.hist[t.hi] || t.hist[t.hi] === 'home:', fn: () => { const u = t.hist[t.hi]; D.bm.push({ t: t.title.slice(0, 22), u }); saveDesk(); toast('Bookmarked', 'ok'); } },
      { t: 'Remove bookmark', i: '✖', dis: !D.bm.length, sub: D.bm.map((b, k) => ({ t: b.t, fn: () => { D.bm.splice(k, 1); saveDesk(); } })) }]);
  }
  addr.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(tabs[cur], addr.value); if (e.key === 'Escape') { const t = tabs[cur]; addr.value = resolveQ(t.hist[t.hi]).show; } };
  addr.onfocus = () => addr.select();
  w.reopen = u => { if (u) go(tabs[cur], u); };
  newTab(startUrl || 'home:'); return w;
};
