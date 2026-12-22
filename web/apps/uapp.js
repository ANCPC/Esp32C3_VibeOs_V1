/* Continuum OS app: runner for apps you write (sandboxed iframe + permission bridge) */
(function () {
  const PERM = { status: 'read the live temperature, audio and LED status', led: 'change LED mode, colour and brightness', fs: 'read & write files in its own data folder',
    'fs.all': '⚠ read, write and delete ANY file on the ESP32', gpio: '⚠ read and drive GPIO pins', term: '⚠ run any terminal command' };
  async function bridge(ent, op, a) {
    const man = ent.man, w = ent.w, has = p => ent.perms.includes(p);
    const need = p => { if (!has(p)) throw new Error('permission "' + p + '" not granted — add it to "perms" in app.json'); };
    const fp = p => { p = String(p || ''); if (has('fs.all')) return p[0] === '/' ? p : '/' + p; if (!has('fs')) throw new Error('permission "fs" not granted'); if (p.includes('..')) throw new Error('bad path'); return '/Apps/' + man.dir + '/data/' + p.replace(/^\/+/, ''); };
    switch (op) {
      case 'hello': return { name: man.name, dir: man.dir, perms: ent.perms };
      case 'toast': toast(String(a.msg || ''), a.kind || ''); return 1;
      case 'title': w.setTitle(String(a.t || man.name)); return 1;
      case 'close': closeWin(w); return 1;
      case 'resize': { const s = w.el.style; s.width = Math.max(280, +a.w || 640) + 'px'; s.height = Math.max(160, +a.h || 440) + 'px'; return 1; }
      case 'status': need('status'); return S;
      case 'subscribe': need('status'); ent.sub = true; return S || null;
      case 'fs.read': { const r = await fetch(rd(fp(a.p))); if (!r.ok) throw new Error('file not found'); return await r.text(); }
      case 'fs.write': await api('/api/save', { p: fp(a.p) }, { body: String(a.t == null ? '' : a.t) }); return 1;
      case 'fs.list': try { return (await G('/api/ls', { p: fp(a.p || '') })).items; } catch (e) { return []; }
      case 'fs.mkdir': await P('/api/fs', { a: 'mkdir', p: fp(a.p) }); return 1;
      case 'fs.rm': await P('/api/fs', { a: 'rm', p: fp(a.p) }); return 1;
      case 'led': { need('led'); const o = {}; ['ov', 'mode', 'r', 'g', 'b', 'br'].forEach(k => { if (a[k] != null) o[k] = a[k]; }); await P('/api/led', o); return 1; }
      case 'gpio.read': { need('gpio'); const r = await G('/api/pins'); const p = r.find(x => x.n === +a.n); return p ? p.v : null; }
      case 'gpio.mode': need('gpio'); await P('/api/pins', { n: a.n, m: a.m, v: 0 }); return 1;
      case 'gpio.write': need('gpio'); await P('/api/pins', { n: a.n, m: 2, v: a.v ? 1 : 0 }); return 1;
      case 'term': need('term'); return (await P('/api/term', { cmd: String(a.c || ''), cwd: '/' })).out;
    }
    throw new Error('unknown call: ' + op);
  }
  if (!window.__UAPPS) {
    window.__UAPPS = new Map();
    addEventListener('message', async e => {
      const m = e.data; if (!m || !m.__os || !m.op) return;
      const ent = window.__UAPPS.get(e.source); if (!ent) return;
      const reply = o => { try { e.source.postMessage(Object.assign({ __os: 1, id: m.id }, o), '*'); } catch (x) {} };
      try { reply({ res: await bridge(ent, m.op, m.a || {}) }); } catch (x) { reply({ err: x.message || String(x) }); }
    });
  }
  async function launch(man) {
    let tok; try { tok = (await P('/api/apptoken', { app: man.dir })).t; } catch (e) { toast(e.message, 'err'); return; }
    const w = openWin({ app: 'uapp:' + man.dir, title: man.name, icon: man.icon, w: man.w, h: man.h });
    const fr = h('iframe', { src: '/a/' + tok + '/' + man.dir + '/' + man.entry, sandbox: 'allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock', allow: 'fullscreen', style: 'flex:1;border:0;width:100%;background:#fff' });
    const tool = h('div', { class: 'tool', style: 'padding:3px 6px' }, h('button', { title: 'Reload app', onclick: async () => { try { const t = (await P('/api/apptoken', { app: man.dir })).t; fr.src = '/a/' + t + '/' + man.dir + '/' + man.entry; } catch (e) { toast(e.message, 'err'); } } }, '⟳'),
      h('button', { title: 'Open the app folder', onclick: () => openFiles('/Apps/' + man.dir) }, '📁'), h('button', { title: 'Edit index file', onclick: () => openNotepad('/Apps/' + man.dir + '/' + man.entry) }, '✎'),
      h('span', { class: 'dim' }, 'sandboxed · ' + ((man.perms || []).join(', ') || 'no permissions')));
    w.body.append(tool, fr);
    const ent = { man, w, fr, sub: false, perms: man.perms || [] };
    window.__UAPPS.set(fr.contentWindow, ent);
    const sub = s => { if (ent.sub) try { fr.contentWindow.postMessage({ __os: 1, ev: 'status', data: s }, '*'); } catch (e) {} };
    SUBS.add(sub);
    w.onclose = () => { SUBS.delete(sub); window.__UAPPS.delete(fr.contentWindow); };
    return w;
  }
  IMPL.uapp = function (man) {
    const ex = WINS.find(x => x.app === 'uapp:' + man.dir); if (ex) { minWin(ex, false); focusWin(ex); return ex; }
    const granted = (D.perms && D.perms[man.dir]) || [], need = (man.perms || []).filter(p => !granted.includes(p));
    if (!need.length) return launch(man);
    modal('Allow “' + man.name + '” to…', h('div', { style: 'display:flex;flex-direction:column;gap:6px;max-width:380px' }, ...need.map(p => h('div', {}, '• ' + (PERM[p] || p))), h('div', { class: 'dim' }, 'The app runs in a sandbox and can only do what you allow here.')),
      [{ t: 'Cancel', v: false }, { t: 'Allow & run', c: 'pri', v: true }]).then(ok => { if (ok) { D.perms = D.perms || {}; D.perms[man.dir] = [...(man.perms || [])]; saveDesk(); launch(man); } });
  };
})();
