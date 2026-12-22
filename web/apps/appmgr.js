/* Continuum OS app: App Manager — install / create / remove your own apps */
APPINST = (function () {
  const san = n => String(n).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'app';
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('not a valid .zip file');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [];
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lh = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl; if (name.endsWith('/')) continue;
      const ds = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true), comp = u8.subarray(ds, ds + csz); let data;
      if (meth === 0) data = comp;
      else if (meth === 8) data = new Uint8Array(await new Response(new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else throw new Error('unsupported zip compression');
      out.push({ rel: name, data: new Blob([data]) });
    }
    return out;
  }
  async function readEntry(en, prefix, out) {
    if (en.isFile) await new Promise(res => en.file(f => { out.push({ rel: prefix + en.name, data: f }); res(); }, res));
    else { const r = en.createReader(); let all = []; for (;;) { const b = await new Promise(res => r.readEntries(res, () => res([]))); if (!b.length) break; all.push(...b); } for (const c of all) await readEntry(c, prefix + en.name + '/', out); }
  }
  function metaOf(html, dir) {
    const d = new DOMParser().parseFromString(html, 'text/html'), mt = n => { const e = d.querySelector('meta[name="' + n + '"]'); return e ? e.getAttribute('content') : ''; };
    const sz = (mt('os-size') || '').match(/(\d+)\s*x\s*(\d+)/i);
    return { name: (d.title || dir).slice(0, 40), icon: (mt('os-icon') || '🧩').slice(0, 4), entry: 'index.html', w: sz ? +sz[1] : 640, h: sz ? +sz[2] : 440, perms: (mt('os-perms') || '').split(',').map(x => x.trim()).filter(Boolean), version: mt('os-version') || '1.0' };
  }
  async function installEntries(entries, suggest) {
    let ents = entries.map(e => ({ rel: e.rel.replace(/^\.?\/+/, ''), data: e.data })).filter(e => e.rel && !e.rel.split('/').some(s => s[0] === '.' || s === '__MACOSX'));
    if (ents.length && !ents.some(e => e.rel === 'index.html')) { const f = ents[0].rel.split('/')[0]; if (ents.every(e => e.rel.startsWith(f + '/'))) { ents = ents.map(e => ({ rel: e.rel.slice(f.length + 1), data: e.data })); suggest = suggest || f; } }
    let man = null; const mj = ents.find(e => e.rel === 'app.json');
    if (mj) { try { man = JSON.parse(await mj.data.text()); } catch (e) { throw new Error('app.json is not valid JSON'); } }
    const entry = (man && man.entry) || 'index.html', ie = ents.find(e => e.rel === entry);
    if (!ie) throw new Error('no ' + entry + ' found — an app needs an index.html at its top level');
    const dir = san((man && man.dir) || suggest || 'app');
    if (!man) man = metaOf(await ie.data.text(), dir);
    man = Object.assign({ name: dir, icon: '🧩', entry: 'index.html', w: 640, h: 440, perms: [], version: '1.0' }, man); delete man.dir;
    const bad = ents.filter(e => ('/Apps/' + dir + '/' + e.rel).length > 60 || e.rel.split('/').some(s => s.length > 31) || /[\\:*?"<>|\s]/.test(e.rel));
    if (bad.length) throw new Error('these names are too long or use unsupported characters (max 31 chars each, 60 total path, no spaces):\n' + bad.slice(0, 5).map(b => b.rel).join('\n'));
    const exists = !!(APPS['u:' + dir]), size = ents.reduce((s, e) => s + (e.data.size || 0), 0);
    const ok = await modal((exists ? 'Replace app “' : 'Install app “') + man.name + '”?', h('div', { style: 'max-width:400px;display:flex;flex-direction:column;gap:6px' },
      h('div', {}, `${ents.length} file(s), ${fmtB(size)} → /Apps/${dir}`), h('div', { class: 'dim' }, 'Permissions it asks for:'),
      ...(man.perms.length ? man.perms.map(p => h('div', {}, '• ' + p)) : [h('div', {}, '• none')])), [{ t: 'Cancel', v: false }, { t: exists ? 'Replace' : 'Install', c: 'pri', v: true }]);
    if (!ok) return null;
    let n = 0; const total = ents.length + 1;
    try {
      await uploadTo('/Apps/' + dir + '/app.json', new Blob([JSON.stringify(man, null, 1)]), 'app.json');
      for (const e of ents) { if (e.rel === 'app.json') continue; await uploadTo('/Apps/' + dir + '/' + e.rel, e.data, base(e.rel)); n++; }
    } catch (e) { throw new Error('install stopped: ' + e.message + ' (storage full?)'); }
    if (D.perms) delete D.perms[dir]; await refreshUserApps(); refreshAll(); toast('Installed “' + man.name + '”', 'ok'); return dir;
  }
  async function install(src) {
    try {
      if (src.dt) {                              // drag & drop: grab everything synchronously first
        const items = [...(src.dt.items || [])].map(i => i.webkitGetAsEntry ? i.webkitGetAsEntry() : null), files = [...(src.dt.files || [])];
        if (items.length && items[0] && items[0].isDirectory) { const out = []; await readEntry(items[0], '', out); return await installEntries(out, san(items[0].name)); }
        if (files.length) return await install({ file: files[0] });
        return null;
      }
      if (src.path) { const r = await fetch(rd(src.path)); if (!r.ok) throw new Error('cannot read file'); const b = await r.blob(); return await install({ file: new File([b], base(src.path)) }); }
      const f = src.file;
      if (/\.zip$/i.test(f.name)) return await installEntries(await unzip(await f.arrayBuffer()), san(f.name));
      if (/\.html?$/i.test(f.name)) return await installEntries([{ rel: 'index.html', data: f }], san(f.name));
      throw new Error('drop a .html file, a .zip, or a folder that contains index.html');
    } catch (e) { toast(e.message, 'err', 8000); return null; }
  }
  return { install, san, unzip };
})();

IMPL.appmgr = function () {
  const w = openWin({ app: 'appmgr', title: 'App Manager', icon: '🧩', w: 760, h: 560, single: true });
  const list = h('div', { class: 'card' }), pane = h('div', { class: 'pane' }), up = h('input', { type: 'file', accept: '.html,.htm,.zip', style: 'display:none' });
  const render = () => {
    const apps = Object.keys(APPS).filter(k => APPS[k].user).map(k => APPS[k]);
    list.replaceChildren(h('b', {}, 'Installed apps (' + apps.length + ')'), ...(apps.length ? apps.map(a => {
      const m = a.man, onDesk = D.apps.includes('u:' + m.dir);
      return h('div', { class: 'row', style: 'border-top:1px solid var(--bd);padding-top:8px' }, h('span', { style: 'font-size:28px' }, m.icon), h('div', { class: 'g' }, h('b', {}, m.name + (m.version ? '  v' + m.version : '')), h('div', { class: 'dim' }, '/Apps/' + m.dir + ' · ' + ((m.perms || []).join(', ') || 'no permissions'))),
        h('button', { class: 'pri', onclick: () => a.o() }, '▶ Run'), h('button', { title: onDesk ? 'Remove desktop shortcut' : 'Add desktop shortcut', onclick: () => { if (onDesk) D.apps = D.apps.filter(x => x !== 'u:' + m.dir); else D.apps.push('u:' + m.dir); saveDesk(); refreshDesktop(); render(); } }, onDesk ? '🖥 ✓' : '🖥 +'),
        h('button', { title: 'Open folder', onclick: () => openFiles('/Apps/' + m.dir) }, '📁'), h('button', { title: 'Uninstall', class: 'dng', onclick: async () => { if (await confirm2('Uninstall “' + m.name + '”', 'Its files and saved data are deleted.', true)) { await T(() => P('/api/fs', { a: 'rm', p: '/Apps/' + m.dir })); if (D.perms) delete D.perms[m.dir]; D.apps = D.apps.filter(x => x !== 'u:' + m.dir); saveDesk(); await refreshUserApps(); refreshAll(); render(); } } }, '🗑'));
    }) : [h('div', { class: 'dim' }, 'Nothing installed yet. Drop a file below, or create a starter app.')]));
  };
  async function newApp() {
    const nm = await prompt2('New app', 'App name (letters, numbers, - _)', 'my-app'); if (!nm) return; const dir = APPINST.san(nm);
    if (APPS['u:' + dir] && !await confirm2('Overwrite', 'An app named ' + dir + ' exists. Replace its files?', true)) return;
    const man = { name: nm, icon: '🚀', entry: 'index.html', w: 520, h: 440, perms: ['status', 'led', 'fs'], version: '0.1' };
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${nm.replace(/[<>&]/g, '')}</title>
<script src="/sdk.js"></script>
<style>body{font:15px system-ui;background:#10131c;color:#e8edf8;margin:0;padding:16px;display:flex;flex-direction:column;gap:12px}
button{background:#273250;color:#fff;border:1px solid #2b3650;border-radius:7px;padding:7px 14px;cursor:pointer}textarea{height:120px;background:#0c0f17;color:#fff;border:1px solid #2b3650;border-radius:7px;padding:8px}</style></head>
<body><h2 style="margin:0">Hello from your own app 👋</h2>
<div id="t">waiting for status…</div>
<div><button id="b">Pink LEDs</button> <button id="a">Back to auto</button></div>
<textarea id="n" placeholder="Notes are saved in this app's data folder"></textarea>
<script>
OS.onStatus(function (s) { t.textContent = 'Chip ' + s.temp.toFixed(1) + ' °C · ' + (s.audio ? '🎵 music playing' : 'quiet'); });
b.onclick = function () { OS.led.set({ ov: 1, mode: 4, r: 255, g: 80, b: 160 }); };
a.onclick = function () { OS.led.set({ ov: 0 }); };
OS.fs.read('notes.txt').then(function (x) { n.value = x; }).catch(function () {});
n.oninput = function () { OS.fs.write('notes.txt', n.value); };
<\/script></body></html>`;
    try { await uploadTo('/Apps/' + dir + '/app.json', new Blob([JSON.stringify(man, null, 1)])); await uploadTo('/Apps/' + dir + '/index.html', new Blob([html])); await refreshUserApps(); refreshAll(); render(); toast('Created /Apps/' + dir + ' — press ✎ in the app window to edit it', 'ok', 6000); APPS['u:' + dir] && APPS['u:' + dir].o(); } catch (e) { toast(e.message, 'err'); }
  }
  const zone = h('div', { style: 'border:2px dashed var(--bd);border-radius:12px;padding:26px;text-align:center;color:var(--dim)' }, h('div', { style: 'font-size:34px' }, '📦'), 'Drop an app here — a ', h('b', {}, '.html'), ' file, a ', h('b', {}, 'folder'), ' (with index.html) or a ', h('b', {}, '.zip'), h('div', {}, h('button', { style: 'margin-top:10px', onclick: () => up.click() }, 'Choose file…'), ' ', h('button', { class: 'pri', style: 'margin-top:10px', onclick: newApp }, '✚ New app from template')));
  up.onchange = async () => { if (up.files[0]) { await APPINST.install({ file: up.files[0] }); render(); } up.value = ''; };
  const dz = e => { e.preventDefault(); zone.style.borderColor = 'var(--acc)'; };
  w.body.ondragover = dz; w.body.ondragleave = () => { zone.style.borderColor = ''; };
  w.body.ondrop = async e => { e.preventDefault(); e.stopPropagation(); zone.style.borderColor = ''; await APPINST.install({ dt: e.dataTransfer }); render(); };
  const doc = h('div', { class: 'card' }, h('b', {}, 'Writing apps — quick reference'), h('pre', { style: 'margin:0;white-space:pre-wrap;font:12.5px/1.5 ui-monospace,Consolas,monospace;user-select:text;color:var(--dim)' },
`An app is a folder in /Apps/<name>/ with an index.html (any HTML/CSS/JS, images, extra files).
Optional app.json:  {"name":"My App","icon":"🚀","entry":"index.html","w":520,"h":440,"perms":["status","led","fs"]}
…or put it in the HTML:  <meta name="os-icon" content="🚀"> <meta name="os-perms" content="status,led">  <meta name="os-size" content="520x440">

<script src="/sdk.js"></script>  then use OS.*  (all return Promises):
  OS.status() / OS.onStatus(fn)      perm status   temp, raw, mode, lock, bands[16], audio, wifi, heap…
  OS.led.set({ov:1,mode:4,r,g,b,br})  perm led      mode 0 pass,1 idle,2 music,3 off,4 solid · ov:0 = auto
  OS.fs.read/write/list/mkdir/rm(path) perm fs       confined to /Apps/<name>/data/   (fs.all = whole disk ⚠)
  OS.gpio.read/mode/write(pin,…)      perm gpio ⚠   reserved pins stay locked
  OS.term.run("temp")                 perm term ⚠   any terminal command
  OS.toast(msg,'ok|warn|err') OS.title(t) OS.resize(w,h) OS.close()   (no permission needed)
Apps run in a sandbox: they cannot see your password/token, and they can use the internet normally (fetch, iframes…).
Edit in place: Run the app, press ✎. Share an app: drag its folder to your PC from /Apps, or zip it.`));
  pane.append(h('h2', {}, 'Apps'), zone, list, doc, up); w.body.append(pane); w.onAppsChanged = render; w.reopen = render; render(); return w;
};
