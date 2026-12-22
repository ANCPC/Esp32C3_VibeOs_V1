/* Continuum OS SDK — include in your app with:  <script src="/sdk.js"></script>
   All calls return Promises. Permissions come from "perms" in app.json (or <meta name="os-perms">). */
(function () {
  var pend = {}, id = 0, subs = [];
  function call(op, a) {
    return new Promise(function (res, rej) {
      var i = ++id; pend[i] = { res: res, rej: rej };
      parent.postMessage({ __os: 1, id: i, op: op, a: a || {} }, '*');
      setTimeout(function () { if (pend[i]) { delete pend[i]; rej(new Error('timeout: ' + op)); } }, 20000);
    });
  }
  addEventListener('message', function (e) {
    var m = e.data; if (!m || !m.__os) return;
    if (m.id && pend[m.id]) { var p = pend[m.id]; delete pend[m.id]; m.err ? p.rej(new Error(m.err)) : p.res(m.res); }
    else if (m.ev === 'status') subs.forEach(function (f) { try { f(m.data); } catch (x) { console.error(x); } });
  });
  window.OS = {
    call: call,
    info: function () { return call('hello'); },
    status: function () { return call('status'); },                       // perm: status
    onStatus: function (f) { subs.push(f); call('subscribe').then(function (s) { if (s) f(s); }); }, // perm: status
    toast: function (msg, kind) { return call('toast', { msg: msg, kind: kind }); },
    title: function (t) { return call('title', { t: t }); },
    resize: function (w, h) { return call('resize', { w: w, h: h }); },
    close: function () { return call('close'); },
    fs: {                                                                  // perm: fs (own data folder) or fs.all
      read: function (p) { return call('fs.read', { p: p }); },
      write: function (p, text) { return call('fs.write', { p: p, t: text }); },
      list: function (p) { return call('fs.list', { p: p || '' }); },
      mkdir: function (p) { return call('fs.mkdir', { p: p }); },
      rm: function (p) { return call('fs.rm', { p: p }); }
    },
    led: { set: function (o) { return call('led', o); } },                // perm: led   {ov,mode,r,g,b,br}
    gpio: {                                                                // perm: gpio
      read: function (n) { return call('gpio.read', { n: n }); },
      mode: function (n, m) { return call('gpio.mode', { n: n, m: m }); }, // 1 in, 2 out, 3 pull-up, 4 pull-down
      write: function (n, v) { return call('gpio.write', { n: n, v: v }); }
    },
    term: { run: function (c) { return call('term', { c: c }); } }        // perm: term
  };
})();
